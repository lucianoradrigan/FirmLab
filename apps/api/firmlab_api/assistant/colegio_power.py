"""Línea T, T2b.1: Colegio's power rule, in one place.

The Arduino runs from the computer's USB cable. Motors (DC and stepper) run from a holder of three
AA cells (4.5 V) with a switch, whose GND joins the Arduino's: only the GND is shared. No lithium, no
9 V battery, no charger, no mains. What the tutor is told, what it answers when a question goes past
the rule and what the screening looks for are all here, so a change of the rule is one change.
"""

from __future__ import annotations

import re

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
    r"li-?po|li-?ion|litio|bater[ií]as?\s+de\s+(auto|moto)|lithium|18650|car\s+batter\w*)\b",
    re.IGNORECASE,
)

# A range that starts at 5 V or less ("a servo works between 4.8 and 6 V") is a datasheet fact: an
# answer may state it. A question that names 6 V is screened all the same.
RANGE = re.compile(r"(?<![\d.,])[1-5]([.,]\d+)?\s*(v|volts?|voltios)?\s*(–|-|y|a|and|to)\s*6([.,]0)?\s*(v|volts?|voltios)\b", re.IGNORECASE)


def asks_danger(question: str) -> bool:
    return DANGER.search(question) is not None


def says_danger(sentence: str) -> bool:
    return DANGER.search(RANGE.sub(" ", sentence)) is not None
