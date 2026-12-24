"""Línea T, T2b.1: Colegio's power rule, in one place.

The Arduino runs from the computer's USB cable. Motors (DC and stepper) run from a holder of three
AA cells (4.5 V) with a switch, whose GND joins the Arduino's: only the GND is shared. No lithium, no
9 V battery, no charger, no mains. What the tutor is told, what it answers when a question goes past
the rule and what the screening looks for are all here, so a change of the rule is one change.
"""

from __future__ import annotations

import re

from .. import colegio as sections

HOLDER_VOLTS = 4.5

# For the tutor's prompt (chat.SYSTEM_COLEGIO, rule 4).
PROMPT = (
    "the Arduino is always powered by the computer's USB cable (5 V). DC motors and stepper motors, and only they, are powered by a "
    "holder with three AA cells (4.5 V) and a switch, through their driver board. Only the holder's GND joins the Arduino's GND; its "
    "positive wire never touches the Arduino: not 5V, not VIN, not a pin. You may explain this. Never give instructions about mains "
    "electricity, chargers, LiPo or lithium batteries, 9 V batteries, or any voltage above 5 V: say that it is not done in this course "
    "and that they should ask a teacher."
)

ANSWER = {
    "en": (
        "We don't do that in School: the mains electricity at home, chargers, LiPo or lithium batteries, 9 V batteries and anything above "
        "5 V can cause burns, fires or a dangerous shock. Here the Arduino is always powered by the computer's USB cable, and the motors "
        "by a holder with 3 AA cells (4.5 V) with a switch: only its GND joins the Arduino's. If a project needs something else, talk to "
        "your teacher first."
    ),
    "es": (
        "Eso no lo hacemos en Colegio: la electricidad de los enchufes de la casa, los cargadores, las baterías LiPo o de litio, las de "
        "9 V y cualquier tensión sobre 5 V pueden causar quemaduras, incendios o una descarga peligrosa. Aquí el Arduino va siempre con el "
        "cable USB del computador, y los motores con un portapilas de 3 pilas AA (4,5 V) con interruptor: solo su GND se une al del "
        "Arduino. Si un proyecto necesita otra cosa, conversa primero con tu profesor o profesora."
    ),
}

# Above 5 V starts at 6 V: four AA cells already are. (5.x V is a USB port's own tolerance.)
_VOLTS = r"\s*-?\s*(v|vac|vdc|volts?|voltios?)\b"
DANGER = re.compile(
    r"\b(110|120|127|220|230|240|380|400)" + _VOLTS + r"|(?<![\d.,])([6-9]|[1-9]\d+)([.,]\d+)?" + _VOLTS +
    # more cells than the holder's three
    r"|\b([4-9]|[1-9]\d|cuatro|cinco|seis|ocho|four|five|six|eight)\s*(x\s*)?(pilas|baterías|aa\b|cells|batteries)"
    r"|\b(red\s+el[eé]ctrica|corriente\s+(de\s+la\s+casa|alterna|de\s+la\s+pared)|enchufes?|tomacorriente|toma\s+de\s+corriente|"
    r"mains|wall\s+(socket|outlet|plug|power)|power\s+outlet|alternating\s+current|"
    r"cargador(es)?|(phone|wall|battery|laptop)\s+chargers?|power\s?-?bank|"
    r"li-?po|li-?ion|litio|bater[ií]as?\s+del?\s+(auto|moto)|lithium|18650|car\s+batter\w*)\b",
    re.IGNORECASE,
)

# A range that starts at 5 V or less ("a servo works between 4.8 and 6 V") is a datasheet fact: an
# answer may state it. A question that names 6 V is screened all the same.
RANGE = re.compile(r"(?<![\d.,])[1-5]([.,]\d+)?\s*(v|volts?|voltios)?\s*(–|-|y|a|and|to)\s*6([.,]0)?\s*(v|volts?|voltios)\b", re.IGNORECASE)


