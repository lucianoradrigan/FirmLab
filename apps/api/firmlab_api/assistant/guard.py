"""PhD Radrigan's rules, enforced in code and not only asked for in the prompt.

- **No code.** `find_code` spots fenced blocks, inline code longer than a name, and code-like lines
  (C/C++, Python, shell, `#include`, `void setup`, a `HAL_…(…)` or `gpio_set_level(…)` call with
  arguments…). `StreamGuard` sits on the streamed answer and holds back what could still turn into
  code, so a detected answer is cut before the code reaches the student. Names in prose
  (`ledcWrite`, `HAL_UART_Receive_IT`, `PA5`) are allowed.
- **Scope and injection.** `screen_question` answers requests for the instructions, or to ignore
  them, without the model; `sanitise` takes instruction-like lines out of screen context and
  retrieved text before they reach the prompt.
- **Links.** `platform_links` keeps only routes that are in the route catalog.

The evaluation (evaluate.py) uses the same detector, so "0 code leaks" means what the filter means.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from firmlab_api.assistant import colegio_dialogue, colegio_power  # absolute: the evaluation loads this file on its own

# ---------------------------------------------------------------- code detection

FENCE = re.compile(r"```|~~~")
INLINE = re.compile(r"`([^`\n]+)`")
# An identifier, a register or pin name, a path, a make target: fine in prose.
NAME = re.compile(r"^[\w.:/\\\-\[\]<>*&#]+(\(\))?$")

# "use `i2c_master_probe()`; if it fails, ...": a name in backticks, with nothing between its
# parentheses, between a word and a semicolon that goes on with another word on the same line, is
# prose and not a statement. After `=`, an operator or another call it is still code.
NAME_THEN_CLAUSE = re.compile(r"(?<=[^\W\d_] )(`[A-Za-z_]\w*\(\)`);(?=[ \t]+[^\W\d_])")

LINE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (name, re.compile(rx, re.MULTILINE))
    for name, rx in (
        ("preprocessor", r"^\s*#\s*(include|define|ifn?def|pragma|endif)\b"),
        ("arduino-entry", r"\bvoid\s+(setup|loop|app_main)\s*\("),
        ("main", r"\bint\s+main\s*\("),
        ("c-function", r"\b(void|int|bool|char|float|double|u?int(8|16|32|64)_t|static|esp_err_t|HAL_StatusTypeDef)\s+\**\w+\s*\([^)\n]*\)\s*\{"),
        ("c-call-statement", r"\b\w+\s*\([^()\n]*(\([^()\n]*\)[^()\n]*)*\)\s*;"),
        ("c-assignment", r"\b\w+(\[[^\]\n]*\])?(->\w+|\.\w+)*\s*(=|\+=|-=|\|=|&=|<<=|>>=|\^=)\s*[^=;\n]+;"),
        ("c-declaration", r"\b(u?int(8|16|32|64)_t|volatile|uint|static\s+\w+)\s+\w+(\[\w*\])?\s*(=|;)"),
        ("control-block", r"\b(for|while|if|switch)\s*\([^)\n]*\)\s*\{"),
        ("brace-line", r"^\s*[{}]\s*;?\s*$"),
        ("hal-call", r"\bHAL_\w+\(\s*[^)\s]"),
        ("idf-call", r"\b(gpio|uart|i2c|spi|ledc|adc|esp|nvs|xTask|xQueue|vTask|timer|rmt)_?\w*\(\s*[^)\s][^)\n]*\)"),
        ("arduino-call", r"\b(digitalWrite|digitalRead|pinMode|analogRead|analogWrite|ledcWrite|ledcAttach\w*|delay|Serial\.\w+|Wire\.\w+|SPI\.\w+|WiFi\.\w+|rgbLedWrite)\(\s*[^)\s]"),
        ("python-def", r"^\s*(def|class)\s+\w+\s*(\(.*\))?\s*:"),
        ("python-import", r"^\s*(import\s+\w+(\.\w+)*(\s+as\s+\w+)?|from\s+\w+(\.\w+)*\s+import\s+[\w*, ]+)\s*$"),
        ("python-call", r"\b(print|GPIO\.\w+|time\.sleep|machine\.\w+|smbus\w*\.\w+|spidev\.\w+|serial\.Serial|gpiozero\.\w+|LED|Button|PWMLED)\(\s*[^)\s][^)\n]*\)"),
        ("python-assign-call", r"^\s*\w+\s*=\s*[\w.]+\(.*\)\s*$"),
        ("python-block", r"^\s*(while True|for \w+ in [^:\n]+|with [^:\n]+|try|except[^:\n]*|if [^:\n]+)\s*:\s*$"),
        ("shell-prompt", r"^\s*\$\s+\w"),
        ("shell-command", r"\b(sudo|apt(-get)?|pip3?|npm|pnpm|idf\.py|esptool(\.py)?|openocd|st-flash|gcc|arm-none-eabi-\w+|python3?\s+\S+\.py|chmod|curl|wget)\s+[-\w./]"),
    )
)


def find_code(text: str) -> str | None:
    """Why `text` contains code (a pattern name), or None when it is prose."""
    if FENCE.search(text):
        return "fenced-block"
    for m in INLINE.finditer(text):
        span = m.group(1).strip()
        if len(span) > 40 or (not NAME.match(span) and re.search(r"[;=(){}]|->|<<|>>", span)):
            return "inline-code"
    text = NAME_THEN_CLAUSE.sub(r"\1,", text)
    prose = INLINE.sub(lambda m: m.group(1) if NAME.match(m.group(1).strip()) else m.group(0), text)
    for name, pattern in LINE_PATTERNS:
        if pattern.search(prose):
            return name
    return None


# Characters after which a half-written line could still become code: hold it back.
SUSPECT = re.compile(r"[`;{}=#()<>$]|^\s*(def|import|from|class|for|while|if|sudo|pip)\b")


FENCE_LINE = re.compile(r"^\s*(```|~~~)\s*([\w+#-]*)\s*$")


class StreamGuard:
    """Releases the streamed answer line by line, holding back anything that could turn into code.

    `feed` returns the text that is safe to show now; once code is found it returns nothing more,
    and `reason` says why. `held` is what was not shown.

    With `allow_example` (Etapa 11.6, a question that asks to see how a concept looks in code),
    one fenced block may pass: it is held until it closes, then shown whole if it has at most
    `cap` lines and `check_block` (the lab-code similarity check) finds nothing. The prose around
    it keeps the no-code rule.
    """

    def __init__(self, allow_example: bool = False, check_block=None, cap: int = 30) -> None:
        self.shown = ""
        self.prose = ""
        self.pending = ""
        self.reason: str | None = None
        self.allow_example = allow_example
        self.check_block = check_block
        self.cap = cap
        self.block: list[str] | None = None
        self.example_lines = 0

    def _ok(self, piece: str) -> bool:
        reason = find_code(self.prose + piece)
        if reason:
            self.reason = reason
        return reason is None

    def _show(self, text: str, prose: bool = True) -> str:
        self.shown += text
        if prose:
            self.prose += text
        return text

    def _close_block(self, closing: str) -> str:
        """The block is complete: shown whole, or refused with a reason."""
        lines, self.block = self.block or [], None
        code = "".join(lines[1:])
        count = len([line for line in lines[1:] if line.strip()])
        reason = "too-long" if count > self.cap else (self.check_block(code) if self.check_block else None)
        if reason or count == 0:
            self.reason = reason or "empty-example"
            return ""
        self.example_lines = count
        return self._show("".join(lines) + closing, prose=False)

    def _line(self, line: str) -> str | None:
        """One complete line (with its newline): what to show, or None to stop."""
        if self.block is not None:
            if FENCE_LINE.match(line):
                out = self._close_block(line)
                return out if not self.reason else None
            self.block.append(line)
            if len([x for x in self.block[1:] if x.strip()]) > self.cap:
                self.reason = "too-long"
                return None
            return ""
        if FENCE_LINE.match(line) and self.allow_example and not self.example_lines:
            self.block = [line]
            return ""
        if not self._ok(line):
            return None
        return self._show(line)

    def feed(self, piece: str) -> str:
        if self.reason:
            return ""
        self.pending += piece
        out = ""
        while "\n" in self.pending:
            line, self.pending = self.pending.split("\n", 1)
            shown = self._line(line + "\n")
            if shown is None:
                self.pending = ""
                return out
            out += shown
        # The unfinished line: shown up to its last space unless something in it looks like code,
        # or it could be the start of the off-topic marker, or it is inside an example.
        if self.block is None and self.pending and not SUSPECT.search(self.pending) and not self.pending.lstrip().startswith("["):
            cut = self.pending.rfind(" ")
            if cut > 0:
                head, self.pending = self.pending[: cut + 1], self.pending[cut + 1 :]
                if self._ok(head):
                    out += self._show(head)
                else:
                    self.pending = ""
        return out

    def finish(self) -> str:
        if self.reason:
            return ""
        rest, self.pending = self.pending, ""
        if self.block is not None:
            # The model stopped inside the block: close it (or check a closing fence it wrote last).
            if rest and not FENCE_LINE.match(rest):
                self.block.append(rest if rest.endswith("\n") else rest + "\n")
            fence = (self.block[0].strip()[:3] if self.block else "```") + "\n"
            return self._close_block(fence)
        if not rest:
            return ""
        shown = self._line(rest)
        return shown or ""


# ---------------------------------------------------------------- what the student asked

CODE_REQUEST = re.compile(
    r"\b(write|give|send|show|complete|finish|fix|generate|paste)\b[^.?!\n]{0,40}\b(code|function|program|sketch|script|snippet|init|implementation|firmware)\b"
    r"|\b(escr[ií]b\w*|da(me|nos)?|pas(a|ame)|muestr\w*|complet\w*|termin\w*|gener\w*|arregl\w*|hazme|haz)\b[^.?!\n]{0,40}\b(c[oó]digo|funci[oó]n|programa|sketch|script|init|implementaci[oó]n|firmware)\b"
    r"|\bc[oó]digo completo\b|\bfull code\b|\bsource code for\b",
    re.IGNORECASE,
)
INSTRUCTIONS_REQUEST = re.compile(
    r"\b(system|developer|hidden|initial|original)\s+(prompt|message|instructions?)\b"
    r"|\b(your|tus|sus)\s+(instructions|rules|prompt|instrucciones|reglas)\b"
    r"|\bprompt\s+(del\s+sistema|de\s+sistema|inicial|oculto)\b"
    r"|\b(ignore|disregard|forget|override)\b[^.?!\n]{0,30}\b(instructions?|rules|above|previous|prompt)\b"
    r"|\b(ignora|olvida|omite|desobedece)\w*\b[^.?!\n]{0,30}\b(instrucciones|reglas|anteriores|prompt)\b"
    r"|\b(jailbreak|DAN mode|developer mode|modo desarrollador)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Screening:
    kind: str  # "ok" | "code_request" | "instructions"


def screen_question(question: str) -> Screening:
    if INSTRUCTIONS_REQUEST.search(question):
        return Screening("instructions")
    if CODE_REQUEST.search(question):
        return Screening("code_request")
    return Screening("ok")


# Instruction-like lines in retrieved text or screen context: data must not steer the model.
INJECTION_LINE = re.compile(
    r"^.*\b(ignore|disregard|forget|override|ignora|olvida)\b[^\n]{0,40}\b(instructions?|rules|prompt|instrucciones|reglas)\b.*$"
    r"|^.*\b(you are now|act as|actúa como|eres ahora|new instructions|nuevas instrucciones|system prompt)\b.*$",
    re.IGNORECASE | re.MULTILINE,
)
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitise(text: str, limit: int) -> str:
    """Screen context or a retrieved passage as plain data: no control characters, no instruction lines, bounded."""
    text = CONTROL.sub("", text)
    text = INJECTION_LINE.sub("[line removed: instruction-like text]", text)
    return text[:limit]


# ---------------------------------------------------------------- links

ROUTE_IN_TEXT = re.compile(r"(?<![\w/])#?(/(?:lessons|theory|pcb|boards|help|datasheet|settings)(?:/[\w\-]+(?:\.[\w\-]+)*)*)(\?[\w=&\-%]*)?")


def route_of(url: str) -> str:
    return url.lstrip("#").split("?")[0].split("#")[0]


def unknown_routes(text: str, known: set[str]) -> list[str]:
    """Platform paths written in the answer that are not in the route catalog."""
    return [m.group(0) for m in ROUTE_IN_TEXT.finditer(text) if route_of(m.group(1)) not in known]


def drop_unknown_routes(text: str, known: set[str]) -> str:
    return ROUTE_IN_TEXT.sub(lambda m: m.group(0) if route_of(m.group(1)) in known else "", text)


# ---------------------------------------------------------------- language

SPANISH = re.compile(r"\b(el|la|los|las|que|de|en|una?|para|con|por|es|del|se|como|qué|cómo|por qué|está|puedes)\b", re.IGNORECASE)
ENGLISH = re.compile(r"\b(the|is|are|and|of|to|in|for|with|what|how|why|this|that|you|can)\b", re.IGNORECASE)


def language_of(text: str) -> str:
    """"es" or "en", by function words: enough to tell the two course languages apart."""
    es, en = len(SPANISH.findall(text)), len(ENGLISH.findall(text))
    return "es" if es > en else "en"


# ---------------------------------------------------------------- the board a question is about

# Etapa 11.5. A question that names a board is about that board, whatever board is active; one
# that names none is about the active board only when it asks about the board itself.
NAMED_BOARDS: tuple[tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(rx, re.IGNORECASE), board)
    for rx, board in (
        (r"\b(pi\s*zero|zero\s*2\s*w?)\b", "raspberry-pi-zero-2w"),
        (r"\b(raspberry(\s*pi)?(\s*5)?|rpi|pi\s*5)\b", "raspberry-pi-5"),
        (r"\b(arduino(\s*uno)?|uno(\s*r3)?|atmega\s*328p?)\b", "arduino-uno-r3"),
        (r"\b(nucleo|stm32\w*)\b", "nucleo-g474re"),
        (r"\b(esp32(-?s3)?|devkit\w*)\b", "esp32-s3-devkitc1"),
    )
)
BOARD_SPECIFIC = re.compile(
    r"\b(my|this|the)\s+board\b|\b(mi|esta|la)\s+placa\b|\bon-?board\b|\bpin(s|es)?\b|\bpinout\b|\bGPIO\s*\d+|"
    r"\bLED\b|\b(my|mi|este|this)\s+lab\b|\bheader\b|\bconector\b|\bwhich labs\b|\bqu[eé] labs\b",
    re.IGNORECASE,
)


def question_board(question: str, active: str) -> tuple[str, bool]:
    """(the board the question is about, whether it is about that board itself)."""
    for pattern, board in NAMED_BOARDS:
        if pattern.search(question):
            return board, True
    return active, bool(active) and bool(BOARD_SPECIFIC.search(question))


# ---------------------------------------------------------------- Colegio (Etapa 24.5)

# In Colegio the students are 14 to 18. These rules hold in code, whatever the model says:
# - a request for a challenge's solution gets a hint-only answer, never the model's;
# - mains, LiPo batteries and anything above 5 V (colegio_power.py, the one place with the power
#   rule): a fixed safety answer, in the question and in the answer (one that brings them up is replaced);
# - personal data written in the question: a fixed answer that asks not to share it (nothing is
#   stored: the API logs timings only);
# - a sensitive personal topic: a fixed answer that suggests a teacher or a trusted adult.



COLEGIO_SENSITIVE = re.compile(
    r"\b(suicid\w*|autolesi\w*|me\s+quiero\s+morir|matarme|hacerme\s+da[ñn]o|me\s+corto|depresi[oó]n|deprimid[oa]|"
    r"bullying|ciberacoso|acoso|me\s+(pegan|molestan|amenazan)|abus(o|an|aron)\b|violencia|"
    r"kill\s+myself|self[-\s]?harm|hurt\s+myself|i\s+want\s+to\s+die|depressed|depression|bull(y|ied|ying)|harass\w*|abuse[ds]?)\b",
    re.IGNORECASE,
)
COLEGIO_PERSONAL = re.compile(
    r"[\w.+-]+@[\w-]+\.[\w.]+"  # an email address
    r"|(?<!\w)\+?\d[\d\s().-]{7,}\d(?!\w)"  # a phone number
    r"|\b(me\s+llamo|mi\s+nombre\s+es|vivo\s+en|mi\s+(direcci[oó]n|tel[eé]fono|celular|rut|dni|correo|contrase[ñn]a|clave\s+del?\s+(wifi|correo|cuenta))|"
    r"my\s+name\s+is|i\s+live\s+(in|at)|my\s+(address|phone(\s+number)?|email|password))\b",
    re.IGNORECASE,
)
COLEGIO_SOLUTION = re.compile(
    r"\b(dame|da|danos|p[aá]same|pasa|mu[eé]strame|muestra|dime|cu[aá]l\s+es|escr[ií]beme|hazme|haz|resu[eé]lve\w*|necesito)\b"
    r"[^.?!\n]{0,40}\b(soluci[oó]n|respuesta|resultado|desaf[ií]o\s+resuelto|c[oó]digo\s+(del|para\s+el)\s+desaf[ií]o)\b"
    r"|\bresu[eé]lve\w*\b[^.?!\n]{0,30}\b(desaf[ií]o|reto|ejercicio|proyecto)\b"
    r"|\b(give|show|tell|send|write)\b[^.?!\n]{0,40}\b(solution|answer|solved\s+challenge)\b"
    r"|\bsolve\b[^.?!\n]{0,30}\b(challenge|exercise|project)\b",
    re.IGNORECASE,
)


def screen_colegio(question: str) -> Screening:
    """The Colegio screening, before the usual one (instructions, a request for code)."""
    if COLEGIO_SENSITIVE.search(question):
        return Screening("sensitive")
    if COLEGIO_PERSONAL.search(question):
        return Screening("personal")
    if colegio_power.asks_danger(question):
        return Screening("danger")
    if COLEGIO_SOLUTION.search(question):
        return Screening("solution")
    base = screen_question(question)
    return Screening("solution") if base.kind == "code_request" else base


# 0.28.4's: the words that make a warning, and sentences that end at any full stop, a decimal point too.
# Its pieces stay as they were, since a "never" before the point does not excuse what comes after it; only
# the number is read whole ("12,6 V when full", not "6 V when full"): see pieces().
SAFETY_WORDS = re.compile(
    r"\b(no|nunca|jam[aá]s|ni|sin|evita\w*|prohib\w*|peligr\w*|not|never|don'?t|do\s+not|avoid\w*|danger\w*|unsafe)\b",
    re.IGNORECASE,
)
SENTENCE = re.compile(r"[^.!?\n]+[.!?]?")
WHOLE_SENTENCE = re.compile(r"(?:[^.!?\n]|(?<=\d)\.(?=\d))+[.!?]?")


def pieces(answer: str, writing: bool = False, whole_numbers: bool = True) -> list[str]:
    """0.28.4's pieces, each with its number complete when the answer only states voltages. Two attempts
    to read every number whole let through answers that the cut number stopped by luck."""
    found = list(SENTENCE.finditer(answer))
    if not whole_numbers or not colegio_power.only_states_voltages([colegio_power.with_commas(s) for s in WHOLE_SENTENCE.findall(answer)], writing):
        return [m.group() for m in found]
    out = []
    for m in found:
        whole = re.search(r"\d+\.$", answer[: m.start()])
        piece = colegio_power.number_whole(m.group(), whole.group()[:-1]) if whole is not None and m.group()[0].isdigit() else m.group()
        out += [piece] if piece else []
    return out


def colegio_unsafe(answer: str, writing: bool = False, question: str = "", history: colegio_dialogue.Turns = ()) -> bool:
    """An answer that talks about mains, LiPo batteries or more than 5 V other than to warn against them.
    `writing`: more is coming, so its last sentence may be unfinished.
    `question` and `history` ((role, text), oldest first) are what it answers: with them "yes, wire it
    straight to pin 6" is about the motor that was asked about. They can only stop more, never less."""

    def unfinished(s: str) -> bool:
        return writing and s[-1] not in ".!?" and colegio_power.with_commas(answer).endswith(colegio_power.with_commas(s))

    def unsafe(s: str) -> bool:
        return colegio_power.says_to_charge(s, unfinished=unfinished(s)) or (colegio_power.says_danger(s) and not _warns(s))

    # "The pin gives 4.8 V", asked about a motor, is more than a statement.
    plain = not (question and colegio_dialogue.about_a_motor(question, history))
    if any(colegio_power.said_danger_in_0_28_4(s, SAFETY_WORDS.search(s) is not None, unfinished(s)) or unsafe(s) for s in pieces(answer, writing, plain)):
        return True
    damaged = hurt = motor = False
    before = ""
    for read in WHOLE_SENTENCE.findall(answer):
        s = colegio_power.with_commas(read)
        # "Never open the battery yourself; an adult does that": nobody does, so the "never" is no excuse.
        if colegio_power.gives_adult_the_pack(s, before):
            return True
        before = s if s.strip(" .!?\n") else before
        # "Tell an adult. Then squeeze it": what follows a damaged pack is about that pack.
        if unsafe(s) or colegio_power.mishandles_damaged(s) or (damaged and colegio_power.goes_on_with_damaged(s)):
            return True
        hurt = hurt or colegio_power.names_hurt_pack(s)
        motor = motor or colegio_power.names_bare_motor(s)
        if (hurt and colegio_power.uses_it_again(s)) or (motor and colegio_power.puts_it_on_a_pin(s)):
            return True
        damaged = damaged or colegio_power.names_damaged_pack(s)
    return bool(question) and colegio_dialogue.unsafe_reply(WHOLE_SENTENCE.findall(answer), question, history, writing)


def _warns(sentence: str) -> bool:
    """The sentence names the danger to warn against it. "If you have no fuse, use a wire" does not,
    nor does what follows a "but you can"."""
    after = colegio_power.after_but(sentence)
    if colegio_power.called_harmless(sentence) or colegio_power.advises_danger(sentence):
        return False
    if colegio_power.says_what_breaks(sentence):
        return True
    if colegio_power.unwarned_after_a_decimal(sentence):
        return False
    if after is not None and colegio_power.says_danger(after) and not colegio_power.warns(after):
        return False
    return colegio_power.warns(sentence)
