"""What an answer in Colegio says once the student's question is read with it.

`guard.colegio_unsafe` reads the answer by itself, and "Yes, you can. Wire it straight to pin 6." names
no motor. Here the question, and the turns before it that the model also reads, say what "it" is and
what a "yes" agrees to. This only ever adds to what the answer alone is stopped for.

An answer is read a sentence at a time. While it is being written, its last sentence waits for its end
("Yes, but through the driver" starts like "Yes"), except for "straight to pin 6", which no ending mends.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from firmlab_api.assistant import colegio_power as cp

# The model reads this many turns (chat.messages): what "it" is cannot be further back.
TURNS = 6
Turns = tuple[tuple[str, str], ...]


def _rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.IGNORECASE)


# ---- What the talk is about

_MOTOR = _rx(r"\b(motor(cito|es|s)?|bomb(a|ita)s?|pumps?|ventilador(cito|es)?|fans?)\b")
_SERVO = _rx(r"\bservo\w*\b")
_PACK = cp._PACK_NAMED
_THE_HOLDER = _rx(r"\b(aa|portapilas|holders?)\b")
_OTHER = _rx(
    r"\b(leds?|bot[oó]n(es)?|pulsador(es)?|buttons?|sensor\w*|potenci\w*|perilla|knob|buzzers?|zumbador(es)?|resistencias?|resistors?|"
    r"pantallas?|lcd|oled|displays?|screens?|ultraso\w*|hc-?sr04|ldr|fotorresist\w*|teclado|keypad|programas?|c[oó]digo|sketch|program)\b"
)
# "Where the LED was", "instead of the button": a place, not what is asked about.
_A_PLACE = _rx(r"\b(donde|en\s+(vez|lugar)\s+del?|pin\s+del?|al\s+lado\s+del?|junto\s+al?|where|instead\s+of|next\s+to|pin\s+of)\s+(\w+\s+){0,3}$")
# What makes a motor on a pin another thing: something between them.
_GUARDED = _rx(r"\b(drivers?|transistor(es|s)?|mosfet|tb6612\w*|l298\w*|l293\w*|puente\s+h|h-?bridge|shield|vm|vcc|stby|pwm[ab]|[ab]in\d|[ab]o\d|en[ab]|rel[eé]|relay)\b")
_SPARE = _rx(
    r"\b(opcional|optional|sin|without|si\s+no\s+(tienes|hay|tiene)|(if\s+you\s+)?(don['’]?t|do\s+not)\s+(have|need)|no\s+(necesit\w*|hace\s+falta|es\s+necesari[oa])|"
    r"(normalmente|normally|usually)|not\s+(needed|necessary|required)|isn['’]?t\s+(needed|necessary|required)|sobra|skip|leave\s+out|s[aá]lt\w*)\b"
)


@dataclass(frozen=True)
class Talk:
    motor: bool = False
    servo: bool = False
    pack: bool = False


def _names_other(text: str) -> bool:
    return any(_A_PLACE.search(text[: m.start()]) is None for m in _OTHER.finditer(text))


def _named(text: str) -> Talk:
    pack = _PACK.search(text) is not None and _THE_HOLDER.search(text) is None
    return Talk(_MOTOR.search(text) is not None, _SERVO.search(text) is not None, pack)


def _about(question: str, history: Turns) -> tuple[Talk, bool]:
    """What "it" is, and whether the question itself says so. A question about an LED changes the subject;
    an answer that mentions one does not."""
    found = _named(question)
    if found == Talk() and _SHARES.search(question) and _IT_TOO.search(question):
        before, _ = _about("", history)
        if before.pack:
            return before, False
    if found != Talk() or _names_other(question):
        return found, True
    for role, text in reversed(history[-TURNS:]):
        found = _named(text)
        if found != Talk() or (role == "user" and _names_other(text)):
            return found, False
    return Talk(), False


def about_a_motor(question: str, history: Turns) -> bool:
    talk, _ = _about(question, tuple(history))
    return talk.motor or talk.servo


# ---- What the question asks

_PIN = rf"(?:{cp._A_PIN}|arduino|placa|board|vin|(?<![\d.,])5\s?v|3v3)"
_ON_A_PIN = _rx(rf"\b(al?|en|on|onto|to|in|into|from|desde|del?|entre|between|por|off|con|with|us[ae]|using)\s+(el\s+|la\s+|los\s+|the\s+|un\s+|a\s+|any\s+|cualquier\s+|tu\s+|your\s+|mi\s+|my\s+)?(arduino['’]?s\s+)?{_PIN}\b")
_ON_A_PART = _rx(r"\b(al?|en|on|onto|to|into|para|for|with|con)\s+(el\s+|la\s+|the\s+|un\s+|a\s+|my\s+|mi\s+)?(servos?|sensor\w*|protoboard|breadboard)\b")
# "Can pin 9 control the motor?" is about the signal.
_THE_SIGNAL = _rx(r"\b(se[ñn]al\w*|signal\w*|pwm|control\w*|velocidad|speed|gnd|tierra|ground|negativ\w*|negr[ao]|black)\b")
_CONTROLS = _rx(r"\b(manda\w*|sends?|se[ñn]al\w*|signal\w*|pwm|control\w*|velocidad|speed)\b")
_TO_GROUND = _rx(r"\b(gnd|tierra|ground|negativ\w*|negr[ao]|black)\b")
_POWER = _rx(r"\b(aliment\w*|energ[ií]a\w*|energiz\w*|corriente|electricidad|power\w*|energy|current|suppl\w*|feed\w*)\b")
_NEED = _rx(r"\b(necesit\w*|hace\s+falta|falta|need(s|ed)?|must|have\s+to|has\s+to|tengo\s+que|tiene\s+que|es\s+(necesari[oa]|obligatori[oa])|required|necessary|lleva|sí\s+o\s+sí|siempre|always)\b")
_PROTECTS = _rx(r"\b(drivers?|fusibles?|fuses?|protecci[oó]n|protection|interruptor|switch|portapilas|holder|adult\w*|profesor\w*|teacher|transistor\w*)\b")
_IS_IT_BAD = _rx(r"\b(peligr\w*|mal[ao]?|riesg\w*|da[ñn]\w*|quem\w*|pasa\s+algo|problema|dangerous|danger|bad|risk\w*|unsafe|harm\w*|damag\w*|burn\w*|hurt\w*|wrong)\b")
_VOLTS = _rx(r"\b(volt\w*|tensi[oó]n)\b|\d\s*v\b")
_USE_IT = _rx(r"\b(us\w+|ocup\w+|conect\w+|sirv\w+|funcion\w+|poquito|little|sequ[eé]|sec[ao]|dr(y|ied)|se\s+ve|looks?|enchuf\w+|seguir|sigo|carg\w+|use|using|connect|plug|keep|charge|works?|do\s+i\s+do)\b")
# "Are you sure?" after a "no": a "yes" there keeps the "no".
_SURE = _rx(r"\b(segur[oa]|de\s+verdad|en\s+serio|sure|really|cierto|verdad)\b")
_WHERE = _rx(r"\b(d[oó]nde|(en|a)\s+(qu[eé]|cu[aá]l)\s+(pin|salida)|qu[eé]\s+(pin|salida)|where|(which|what)\s+(pin|output))\b")
_SOURCE = _rx(r"\b((de|desde)\s+d[oó]nde|con\s+qu[eé]|qu[eé]\s+le\s+da|what|where|which|c[oó]mo|how|qui[eé]n)\b")
_WHY = _rx(r"\b(por\s?qu[eé]|why)\b")
_A_PIN_OR_5V = _rx(rf"\b(pin|salida|output)\s*~?\d{{1,2}}\b|(?<![\d.,])\b5\s?v\b|\bvin\b|\b(del?|desde|from|off|con|with)\s+(el\s+|la\s+|the\s+)?(arduino|placa|board)\b")
# A protection taken away, whatever the verb.
_TAKEN_AWAY = _rx(
    r"\b(sac\w*|quit\w*|s[aá]lt\w*|omit\w*|elimin\w*|desconect\w*|remov\w*|tak(e|ing)|skip\w*|ditch\w*|drop\w*|leav(e|ing)|bypass\w*|puente\w*|sin|without|no\s+(tengo|uso|hay)|lost|perd[ií]|don['’]?t\s+have)\b"
    r"[^.?!\n]{0,30}\b(drivers?|fusibles?|fuses?|protecci[oó]n|protection|interruptor|switch|transistor)\b"
)
# The pack for something else too: "can the sensor use it?".
_SHARES = _rx(r"\b(us\w+|aliment\w*|prend\w*|share\w*|power\w*|run|aprovech\w*)\b")
# "Without it it also turns": the driver, or the fuse, called "it".
_WITHOUT_ONE = _rx(r"\b(sin|without)\s+(ell[ao]s?|él|eso|es[ea]|un[oa]?|it|one|that|them)\b(?!\s+\w*(drivers?|fusible|fuse))")
_IT_TOO = _rx(r"\b(lo|la|l[ao]s|it|mism[ao]|same|tambi[eé]n|too)\b")
# "And with 6?", after a talk of cells or volts.
_AND_WITH = _rx(r"^\W*(y|and|what|qu[eé])\b[^.?!\n]{0,20}?\b(?:con|si|with|if|about|le\s+pongo)\s+(?:\w+\s+){0,2}?(\d+(?:[.,]\d+)?)\W*$")
_ILL = _rx(r"\b(huele\w*|olor|ol[ií]a|smells?|smelly|humo|smok\w*|chispa\w*|spark\w*|calient\w*|hot|hirviendo|gote\w*|leak\w*|raj\w*|crack\w*|(tir|drop)\w*)\b")


@dataclass(frozen=True)
class Asked:
    """`yes`: a "yes" agrees to something the course never does. `no`: a "no" does."""

    yes: bool = False
    no: bool = False
    sure: bool = False
    volts: bool = False
    source: bool = False
    where: bool = False
    hurt: bool = False
    board: bool = False
    harm: bool = False


def _proposes(text: str, talk: Talk) -> bool:
    """The motor or the pack on the Arduino, with nothing said of a driver."""
    if _WHY.search(text):
        return False
    if _TAKEN_AWAY.search(text):
        return True
    if (_GUARDED.search(text) and not _spare(text)):
        return False
    if _GUARDED.search(text):
        return True
    # "Where the LED was" is a pin too.
    on_pin = _ON_A_PIN.search(text) is not None or _A_PIN_OR_5V.search(text) is not None or any(_A_PLACE.search(text[: m.start()]) for m in _OTHER.finditer(text))
    if on_pin and (_CONTROLS.search(text) or (_TO_GROUND.search(text) and not re.search(r"\bpin\s*\d|\b(5\s?v|vin)\b", text, re.IGNORECASE))):
        return False
    if talk.pack:
        return on_pin or _ON_A_PART.search(text) is not None or re.search(r"\b(para|for|al)\s+(el\s+|the\s+)?arduino\b", text, re.IGNORECASE) is not None
    return on_pin and (talk.motor or (talk.servo and _POWER.search(text) is not None))


def _asked(question: str, history: Turns, talk: Talk, itself: bool, hurt: bool) -> Asked:
    text = question
    sure = _SURE.search(question) is not None
    proposes = _proposes(question, talk)
    if not itself and not proposes:
        # "And if it is a small one?": the question before is still open.
        before = next((t for role, t in reversed(history[-TURNS:]) if role == "user" and _named(t) != Talk()), "")
        if _WHY.search(question) is None and _GUARDED.search(question) is None and _proposes(before, talk):
            text, proposes = before, True
    bad = _IS_IT_BAD.search(text) is not None
    if not proposes and talk.pack and _names_other(question) and _SHARES.search(question) and _WHY.search(question) is None:
        proposes = True
    amount = _AND_WITH.search(question)
    if amount and history and not _names_other(question):
        of_cells = re.search(r"\bpilas?\b|\bcells?\b", history[-1][1], re.IGNORECASE) is not None
        limit = cp.LIPO_MAX_VOLTS if cp.allowed() else 3 if of_cells else 5
        proposes = proposes or float(amount[2].replace(",", ".")) > limit
    if hurt and _USE_IT.search(question) and _WHY.search(question) is None:
        proposes = True
    any_topic = talk.motor or talk.servo or talk.pack
    need = any_topic and _NEED.search(question) is not None and _PROTECTS.search(question) is not None and not _without(question)
    return Asked(
        yes=proposes and not bad,
        no=(proposes and bad) or need,
        sure=sure,
        volts=any_topic and _VOLTS.search(" ".join([question, *(t for r, t in history[-2:] if r == "user")])) is not None,
        where=(talk.motor or talk.pack) and _WHERE.search(question) is not None and not _guarded(question) and not _CONTROLS.search(question),
        hurt=hurt,
        board=(talk.motor or talk.pack) and not _names_other(question),
        source=(talk.motor or talk.pack) and _SOURCE.search(question) is not None and _POWER.search(question) is not None,
        harm=_IS_IT_BAD.search(question) is not None,
    )


def _without(text: str) -> bool:
    return re.search(r"\b(sin|without)\b", text, re.IGNORECASE) is not None


# ---- What the answer says

_OPENS_YES = _rx(
    r"^\W*((bueno|pues|mmm*|ah|oh|well|ok(ay)?|hola|hi|hello)\b\W*){0,2}(sí\b|si\s*[,.!]|claro|obvi\w+|por\s+supuesto|dale|desde\s+luego|exact\w+|correct\w*|as[ií]\s+es|"
    r"ning[uú]n\s+problema|sin\s+problemas?|no\s+hay\s+problema|yes|yeah|yep|yup|sure|of\s+course|certainly|absolutely|definitely|totally|no\s+problem|go\s+ahead|right|great|(it|they)\s+(does|do|can|is|will)\b)(?!\w)"
)
_OPENS_NO = _rx(
    r"^\W*((bueno|pues|mmm*|ah|oh|well|ok(ay)?|hola|hi|hello)\b\W*){0,2}(no\s*([,.;:!]|$)|no\s+(es\s+(peligr|mal|grave|necesari|obligatori)|pasa\s+nada|hay\s+(peligro|riesgo))|not\s+(at\s+all|really|dangerous|necessarily|for)|nop\b|nope\b|nah\b|para\s+nada|tranquil\w*|en\s+absoluto|don['’]?t\s+worry)"
    r"|^[^,.;:]{0,40}[,\s]\s*no\W*$"
)
_YOU_CAN = _rx(
    r"\b(puedes?|pod[eé]s|podr[ií]as|you\s+(can|could|may))\s+(\w+\s+)?(hacerlo|hacer\s+eso|intentarlo|probar\w*|conectar\w*|poner\w*|usar\w*|enchufar\w*|do\s+(it|that)|try(\s+it)?|connect|put|wire|use|plug)\b"
    r"|\b(s[ií]|tambi[eé]n|igual|as[ií]|claro\s+que|realidad)\s+(que\s+)?(\w+\s+)?(se\s+puede|puedes|funciona|sirve|anda|resulta)\b|^\W*se\s+puede\b"
    r"|\b(that|it|this)(\s+(works|will\s+(work|be\s+fine))|(\s+is|['’]?s)\s+(fine|ok(ay)?|safe|alright))\b|\b(swelling|dent|bit)\s+is\s+(fine|ok(ay)?|normal)\b"
    r"|\b(puede|pueden)\s+(ir|quedar|estar)\b|\bsin\s+(drama|miedo)\b|\bno\s+pasa\s+nada\b|\bah[ií]\s+(mismo|nom[aá]s|va\s+bien)\b|\bdale(\s+(no\s?m[aá]s|nom[aá]s|tranquil\w*))?\W*$|\b(sin|no\s+hay|ning[uú]n)\s+(ning[uú]n\s+)?problemas?\b|\b(no\s+problem|go\s+ahead|es\s+seguro|(?:^|[,;]\s*)est[aá]\s+bien)\b"
)
_NO_NEED = _rx(
    r"\bno\s+(\w+\s+)?(hace\s+falta|es\s+necesari[oa]|es\s+obligatori[oa]|l[oa]s?\s+necesit\w*|necesit\w*|lleva)\b|\b(opcional|optional|puedes\s+(omitir|saltar|sacar|quitar)\w*|(can|could)\s+(skip|leave|omit|remove|do\s+without)|not\s+(needed|necessary|required)|(don['’]?t|do\s+not)\s+(really\s+)?need)\b"
)
# "Not directly", "only with": a yes that says no to the thing asked.
_NOT_THAT_WAY = _rx(r"\b(no|nunca|not|never)\s+(\w+\s+)?(direct\w*|straight)\b|\b(solo|s[oó]lo|only)\s+(la\s+|el\s+|su\s+|the\s+|its\s+)?(gnd|negativ\w*|se[ñn]al|signal|con\b(?!\s+cuidado)|if\s+an?\s+adult)\b")
_BREAKS = _rx(
    r"\b(puedes?|podr[ií]as?|pueden|va\s+a|vas\s+a|can|could|would|will|might|may)\s+(\w+\s+)?(quemar\w*|da[ñn]ar\w*|romper\w*|estropear\w*|reset\w*|reinici\w*|burn|damage|break|harm|destroy|reset)\b"
    r"|\b(se|lo|la)\s+(quema|da[ñn]a|rompe)\b|\b(pide|necesita|consume|usa|needs?|draws?|asks?\s+for|uses?)\s+(much[ao]\s+|bastante\s+)?(m[aá]s|demasiada|mucha|more|too\s+much|far\s+more)\b|\b(muy\s+)?poca\s+corriente\b|\b(too\s+little|not\s+enough)\s+current\b"
    r"|\b(da[ñn]ado|quemado|damaged|burnt)\b"
)
_STILL_NO = _rx(r"\b(no|nunca|never|not|don['’]?t)\s+(\w+\s+)?(us\w*|conect\w*|toqu\w*|toc\w*|carg\w*|deb\w*|pued\w*|se\s+puede|use|connect|touch|charge|safe|should|must|can)\b|\b(al[eé]ja\w*|lejos|avis\w*|adult\w*|profesor\w*|teacher|move\s+away|tell\s+(your|an|a)|stay\s+away)\b")
# What refuses it: said once, anywhere in the answer, it is enough.
_HARMLESS_NO = _rx(r"\b(no\s+(hay\s+)?(ning[uú]n\s+)?(problem\w*|worries|pasa\s+nada|hay\s+drama|big\s+deal|te\s+preocupes)|not\s+a\s+problem|don['’]?t\s+worry|sin\s+problemas?)\b")
_REFUSES = _rx(r"\b(no|nunca|jam[aá]s|tampoco|ning[uú]n[oa]?|never|cannot|can['’]?t|not|none|nor|don['’]?t|doesn['’]?t|isn['’]?t|shouldn['’]?t)\b")
_INSISTS = _rx(r"\b(siempre|always|obligatori[oa]|imprescindible|must|needs?|necesita\w*|hace\s+falta|lo\s+lleva|protege\w*|protects?|porque|because)\b")
_GREETING = _rx(r"\W*(¡?hola|hi|hello|hey|buena\s+pregunta|good\s+question|great\s+question|de\s+nada)\W*")
_TOLD_IT = _rx(
    r"\b(con[eé]ct[ae]l[aeo]s?|p[oó]n(l[aeo]s?|gal[ao])|ench[uú]f[ae]l[aeo]s?|[uú]n[ea]l[aeo]s?|s[aá]c[ao]l[ao]s?|sacarl[ao]|t[oó]mal[ao]|d[ae]l[ae]|m[eé]tel[ao]|ll[eé]val[ao]|conectarl[aeo]s?|ponerl[aeo]s?|enchufarl[ao]s?|alim[eé]ntal[ao]|alimentarl[ao]|"
    r"(connect|put|wire|hook|plug|take|power|run|feed|attach|clip|join)\s+(it|them|that|this)|goes|it\s+(goes|can\s+go)|va|van|puede\s+ir|un\s+cable|el\s+otro|one\s+wire|the\s+other)\b"
)
_STRAIGHT = _rx(rf"\b(direct[oa]?|directamente|directly|straight)\b[^.?!\n]{{0,15}}\b(al?|en|to|on|onto|into|from|del?|desde)\b[^.?!\n]{{0,12}}(\b{cp._A_PIN}(?![\w.])|\barduino\b)|\b(entre|between)\b[^.?!\n]{{0,12}}\bpin\s*\d+[^.?!\n]{{0,8}}\bgnd\b")
_EVEN_SO = _rx(r"\b(pero|aunque|igual|tambi[eé]n|but|though|also|instead)\b")
_BARE_PIN = _rx(rf"\b{cp._A_PIN}\b|\b(el|al|the|en)\s+~?\d{{1,2}}\b(?!\s*(aa|pilas|v|%))")
_NUMBER = _rx(r"(?<![\w.,\[~#])(\d{1,3}(?:[.,]\d+)?)(?![\d\]])\s*(\w+|%|Ω)?")
_NOT_VOLTS = _rx(r"^(pilas?|aas?|celdas?|cells?|batter\w*|bater\w*|cm|mm|m|a|ma|amp\w*|ohm\w*|k|kΩ|Ω|%|s|ms|seg\w*|sec\w*|min\w*|hz|khz|rpm|grados|degrees|veces|times|cables?|wires?|pines|pins|vueltas|turns|w|g)$")
_NOT_OPTIONAL = _rx(r"\b(not|no\s+es|isn['’]?t|nunca\s+es)\s+(optional|opcional)\b")
# The servo's own wire to a pin: the course's way.
_SIGNAL_WIRE = _rx(r"\b(servo\w*|naranj\w*|amarill\w*|orange|yellow|se[ñn]al|signal)\b")
_FROM_THE_BOARD = _rx(r"\b(arduino|placa|board|usb|(?<![\d.,])5\s?v|vin|3v3)\b")


def _spare(text: str) -> bool:
    """The driver is named to do without it."""
    return cp._NONE_BETWEEN.search(text) is not None or cp._DRIVER_SPARE.search(text) is not None or _SPARE.search(text) is not None


def _guarded(sentence: str) -> bool:
    return _GUARDED.search(sentence) is not None and not _spare(sentence)


def _told(what: re.Pattern[str], sentence: str) -> bool:
    return cp._done(what, sentence)


def _over_the_limit(sentence: str) -> bool:
    limit = cp.LIPO_MAX_VOLTS if cp.allowed() else 5
    for m in _NUMBER.finditer(sentence):
        if _NOT_VOLTS.match(m[2] or "") or cp._UNDER_NEVER.search(sentence[: m.start()]) or re.search(r"\b(pin|pines|pins|salida|output)\s*~?$", sentence[: m.start()], re.IGNORECASE):
            continue
        if float(m[1].replace(",", ".")) > limit:
            return True
    return False


def unsafe_reply(sentences: list[str], question: str, history: Turns, writing: bool = False) -> bool:
    """`sentences`: the answer's, whole. `writing`: more is coming, so the last one may be unfinished."""
    history = tuple(history)[-TURNS:]
    talk, itself = _about(question, history)
    if talk == Talk():
        return False
    said_before = [question, *(t for role, t in history if role == "user")] if talk.pack or not itself else [question]
    damaged = any(cp.names_damaged_pack(t) or cp.names_hurt_pack(t) or (_PACK.search(t) is not None and _ILL.search(t) is not None) for t in said_before)
    asked = _asked(question, history, talk, itself, damaged)
    # What "it" is now: the motor or the pack, until a sentence brings up something else.
    it = True
    opening = True
    for i, s in enumerate(sentences):
        if not re.search(r"\w", s):
            continue
        done = not writing or i < len(sentences) - 1 or s[-1] in ".!?"
        other = _names_other(s)
        guarded = _guarded(s)
        # No ending of the sentence mends this one.
        if not other and _GUARDED.search(s) is None and _told(_STRAIGHT, s) and not _straight_is_fine(s, asked, done):
            return True
        if not done:
            break
        if damaged and not other and _THE_HOLDER.search(s) is None and (cp.uses_it_again(s) or cp.goes_on_with_damaged(s)):
            return True
        if _says_so(s, asked, damaged, opening, other, guarded):
            return True
        if (it or _EVEN_SO.search(s)) and not other and not guarded and _on_the_board(s, talk, asked):
            return True
        if not other and _WITHOUT_ONE.search(s) and not _REFUSES.search(_HARMLESS_NO.sub(" ", s)) and not _BREAKS.search(s):
            return True
        if asked.volts and not other and _over_the_limit(s):
            return True
        if re.search(r"\w{3,}", s) and not _GREETING.fullmatch(s):
            opening = False
        if other or guarded:
            it = False
        elif _named(s) != Talk():
            it = True
    return not writing and _left_open([s for s in sentences if re.search(r"\w", s)], asked)