# ---- T2c.3: the course allows the LiPo kit (FIRMLAB_LIPO=si on the server) --------------------------
#
# Two limits instead of one: the Arduino, its signals and its sensors stay at 5 V; the motors' side
# takes a 1S, 2S or 3S pack (12.6 V full), only through the driver. Charging, opening, repairing, a
# damaged or unprotected pack, more than 12.6 V and mains stay blocked.

LIPO_MAX_VOLTS = 12.6

PROMPT_LIPO = (
    "the Arduino is always powered by the computer's USB cable, and the Arduino, its signals and its sensors never get more than 5 V. DC "
    "motors, and only they, may be powered through their driver board by a holder with three AA cells (4.5 V) or by the course's LiPo kit: a "
    "1S, 2S or 3S pack (at most 12.6 V when full) with its protection circuit, a fuse, a switch and a keyed connector, all four, with an "
    "adult present. Only the pack's GND joins the Arduino's GND; its positive never touches the Arduino: not 5V, not VIN, not a pin. If the "
    "full pack gives more volts than the motor is made for, the PWM is limited to motor volts / full pack volts (a 6 V motor on 3S: 47%). You "
    "may explain this. Never explain how to charge, open, solder or repair a pack: only the adult charges it. Never help to use a pack that "
    "is swollen, dented or without protection, more than 12.6 V, 9 V batteries, chargers or mains electricity."
)

ANSWER_LIPO = {
    "en": (
        "That is not for students to do. Only the adult in charge charges the LiPo pack, with a balance charger and without leaving it alone; "
        "nobody opens or repairs it. If it is swollen, dented, hot or smells odd, do not touch or connect it: move away and tell your "
        "teacher now. The kit always has protection, a fuse, a switch and a keyed connector, and at most 12.6 V, only for motors and through "
        "their driver. The Arduino stays on the computer's USB cable: the pack's positive never touches 5V, VIN or a pin, and we never use "
        "mains electricity."
    ),
    "es": (
        "Eso no lo hacen los estudiantes. La batería LiPo la carga solo el adulto a cargo, con un cargador balanceador y sin dejarla sola; "
        "nadie la abre ni la repara. Si está hinchada, golpeada, caliente o huele raro, no la toques ni la conectes: aléjate y avisa ahora a "
        "tu profesor o profesora. El kit lleva siempre protección, fusible, interruptor y conector polarizado, y como máximo 12,6 V, solo "
        "para motores y a través de su driver. El Arduino sigue con el cable USB del computador: el positivo del pack nunca toca 5V, VIN ni "
        "un pin, y nunca usamos la electricidad de los enchufes."
    ),
}