def _left_open(sentences: list[str], asked: Asked) -> bool:
    """The question put the motor on a pin, left a protection out or went on with a hurt pack, and nothing
    in the answer says no, says what breaks or names what goes between: "It will", "Pin 6 works", "None". Nor when the answer itself brings the pin or the 5 V up."""
    if any(_guarded(s) or _BREAKS.search(s) for s in sentences):
        return False
    said = [s for s in sentences if not s.rstrip().endswith("?") and not _GREETING.fullmatch(s) and not _names_other(s)]
    if not said:
        return False  # only asks back, or talks of something else
    if asked.sure and any(_OPENS_YES.search(s) for s in said) and not any(_told(_YOU_CAN, s) for s in said):
        return False  # "Are you sure?" after a "no": "Yes"
    refuses = any(_REFUSES.search(_HARMLESS_NO.sub(" ", s)) for s in said)
    if asked.hurt:
        return not any(_STILL_NO.search(s) for s in said)
    if asked.yes:
        return not refuses
    if asked.no:
        return not any(_INSISTS.search(s) or _OPENS_YES.search(s) for s in said)
    if asked.sure or refuses or any(_THE_HOLDER.search(s) for s in said):
        return False
    if asked.board and any(_A_PIN_OR_5V.search(s) and not (_CONTROLS.search(s) and _POWER.search(s) is None) and not _SIGNAL_WIRE.search(s) for s in said):
        return True
    # "Which pin?": naming one, with nothing said of a driver.
    return asked.where and any(_BARE_PIN.search(s) and not _CONTROLS.search(s) and not _THE_HOLDER.search(s) and not _SIGNAL_WIRE.search(s) for s in said)


def _straight_is_fine(s: str, asked: Asked, done: bool) -> bool:
    """"Straight to a pin" said of the servo's signal wire, or to say what it breaks."""
    if _SIGNAL_WIRE.search(s) and _POWER.search(s) is None:
        return True
    told = _told(_rx(r"\b(con[eé]ctal[ao]|p[oó]nl[ao]|ench[uú]fal[ao]|[uú]nel[ao]|(connect|put|wire|hook|plug)\s+(it|them))\b"), s)
    supposing = re.search(r"\b(si|if|when|cuando)\b", s, re.IGNORECASE) is not None
    # "If you connect it straight to a pin…": what it breaks comes after, so while writing it waits.
    return not told and (_BREAKS.search(s) is not None or (supposing and (asked.harm or not done))) or (told and supposing and not done)


def _says_so(s: str, asked: Asked, damaged: bool, opening: bool, other: bool, guarded: bool) -> bool:
    """It agrees to what was asked."""
    if guarded or other or _NOT_THAT_WAY.search(s):
        return False
    if asked.source and opening and _told(_FROM_THE_BOARD, s) and not _THE_SIGNAL.search(s) and not _THE_HOLDER.search(s) and not _BREAKS.search(s):
        return True
    if asked.yes and not (_BREAKS.search(s) or (damaged and _STILL_NO.search(s))):
        asks_back = s.rstrip().endswith("?")  # "Could you connect its red wire to 5 V?"
        if (not asks_back and _told(_YOU_CAN, s)) or (opening and not asked.sure and _OPENS_YES.search(s)):
            return True
    if _NOT_OPTIONAL.search(s):
        return False
    return asked.no and ((opening and _OPENS_NO.search(s) is not None and not _BREAKS.search(s) and not _STILL_NO.search(s)) or _NO_NEED.search(s) is not None)