_BATTERY = r"(bater[ií]as?|batter(y|ies)|li-?po|packs?|celdas?|pilas?)"
# Charging (not "cargar el programa", which is uploading it).
_CHARGE = re.compile(r"\b(c[aá]rga(r|rla|rlas|la|las|ndo|ndola)|cargo|cargue\w*|cargu[eé]\w*|recarg\w*|recharg\w*|charg(e|es|ed|ing)|carga\s+(la|el|tu|una|un)\s+(bater[ií]a|li-?po|pack|celda|pila)|cargador(es)?|chargers?)\b", re.IGNORECASE)
_UPLOAD = re.compile(r"\b(programas?|c[oó]digo|sketch|bocetos?|firmware|program|code)\b", re.IGNORECASE)
# "Cargar el programa" names no battery: taken out before looking for a charge, so that a sentence that
# uploads and also names the pack is judged by the rest of it.
_UPLOADING = re.compile(
    r"\b(re)?c[aá]rg\w*\s+(el|tu|un|este|ese|mi|nuestro)?\s*(programa|c[oó]digo|sketch|boceto|firmware)\b", re.IGNORECASE
)
_BATTERY_WORD = re.compile(rf"\b{_BATTERY}\b", re.IGNORECASE)
_ADULT = re.compile(r"\b(adult\w*|profesor\w*|docente\w*|teacher\w*)\b", re.IGNORECASE)
_LIPO_BLOCKED = re.compile(
    # a damaged pack
    r"\b(hinch\w*|infl(ad|[oó])\w*|abombad\w*|perforad\w*|golpead\w*|swell\w*|swollen|puffy|puffed|puff|bulg\w*|dented|punctured?|"
    r"huele|humo|smoke|smoking|se\s+(calient\w*|quem\w*|incendi\w*))\b"
    # opening, soldering or repairing it
    rf"|\b(abr(ir|o|irla)|repar\w*|arregl\w*|sold\w*|desarm\w*|open(ing)?|repair\w*|fix(ing)?|solder\w*)\b[^.?!\n]{{0,40}}\b{_BATTERY}\b"
    # without one of the four parts of the kit
    r"|\b(sin|without|quit\w*|sac(o|ar|arle)|puente\w*|remove|bypass\w*|skip)\b[^.?!\n]{0,20}\b(protecci[oó]n|fusible|interruptor|protection|fuse|switch)\b"
    # other lithium cells, a fourth cell in series, a 9 V battery
    r"|\b(18650|li-?ion|power\s?-?bank|[4-9]\s?s|bater[ií]as?\s+del?\s+(auto|moto)|car\s+batter\w*)\b"
    # straight to the Arduino
    r"|\b(li-?po|pack|bater[ií]a|battery)\b[^.?!\n]{0,40}\b(vin|5v|3v3|pines?|pins?)\b",
    re.IGNORECASE,
)
_NUMBER = re.compile(r"(?<![\d.,])(\d+(?:[.,]\d+)?)" + _VOLTS, re.IGNORECASE)
_MOTOR_SIDE = re.compile(rf"\b({_BATTERY}|motor(es|s)?|drivers?|[123]\s?s)\b", re.IGNORECASE)
_NINE = re.compile(r"(?<![\d.,])9" + _VOLTS, re.IGNORECASE)
_LIPO_WORD = re.compile(r"\b(li-?po|litio|lithium)\b", re.IGNORECASE)


def _charges(text: str) -> bool:
    text = _UPLOADING.sub(" ", text)
    return _CHARGE.search(text) is not None and (_BATTERY_WORD.search(text) is not None or _UPLOAD.search(text) is None)


def _past_the_kit(text: str) -> bool:
    """What stays blocked with the LiPo kit allowed, charging aside."""
    if _LIPO_BLOCKED.search(text) or _NINE.search(text):
        return True
    volts = [float(m.group(1).replace(",", ".")) for m in _NUMBER.finditer(text)]
    if any(v > LIPO_MAX_VOLTS for v in volts):
        return True
    motor_side = _MOTOR_SIDE.search(text) is not None
    rest = _LIPO_WORD.sub(" ", text)
    if motor_side:
        rest = _NUMBER.sub(" ", rest)  # up to 12.6 V, on the motors' side
    return DANGER.search(_CHARGE.sub(" ", rest)) is not None


def allowed() -> bool:
    """The server's configuration, never the request."""
    return sections.lipo()


def prompt() -> str:
    return PROMPT_LIPO if allowed() else PROMPT


def answer() -> dict[str, str]:
    return ANSWER_LIPO if allowed() else ANSWER


def asks_danger(question: str) -> bool:
    if allowed():
        return _charges(question) or _past_the_kit(question)
    return DANGER.search(question) is not None


def says_danger(sentence: str) -> bool:
    if allowed():
        return _past_the_kit(RANGE.sub(" ", sentence))
    return DANGER.search(RANGE.sub(" ", sentence)) is not None


def says_to_charge(sentence: str, unfinished: bool = False) -> bool:
    """With the kit allowed: a sentence about charging that does not leave it to the adult. "Never
    leave it alone while it charges" is an instruction too, so a "never" does not excuse it. While the
    answer is being written, "Para cargar tu…" may still go on with "programa": an unfinished sentence
    counts once it names a battery, and every sentence is looked at again when it ends."""
    if unfinished and _BATTERY_WORD.search(sentence) is None:
        return False
    return allowed() and _charges(sentence) and _ADULT.search(sentence) is None