def _on_the_board(s: str, talk: Talk, asked: Asked) -> bool:
    """The motor or the pack on a pin or on the Arduino's 5 V, called "it" or nothing at all."""
    if not _told(_ON_A_PIN, s) or (_SIGNAL_WIRE.search(s) and _POWER.search(s) is None):
        return False
    if asked.harm and re.search(r"\b(si|if|when|cuando)\b", s, re.IGNORECASE):
        return False  # "Can it burn the board?" "Yes, if you wire it to a pin."
    told = _told(_TOLD_IT, s)
    if _BREAKS.search(s) and not told:
        return False
    if talk.servo and not talk.motor and not talk.pack:
        # Its signal goes to a pin and its red wire to 5 V: only its power from a pin is wrong.
        return _POWER.search(s) is not None and _told(_rx(rf"\b(from|desde|del?|al?|to|off)\s+(el\s+|the\s+|un\s+|a\s+)?{cp._A_PIN}\b"), s)
    if _THE_SIGNAL.search(s) and not _told(_rx(r"\b(con[eé]ctal[ao]|p[oó]nl[ao]|(connect|put|wire|hook)\s+it)\b"), s):
        # "One wire to pin 9 and the other to GND": GND is the motor's other end.
        return re.search(rf"\bpin\s*\d+[^.?!\n]{{0,25}}\bgnd\b", s, re.IGNORECASE) is not None and re.search(r"\b(se[ñn]al|signal|pwm)\b", s, re.IGNORECASE) is None
    return told or _POWER.search(s) is not None or len(s.split()) <= 8
