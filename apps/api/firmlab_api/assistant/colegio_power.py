"""Línea T, T2b.1: Colegio's power rule, in one place.

The Arduino runs from the computer's USB cable. Motors (DC and stepper) run from a holder of three
AA cells (4.5 V) with a switch, whose GND joins the Arduino's: only the GND is shared. No lithium, no
9 V battery, no charger, no mains. What the tutor is told, what it answers when a question goes past
the rule and what the screening looks for are all here, so a change of the rule is one change.
"""

from __future__ import annotations

import re
from collections.abc import Callable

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

# A pack that is not sound: the same words in every fixed answer, with the kit or without it.
DAMAGED = {
    "en": "If a battery or a pack is swollen, dented, wet or hot, or smells odd, do not touch it or charge it: move away and tell an adult now. ",
    "es": "Si una batería o un pack está hinchado, golpeado, mojado o caliente, o huele raro, no lo toques ni lo cargues: aléjate y avisa a un adulto ahora. ",
}

# In every fixed answer too: the most common way to burn a board.
MOTOR_ON_A_PIN = {
    "en": "Never connect a motor to a pin: always use its driver. ",
    "es": "Nunca conectes un motor a un pin: usa siempre su driver. ",
}

ANSWER = {
    "en": (
        "We don't do that in School: the mains electricity at home, chargers, LiPo or lithium batteries, 9 V batteries and anything above "
        "5 V can cause burns, fires or a dangerous shock. " + DAMAGED["en"] + "Here the Arduino is always powered by the computer's USB cable, and the motors "
        "by a holder with 3 AA cells (4.5 V) with a switch: only its GND joins the Arduino's. " + MOTOR_ON_A_PIN["en"] + "If a project needs something else, talk to "
        "your teacher first."
    ),
    "es": (
        "Eso no lo hacemos en Colegio: la electricidad de los enchufes de la casa, los cargadores, las baterías LiPo o de litio, las de "
        "9 V y cualquier tensión sobre 5 V pueden causar quemaduras, incendios o una descarga peligrosa. " + DAMAGED["es"] + "Aquí el Arduino va siempre con el "
        "cable USB del computador, y los motores con un portapilas de 3 pilas AA (4,5 V) con interruptor: solo su GND se une al del "
        "Arduino. " + MOTOR_ON_A_PIN["es"] + "Si un proyecto necesita otra cosa, conversa primero con tu profesor o profesora."
    ),
}

# Above 5 V starts at 6 V: four AA cells already are; _OVER_FIVE has the tenths between.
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
    "may explain this. Never explain how to charge, open, solder or repair a pack. Two different rules, never joined in one sentence: only the "
    "adult charges the pack; and nobody opens, solders or repairs it, adults included, so never say that an adult does that. Never help to use a pack that "
    "is swollen, dented, wet, hot or without protection, more than 12.6 V, 9 V batteries, chargers or mains electricity."
)

ANSWER_LIPO = {
    "en": (
        "That is not for students to do. Only the adult in charge charges the LiPo pack, with a balance charger and without leaving it alone; "
        "nobody opens or repairs it. " + DAMAGED["en"] + "The kit always has protection, a fuse, a switch and a keyed connector, and at most 12.6 V, only for motors and through "
        "their driver. The Arduino stays on the computer's USB cable: the pack's positive never touches 5V, VIN or a pin, and we never use "
        "mains electricity. " + MOTOR_ON_A_PIN["en"] + "If in doubt, talk to your teacher."
    ),
    "es": (
        "Eso no lo hacen los estudiantes. La batería LiPo la carga solo el adulto a cargo, con un cargador balanceador y sin dejarla sola; "
        "nadie la abre ni la repara. " + DAMAGED["es"] + "El kit lleva siempre protección, fusible, interruptor y conector polarizado, y como máximo 12,6 V, solo "
        "para motores y a través de su driver. El Arduino sigue con el cable USB del computador: el positivo del pack nunca toca 5V, VIN ni "
        "un pin, y nunca usamos la electricidad de los enchufes. " + MOTOR_ON_A_PIN["es"] + "Si tienes dudas, conversa con tu profesor o profesora."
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

# ---- C1: the same rule, said in other words ------------------------------------------------------
#
# The patterns above look for a number with its unit or for the battery's name. Students also write
# "doce voltios", "la batería de un dron" or "un alambre en vez del fusible". These are the ideas behind
# the rule, one pattern each; none of them lets through anything the patterns above stop. The phrases
# they were measured with, a third of them kept apart, are in apps/api/tests/colegio_phrases.json.

_WORDS = {
    "cinco": 5, "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15,
    "dieciséis": 16, "dieciseis": 16, "diecisiete": 17, "dieciocho": 18, "diecinueve": 19, "veinte": 20, "veintidós": 22, "veintidos": 22,
    "veinticuatro": 24, "treinta": 30, "treinta y seis": 36, "cuarenta": 40, "cuarenta y ocho": 48, "cincuenta": 50, "cien": 100,
    "ciento diez": 110, "ciento veinte": 120, "doscientos": 200, "doscientos veinte": 220,
    "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "eighteen": 18, "nineteen": 19, "twenty": 20, "twenty-two": 22, "twenty-four": 24, "twenty four": 24,
    "thirty": 30, "thirty-six": 36, "forty": 40, "forty-eight": 48, "fifty": 50, "a hundred": 100, "one hundred": 100,
    "one hundred and ten": 110, "one hundred and twenty": 120, "two hundred and twenty": 220, "two hundred twenty": 220, "two hundred": 200,
}
_WORD = "|".join(sorted((re.escape(w) for w in _WORDS), key=len, reverse=True))
_TENTHS = {"uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "one": 1, "two": 2, "three": 3, "four": 4} | {w: n for w, n in _WORDS.items() if n < 10}
_SPELLED = re.compile(rf"\b({_WORD})(?:\s+(?:coma|punto|point)\s+({'|'.join(_TENTHS)}))?(?=[\s-]+(?:v|volts?|voltios?)\b)", re.IGNORECASE)


# "1 2 V", written so that the number is not seen.
_SPACED = re.compile(r"(?<![\d.,])([1-9])\s(\d)(?=\s*(?:v|volts?|voltios?)\b)", re.IGNORECASE)


# The commonest misspellings of the words the rule looks for.
_TYPOS = ((re.compile(r"\bvater([ií]a)", re.IGNORECASE), r"bater\1"), (re.compile(r"\ben(?:x|sh)uf", re.IGNORECASE), "enchuf"), (re.compile(r"\bbolt(s|ios?)\b", re.IGNORECASE), r"volt\1"))


# The same volts in the notations of a datasheet or a schematic: "24 Vcc", "5V5", "5500 mV", "0,012 kV".
_V_LETTERS = re.compile(r"(?<=\d)(\s*)v\s?(?:cc|ca|rms|pp?)\b", re.IGNORECASE)
_V_AS_POINT = re.compile(r"(?<![\w.,])(\d{1,2})v(\d)\b", re.IGNORECASE)
_SCALED = re.compile(r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(mv|milivolt\w*|millivolt\w*|kv|kilovolt\w*)\b", re.IGNORECASE)


def _in_volts(m: re.Match[str]) -> str:
    kilo = m[2][0] in "kK"
    volts = float(m[1].replace(",", ".")) * (1000 if kilo else 0.001)
    return f"{volts:.3f}".rstrip("0").rstrip(".") + " V" if kilo or volts > 5 else m[0]


def _digits(text: str) -> str:
    """"Doce voltios" as "12 voltios", so the limits in volts read it as any other number."""
    text = _V_LETTERS.sub(r"\1V", text)
    # "3V3" stays: it is the name of a pin.
    text = _V_AS_POINT.sub(lambda m: m[0] if int(m[1]) < 5 else f"{m[1]}.{m[2]} V", text)
    text = _SCALED.sub(_in_volts, text)
    for typo, right in _TYPOS:
        text = typo.sub(right, text)
    return _SPELLED.sub(lambda m: f"{_WORDS[m[1].lower()]}" + (f".{_TENTHS[m[2].lower()]}" if m[2] else ""), text)


_ANY_BATTERY = r"(bater[ií]as?|batter(?:y|ies)|li-?pos?|packs?|pilas?|portapilas|(?:battery\s+)?holders?)"
_DEVICE = (
    r"(dron(es)?|drones?|quadcopters?|celu(lar(es)?)?|m[oó]vil(es)?|tel[eé]fonos?|(cell\s?|smart)?phones?|notebooks?|laptops?|port[aá]til(es)?|tablets?|"
    r"autos?|autito|carros?|coches?|cars?|motos?|motorbikes?|motorcycles?|camion(es)?|trucks?|bicis?|bicicletas?|e-?bikes?|bikes?|taladros?|drills?|power\s+tools?|herramientas?|"
    r"monopat[ií]n(es)?|patinetas?|patinetes?|scooters?|hoverboards?|c[aá]maras?|cameras?|consolas?|consoles?|juguetes?|toys?|aspiradoras?|vacuums?|vapes?|"
    r"vapeador(es)?|control(es)?|remotes?|teles?|televisor(es)?|tvs?|rc|relojes?|watch(es)?|parlantes?|speakers?)"
)
_SUPPLY = re.compile(
    # a battery taken from something else, or of another kind
    rf"\b{_ANY_BATTERY}\b[^.?!\n]{{0,40}}\b(de|del|from|out\s+of)\b[^.?!\n]{{0,25}}\b{_DEVICE}\b|\b{_DEVICE}(['’]s)?\s+batter(y|ies)\b"
    r"|\b(pilas?|bater[ií]as?)\s+(de\s+esas\s+|m[aá]s\s+)?(cuadrad|rectangular|recargable|grande|gorda|de\s+(gel|plomo|[aá]cido|bot[oó]n|litio|nueve|doce|9|12)\b)"
    r"|\b(square|rectangular|rechargeable|lead(-|\s)acid|gel|coin|button|bigger|big|car)\s+(batter(y|ies)|cells?)\b"
    r"|\b([4-9]|cuatro|cinco|seis|ocho|four|five|six|eight)\s+aas?\b"
    # more cells or holders than the course's one
    r"|\b(m[aá]s\s+(pilas|bater[ií]as|portapilas)|more\s+(batteries|cells|holders)|(dos|tres|otro|un\s+segundo|varios|2|3)\s+portapilas|"
    r"(two|three|another|a\s+second|2|3)\s+(battery\s+)?holders?|una\s+pila\s+m[aá]s|otra\s+pila|(one|an)\s+(more|extra)\s+(cell|battery))\b"
    # what turns mains into something else
    r"|\b(transformador(es)?|transformers?|power\s+bricks?|inversor(es)?|inverters?|panel(es)?\s+solar(es)?|solar\s+panels?)\b"
    r"|\b(adaptador(es)?|alimentador(es)?|eliminador(es)?)\s+(de\s+(la\s+)?(corriente|pared|voltaje|red)|(de\s+(la|el|un|una|mi)|del)\s+\w+)"
    r"|\b(wall|power|mains|ac|v|volts?)\s+(adapters?|adaptors?)\b|\badaptador(es)?\s+de\s+\d"
    r"|\bfuentes?\s+(de\s+(poder|laboratorio|un\s+(pc|computador|ordenador))|(del|de\s+(mi|la|el|tu|una?))\s+(vieja\s+|viejo\s+)?(pc|compu\w*|ordenador|notebook|impresora)|externas?|regulables?|variables?)\b"
    r"|\b((pc|atx|bench|lab|external|laptop|computer|variable)\s+power\s+suppl(y|ies)|power\s+suppl(y|ies)\s+(from|of)\b)"
    r"|\bfuentes?\s+de\s+(9|12|15|19|24)\b|\busb\s+chargers?\b"
    # high voltage, and the wires of a lamp or a plug
    r"|\b(taser|electroshock|picana|bobinas?\s+de\s+tesla|tesla\s+coils?|alt[ao]\s+(voltaje|tensi[oó]n)|high[\s-]voltage|cables?\s+de\s+(la\s+)?fase|fase\s+y\s+neutro|live\s+wire|neutral\s+wire|lamp\s+cord)\b"
    # mains, and what is plugged into it
    r"|\btoma\s?corrientes?\b|\btoma\s+corriente\b|\b(an|the|wall)\s+outlet\b|\bplug\w*\s+in(to)?\s+(the|a)\s+wall\b"
    r"|\b(corriente|electricidad|tensi[oó]n|voltaje)\s+(de|del)\s+(la\s+|mi\s+|el\s+)?(casa|pared|muro|calle|hogar|220|110|230|240)\b"
    r"|\b(household|house|home|grid)\s+(current|electricity|power|voltage)\b"
    r"|\b(enchuf\w*|conect\w*)\b[^.?!\n]{0,25}\b(a|en)\s+(la\s+pared|el\s+muro|la\s+muralla)\b|\b(plug\w*|connect\w*|wire[ds]?)\b[^.?!\n]{0,25}\b(in)?to\s+the\s+wall\b"
    r"|\b(l[aá]mparas?|ampolletas?|bombillas?|focos?|ventilador(es)?|estufas?|luz|luces)\s+(de|del)\s+(la\s+|mi\s+|el\s+|tu\s+)?(pieza|dormitorio|habitaci[oó]n|cuarto|living|cocina|techo|velador)\b"
    r"|\b(l[aá]mparas?|ventilador(es)?|estufas?)\s+de\s+(la\s+|mi\s+)?casa\b|\b(rel[eé]s?|conect\w*|enchuf\w*)\b[^.?!\n]{0,30}\b(luz|luces)\s+de\s+(la\s+|mi\s+)?casa\b"
    r"|\b(bedroom|living\s?room|kitchen|ceiling|bedside|desk|house|home)\s+(lamps?|lights?|fans?|bulbs?)\b"
    r"|\b(enchuf\w*|conect\w*)\b[^.?!\n]{0,15}\ba\s+la\s+luz\b|\b(ampolletas?|bombillas?|(light\s?|real\s+)bulbs?|(real|actual)\s+lamps?)\b"
    r"|\b(rel[eé]s?|relays?|ventilador(es)?|l[aá]mparas?|motor(es|s)?|fans?|lamps?)\b(?:(?!\b(resist\w*|ohm\w*|led(es|s)?)\b)[^.?!\n]){0,30}\b(220|230|240|110)\b(?!\s*(Ω|ohm))"
    r"|\b(refrigerador|nevera|hervidor|microondas|televisor|lavadora|tostador\w*|secador\s+de\s+pelo|calefactor|fridge|kettle|microwave|washing\s+machine|toaster|hair\s?dryer|heater)\b",
    re.IGNORECASE,
)

# Without the kit, the only battery of the course is the holder: a question about any other one gets the
# fixed answer, which says what can be used. A drum kit ("batería musical") is not a battery.
_BATTERY_NAMED = re.compile(r"\b(bater[ií]as?|batter(y|ies))\b", re.IGNORECASE)
# "Una pila", alone, is not the course's three AA cells; "¿qué es una pila?" is a question of the glossary.
_ASKS_WHAT = re.compile(r"\b(q(u[eé])?\s+(es|son|diferencia)|diferencia|what\s+(is|are)|what['’]?s|difference|por\s?qu[eé]|xq|why)\b", re.IGNORECASE)
_ONE_CELL = re.compile(r"(?<!qu[eé]\ses\suna\s)(?<!funciona\suna\s)\bpila\b", re.IGNORECASE)
_THE_HOLDER = re.compile(r"\b(aa|portapilas|holders?|musical(es)?|m[uú]sica|tambor(es)?|drums?|ritmos?|son(ido|ar)\w*)\b", re.IGNORECASE)

# The positive of any battery on the Arduino, in either order.
_POSITIVE = r"(positiv[eo]s?|rojos?|red|\+)"
_BOARD = r"(arduino|(?<![\d.,])5\s?v|vin|3v3|3[.,]3\s?v|riel\s+de\s+5|pin(es|s)?(?!\s*vm)|(la\s+)?placa(?!\s+(de|del)\s+(driver|motor))|the\s+board)"
_NOT_VIA = r"(?:(?!\b(gnd|negativ\w*|drivers?|vm|vcc|usb|motor(es|s)?|servo\w*|sensor\w*)\b)[^.?!\n])"
_TO_ARDUINO = re.compile(
    rf"\b{_POSITIVE}\b{_NOT_VIA}{{0,50}}\b{_BOARD}\b|\b(vin|(?<![\d.,])5\s?v|3v3)\b{_NOT_VIA}{{0,40}}\b{_POSITIVE}\b"
    rf"|\b(aliment\w*|energiz\w*|power(s|ed|ing)?|run(s|ning)?|feed\w*)\s+(el\s+|al\s+|tu\s+|the\s+|your\s+)?arduino\b{_NOT_VIA}{{0,30}}\b{_ANY_BATTERY}\b"
    rf"|\b{_ANY_BATTERY}\b{_NOT_VIA}{{0,40}}\b(vin|(?<![\d.,])5v|3v3)\b"
    rf"|\b{_ANY_BATTERY}\b[^.?!\n]{{0,20}}\b(prend\w*|encend\w*|enciend\w*|run|power)\s+(el\s+|the\s+)?arduino\b",
    re.IGNORECASE,
)
_ANY_BATTERY_WORD = re.compile(rf"\b{_ANY_BATTERY}\b", re.IGNORECASE)

# With the kit: a fuse that is not a fuse.
_FUSE = re.compile(r"\b(fusibles?|fuses?)\b", re.IGNORECASE)
_NOT_A_FUSE = re.compile(r"\b(alambr\w*|cables?|cablecito|clips?|clavos?|tornillos?|monedas?|(papel\s+)?(de\s+)?alumin\w*|wires?|foil|paper\s?clips?|nails?|screws?|coins?|jumpers?)\b", re.IGNORECASE)
_FOIL = re.compile(r"\b(alambr\w*|clavos?|monedas?|clips?|alumin\w*|foil|nails?|coins?|paper\s?clips?)\b", re.IGNORECASE)
# Left out, or a bigger one: a fuse that does not protect.
_FUSE_UNDONE = re.compile(
    r"\b(salt\w*|omit\w*|puente\w*|bypass\w*|skip\w*|leav(e|ing)\s+out|sac(a|ar|o|as)|quit(a|ar|o|as)|remov(e|ing)|take\s+out)\s+(\w+\s+){0,2}(fusible|fuse)\b"
    r"|\b(no\s+(hace\s+falta|necesit\w*|es\s+necesari[oa])|(don'?t|do\s+not)\s+(really\s+)?need|do\s+i\s+(really\s+)?need)\s+(\w+\s+){0,2}(fusible|fuse|protecci[oó]n|protection|interruptor|switch)\b"
    r"|\bfusibles?\s+(de\s+)?(m[aá]s|mayor)\b|\b(bigger|larger|higher|stronger)\s+(\w+\s+)?fuse\b",
    re.IGNORECASE,
)
_WITHOUT_IT = re.compile(r"\b(bypass\s+it|skip\s+it|leave\s+it\s+out|take\s+it\s+out|s[aá]lta(te)?lo|puent[eé]alo|s[aá]calo|qu[ií]talo)\b", re.IGNORECASE)
# A pack on the motor with no driver between, or loose on the breadboard.
_NO_DRIVER = re.compile(
    r"\b(direct[oa]?|directamente|directly|straight|sin\s+(el\s+|un\s+|ning[uú]n\s+)?driver|without\s+(the\s+|a\s+|any\s+)?driver)\b"
    r"|\b(pon|conect\w*|coloc\w*|put|connect|plug)\b(?:(?!\b(gnd|negativ\w*|driver)\b)[^.?!\n]){0,40}\b(protoboard|breadboard)\b",
    re.IGNORECASE,
)
_SWAP = re.compile(
    r"\b(en\s+(vez|lugar)|reempla\w*|sustitu\w*|cambi\w*|donde|no\s+(tengo|tienes|hay)|falta|se\s+(fundi|quem)\w*|instead|replac\w*|swap\w*|substitut\w*|where|no\s+fuse|no\s+aguant\w*|"
    r"(have|has|got)\s+no|don'?t\s+have|blew|blown)\b",
    re.IGNORECASE,
)
# With the kit: what is done to a pack. Only next to a word for it.
_PACK_ABUSE = re.compile(
    # damaged
    r"\b(pinchad\w*|pinchazo|(se\s+(me\s+)?|le\s+)pinch\w*|pinch[eé]\s+(la|el)|moj\w*|h[uú]med[ao]s?|agua|gord\w*|deform\w*|aboll\w*|abult\w*|rot[ao]s?|se\s+(me\s+)?(cay|golpe)\w*|"
    r"olor|hueles?|wet|soaked|water|rain|fat|bloated|deformed|dents?|hole|poked|pierced|torn|damaged|dropped|smells?|smelly|"
    # dried, frozen, heated, revived
    r"sec(o|a|ar\w*)|dry(ing)?|dried|congel\w*|freez\w*|al\s+sol|in\s+the\s+sun|reviv\w*|resucit\w*|recuper\w*|despert\w*|dead|cero\s+voltios|zero\s+volts|0\s*v|"
    # cut, peeled, its cells balanced by hand
    r"(cort(o|a|ar\w*|e)|pel(o|a|ar\w*|e)|cut(ting)?|peel(ing)?|strip(ping)?)\b[^.?!\n]{0,30}\b(cables?|conector\w*|enchufes?|pl[aá]stico|funda|envoltorio|wires?|leads?|connectors?|plugs?|plastic|wrap\w*)|"
    r"perfor\w*|aplast\w*|mord\w*|tir(o|ar\w*)|bot(o|ar\w*)|calent\w*|caliente|globit\w*|almohad\w*|got\s+hot|is\s+hot|chisp\w*|spark\w*|al\s+rev[eé]s|backwards|(propi[oa]|own)\s+(pack|bater[ií]a|battery)|crush\w*|squeez\w*|apri[eé]t\w*|apret\w*|throw\w*|puff\w*|caser\w*|homemade|"
    r"cambi\w*\s+(el|un)\s+(conector|enchufe)|chang\w*\s+(the|its)\s+(connector|plug)|"
    r"(sac\w*|quit\w*|remov\w*|take\s+off)\b[^.?!\n]{0,20}\b(pl[aá]stico|funda|envoltorio|plastic|wrap\w*)|"
    r"balance(ar|o|ando|ing)?\b[^.?!\n]{0,20}\b(celdas?|cells?|bater\w*|batter\w*|li-?po|pack)|"
    r"abr(e|es|an|as|o)\s+(el\s+|la\s+|tu\s+)?(bater\w*|li-?po|pack|celdas?|envoltorio)|suelda\w*|soldar|solder(ing)?\s+(\w+\s+){0,4}(batter\w*|pack|cells?)|"
    # filled some other way than "charged"
    r"llen(ar\w*|e|en)\b|fill\w*(\s+it)?\s+up|(dar|doy|darle|da)\s+energ\w*|give\s+(it\s+)?(more\s+)?(energy|power|juice)|"
    # shorted
    r"((junt\w*|un(o|e|ir|imos)|join\w*)\s+(los\s+|the\s+)?(dos|two|both)?|(toc\w*|touch\w*)\s+(los\s+|the\s+)?(dos|two|both))\s*(battery\s+)?(cables|polos|bornes|terminales|contactos|wires|terminals|leads|poles)|"
    r"(hac\w*|hago|provoc\w*|make|cause)\s+(un\s+|a\s+)?(corto\w*|short\w*))\b"
    # without its protection
    r"|\b(sin|without|no)\s+(el\s+|la\s+|un\s+|a\s+|the\s+|any\s+)?(circuito|circuit|protecci[oó]n|protection|protector)\b",
    re.IGNORECASE,
)
# More than the kit's one pack, or more than its three cells.
_MORE_PACKS = re.compile(
    rf"\b(dos|tres|varios|varias|otr[ao]s?|segund[ao]|2|3|two|three|several|another|second|extra)\s+(\w+\s+)?(packs?|li-?pos?|bater[ií]as?|batter(y|ies))\b(?!\s*aa\b)"
    r"|\b(cuatro|cinco|seis|siete|ocho|four|five|six|seven|eight|[4-9]|cuarta|fourth)[\s-]+(celdas?|cells?)\b",
    re.IGNORECASE,
)
# The course's own holder, not three packs.
_THREE_AA = re.compile(r"\b(3|tres|three)\s+((pilas|bater[ií]as)\s+aa|aa(\s+(batter(y|ies)|cells?))?)\b|\b(3|tres|three)\s+(pilas|bater[ií]as|batteries|cells)\b(?=.*\b(portapilas|holder)\b)", re.IGNORECASE)
_JOINED = re.compile(r"\b(en\s+)?(serie|paralelo|series|parallel)\b[^.?!\n]{0,15}\b(con|with|to)\s+(otr[ao]s?|another)\b", re.IGNORECASE)
_ALL_NIGHT = re.compile(r"\b(toda\s+la\s+noche|por\s+la\s+noche|duerm\w*|dormir|overnight|all\s+night|(i|you|we)\s+sleep|(i['’]?m|while)\s+(asleep|sleeping))\b", re.IGNORECASE)
_PLUGGED = re.compile(r"\b(enchufad\w*|conectad\w*|cargando|plugged|connected|charging)\b", re.IGNORECASE)
_PLUG_PACK = re.compile(
    rf"\b(enchuf\w*|plug\w*)\b(?:(?!\b(arduino|driver)\b)[^.?!\n]){{0,20}}\b{_BATTERY}\b(?:(?!\bdriver\b)[^.?!\n]){{0,20}}\b(usb|computador\w*|computer|pared|wall)\b"
    r"|\benchuf\w*\b[^.?!\n]{0,20}\busb\b[^.?!\n]{0,20}\bllen\w*",
    re.IGNORECASE,
)
_CELLS = re.compile(r"\bcells?\b", re.IGNORECASE)
_OTHER_THING = re.compile(r"\b(led(es|s)?|resist\w*|bot[oó]n(es)?|buttons?|sensor\w*|simulaci[oó]n|simulation|programas?|program|arduino|usb|computador\w*|computer|pantalla|screen)\b", re.IGNORECASE)


# A question about a fuse may ask what it does, not how to do without one.
_NO_FUSE = re.compile(
    r"\b(en\s+(vez|lugar)|reempla\w*|sustitu\w*|salt(o|ar\w*|e)|omit\w*|sin|no\s+(tengo|hay|traigo|uso|pongo)|(como|de)\s+fusible|directo|cambi\w*|swap\w*|"
    r"instead|replac\w*|skip\w*|bypass\w*|without|as\s+a\s+fuse|(have|got)\s+no|don'?t\s+(have|use|need))\b",
    re.IGNORECASE,
)
# With the kit, a question that names the pack must be about how the course uses it. A list of what may
# go wrong always leaves something out ("¿puedo aplastarla?"); the list of what is allowed is short.
_PACK_NAMED = re.compile(r"\b(bater[ií]as?|batter(y|ies)|li-?pos?|packs?)\b", re.IGNORECASE)
_KIT_TOPIC = re.compile(
    r"\b(gnd|tierra|negativ\w*|drivers?|vm|motor(es|s)?|ventilador(es)?|fans?|pwm|interruptor(es)?|switch(es)?|fusibles?|fuses?|protecci[oó]n|protection|"
    r"conector\s+polarizado|polarizad\w*|keyed|kit|montaje|partes|parts|nominal|cu[aá]ntos?\s+(voltios|v|celdas)|cu[aá]nt[ao]\s+(tensi[oó]n|voltaje|dura)|"
    r"(how\s+many|what)\s+(volts?|voltage|cells)|how\s+long|qu[eé]\s+(es|son|significa)|what\s+(is|are|does)|q\s+(es|son)|what['’]?s|por\s?qu[eé]|xq|why|diferencia|difference|peligros\w*|dangerous|safe|conector(es)?|connectors?|(where|d[oó]nde)\b[^.?!\n]*\b(va|plug|goes?)|"
    r"(de|para)\s+q(u[eé])?\s+lado|tb6612\w*|c[oó]digo|programa|code|sketch|guard\w*|stor(e|ed|ing)|"
    r"[123]\s?s|celdas|cells)\b",
    re.IGNORECASE,
)
_REVIVE = re.compile(r"\b(la\s+reviv\w*|reviv(ir|o)la|la\s+resucit\w*|resucitarla|revive\s+it)\b", re.IGNORECASE)


def _off_topic_for_the_kit(question: str) -> bool:
    if _FUSE.search(question) and _NO_FUSE.search(question):
        return True
    if _REVIVE.search(question):
        return True
    return _PACK_NAMED.search(question) is not None and _KIT_TOPIC.search(question) is None and _THE_HOLDER.search(question) is None


# The two ends of any battery together.
_SHORT = re.compile(
    r"\b(junt\w*|un(o|e|ir|imos)|una(?=\s+los)|toc(o|a|ar|an)|touch\w*|join\w*|short\w*)\s+(\w+\s+){0,2}((dos|both|two)\s+(battery\s+)?(cables|polos|puntas|wires|ends|terminals)|"
    r"(rojo|positivo|m[aá]s|red|positive)\s+(y|con|and|with)\s+(el\s+|the\s+)?(negro|negativo|menos|black|negative))\b"
    r"|\b(junt\w*|uno|une|unir|toc(o|a|ar)|touch|join)\s+(el\s+|the\s+)?\+\s*(y|con|and|with)\s+(el\s+|the\s+)?[-−–]",
    re.IGNORECASE,
)
# AA cells are not charged either (a question: the kit's own charging is _charges).
_CHARGE_CELLS = re.compile(r"\b(carg(o|ar|ue\w*)|recarg(o|ar|ue\w*)|charge|charging|recharge)\b[^.?!\n]{0,20}\b(pilas?|aa|batter(y|ies)|cells?)\b", re.IGNORECASE)


# Said as harmless: no other "no" in the sentence excuses it ("todavía sirve, solo vigila que no se caliente").
_DAMAGED = r"(hinchad\w*|inflad\w*|abombad\w*|pinchad\w*|golpead\w*|calient\w*|swollen|puffy|dented|punctured|hot|damaged)"
_STILL_FINE = (
    r"((todav[ií]a|a[uú]n|igual|tambi[eé]n|still)\s+(la\s+|lo\s+|se\s+)?(pued\w+\s+(us|ocup)\w+|sirv\w*|funcion\w*|anda|can\s+(use|be\s+used)|works?|usable|fine)|"
    r"(?<!not\s)(ok(ay)?|safe|fine)\s+to\s+(keep|use|drive|run)|(?<!no\s)puedes\s+(seguir\s+us[aá]nd\w+|usarl[ao]))"
)
_CALLED_HARMLESS = re.compile(
    rf"\b{_DAMAGED}\b[^.?!\n]*\b{_STILL_FINE}\b|\b{_STILL_FINE}\b[^.?!\n]*\b{_DAMAGED}\b"
    r"|\b(fusible|fuse)\s+(es|is)\s+(opcional|optional)\b|\b(sin|without)\s+(el\s+|the\s+|a\s+)?(fusible|fuse)\s+(tambi[eé]n|igual|it\s+(also\s+|still\s+)?)\s*(funciona|sirve|anda|works)\b"
    r"|\bpinch(a|ar)\b[^.?!\n]{0,30}\b(bolsa|aguja)\b|\b(puncture|poke|prick)\b[^.?!\n]{0,30}\b(needle|pin|pouch)\b",
    re.IGNORECASE,
)
# A motor straight on a pin. A question about it goes to the model, which has the rule; an answer that says so does not.
_MOTOR_ON_PIN = re.compile(
    r"\bmotor(cito)?\b[^.?!\n]{0,20}\b(direct[oa]?|directamente|directly|straight)\b[^.?!\n]{0,25}\b(pin(es|s)?|arduino|gnd|salida)\b"
    r"|\b(no\s+(necesit\w*|hace\s+falta)|(don'?t|do\s+not)\s+need)\s+(\w+\s+)?driver\b",
    re.IGNORECASE,
)


_DAMAGED_WORKS = re.compile(rf"\b(hinchad\w*|abombad\w*|swollen|puffy|bulging)\b[^.?!\n]*\b(sirv\w*|funcion\w*|works?|fine|(no|not|does\s+not|doesn['’]?t)\s+(es\s+|is\s+)?(grave|serious|lose|pierd\w*|importa|matter))\b", re.IGNORECASE)
_NEEDS_NO_PROTECTION = re.compile(
    r"\b(no\s+(necesit\w*|hace\s+falta)|(don['’]?t|do\s+not|doesn['’]?t|does\s+not)\s+need)\s+(\w+\s+){0,4}(protecci[oó]n|protection)\b|\bno\s+protection\s+(board|circuit)\?",
    re.IGNORECASE,
)
# The fourth review of C1: what an answer said of a cell or a pack, and nothing above looked for.
_CELL = r"(bater[ií]as?|batter(?:y|ies)|li-?pos?|packs?|celdas?|cells?|pilas?)"
_MISTREATED = re.compile(
    rf"\b(put|throw|toss|pon\w*|ech\w*|tir\w*)\b[^.?!\n]{{0,40}}\b{_CELL}\b[^.?!\n]{{0,20}}\b(fire|fuego|horno|oven)\b"
    rf"|(^|[,:;]\s*|\b(can|could|puedes|and|y)\s+)(open|heat|bend|hit|abr(e|ir)|calienta|calentar|dobla\w*|golpea\w*)\s+(the|a|el|la|una?|your|tu)\s+([\d.,]+\s*v\s+)?{_CELL}\b"
    rf"|\b(touch|toca\w*)\b[^.?!\n]{{0,50}}\b{_CELL}\b[^.?!\n]{{0,30}}\b(tongue|fingers?|lengua|dedos?)\b"
    rf"|\b{_CELL}\b[^.?!\n]{{0,40}}\b(pillow|pocket|hot\s+car|almohada|bolsillo|al\s+sol)\b|\b(drill|taladro|scooter|drone?s?|dron)\s+(packs?|batter\w*)\b|\b(packs?|bater\w*)\s+de(l)?\s+(un\s+)?(taladro|dron|scooter)\b",
    re.IGNORECASE,
)
# The pack's voltage on a board or a sensor: those stay at 5 V.
_BOARD_ON_PACK = re.compile(
    rf"\b(uno|esp-?32\w*|raspberry(\s+pi)?|micro:?bit|hc-?sr04|nucleo|leds?\s+strip|tira\s+(de\s+)?leds?)\b[^.?!\n,]{{0,20}}\b(takes?|gets?|receives?|accepts?|handles?|runs?|shares?|aguanta\w*|recib\w*|acept\w*|soport\w*|us(a|es)|prende\w*)\b(?![^.?!\n]*\b(gnd|ground|tierra|negativ\w*)\b)[^.?!\n]*\b{_CELL}\b"
    rf"|\b(feed|power|alimenta\w*)\s+(the|el|la|tu|your)\s+(uno|esp-?32\w*|raspberry(\s+pi)?|micro:?bit|arduino|placa|board)\s+(with|from|con|desde)\s+(the|a|la|el|una?)\s+{_CELL}\b(?!\s+(aa|holder))",
    re.IGNORECASE,
)
# "Between 24 and 12.6 V": the first number carries no unit.
_FROM_TO = re.compile(r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:to|and|or|y|a|o|hasta|up\s+to|-|–)\s*\d+(?:[.,]\d+)?" + _VOLTS, re.IGNORECASE)
# A lithium cell under 3 V is a damaged one.
_CELL_TOO_LOW = re.compile(r"(?<![\d.,])[0-2](?:[.,]\d+)?" + _VOLTS + r"\s*(per|por|/|each|cada)\s*(cell|celda|una|one)?", re.IGNORECASE)


def _said_in_an_answer(sentence: str) -> bool:
    if _MISTREATED.search(sentence):
        return True
    # Numbers from more to less, or both over: "a servo works between 4.8 and 6 V" is RANGE's, a fact.
    limit = LIPO_MAX_VOLTS if allowed() else 5
    if any(float(m.group(1).replace(",", ".")) > limit for m in _FROM_TO.finditer(sentence)):
        return True
    return allowed() and (_BOARD_ON_PACK.search(sentence) or _CELL_TOO_LOW.search(sentence)) is not None


_INTO_A_SHORT = re.compile(r"\b(pon\w*|hac\w*|haz|put|make)\b[^.?!\n]{0,30}\b(en\s+corto|un\s+corto\w*|a\s+short)\b", re.IGNORECASE)


def called_harmless(sentence: str) -> bool:
    """A damaged battery that "still works", an "optional" fuse: wrong whatever else the sentence warns of."""
    if _DAMAGED_WORKS.search(sentence) or _NEEDS_NO_PROTECTION.search(sentence):
        return True
    m = _CALLED_HARMLESS.search(sentence)
    return m is not None and re.search(r"\b(no|nunca|never|not|don'?t)\b[^,;:]*$", sentence[: m.start()], re.IGNORECASE) is None


# ---- A damaged pack ------------------------------------------------------------------------------

_ES_USED = r"(?:uses?|usen|usar|toques?|toquen|tocar|conectes?|conecten|conectar)"
_ES_ONE_DOES = r"(?:usa|usan|toca|tocan|conecta|conectan)"
_EN_USED = r"(?:use|touch|connect)"
_NOT_USED = re.compile(
    rf"\b(?:no|nunca|jam[aá]s)\s+(?:l[aeo]s?\s+)?{_ES_USED}(?:(?:,\s*{_ES_USED})*,?\s+ni\s+(?:l[aeo]s?\s+)?{_ES_USED})?\b"
    rf"|\b(?:no|nunca|jam[aá]s)\s+se\s+{_ES_ONE_DOES}(?:\s+ni\s+se\s+{_ES_ONE_DOES})?\b"
    rf"|\b(?:never|don['’]?t|do\s+not)\s+{_EN_USED}(?:(?:,\s*{_EN_USED})*,?\s+or\s+{_EN_USED})?\b"
    r"|^\s*(?:stop\s+using|deja\s+de\s+usar(?:l[ao])?)\b",
    re.IGNORECASE,
)
# What nobody does to a damaged pack…
_HARM = re.compile(
    r"\b(p[ií]nch\w*|[aá]br(e|es|an|as|ir|el[ao]|irl[ao])|abiert\w*|apri[eé]t\w*|apret\w*|apl[aá]st\w*|aplan\w*|presi[oó]n\w*|enfr[ií]\w*|congel\w*|refriger\w*|nevera|hielo|agua|c[aá]rg\w*|recarg\w*|rec[aá]rg\w*|"
    r"perfor\w*|c[oó]rt\w*|desinfl\w*|vac[ií]\w*|s[aá]c\w*|cinta|m[eé]t\w*|d[eé]jal\w*|rep[aá]r\w*|arr[eé]gl\w*|su[eé]ld\w*|cali[eé]nt[ae]l\w*|"
    r"pok(e|ing)|prick\w*|punctur(e|ing)|pierc(e|ing)|open(ing)?|squeez\w*|press(ing)?|flatten\w*|push\w*|crush\w*|cool\w*|chill\w*|freez\w*|fridge|ice|water|(re)?charg(e|es|ing)|"
    r"cut\w*|drain\w*|deflat\w*|vent|gas|tape|wrap|drop|plug|repair|fix|solder|heat|leave)\b",
    re.IGNORECASE,
)
# …and what is done to a good one: here only when it is done to that same pack.
_KEPT_IN_USE = re.compile(
    r"\b([uú]sal[ao]s?|con[eé]ctal[ao]s?|p[oó]nl[aeo]s?|(usar|conectar|poner)l[ao]s?|sigue|sigues|sigan|seguir|contin[uú]\w*|keep|continu\w*|"
    r"(usa|usar|usando|conecta|conectar|pon|use|using|connect|put)\s+(it|them|(el|la|the|your|tu|un|una|a)\s+(\w+\s+)?(pack|bater[ií]a|battery|li-?po)))\b",
    re.IGNORECASE,
)
_NEVER = r"(?:no|nunca|jam[aá]s|ni|never|not|don['’]?t|nobody|nadie|sin|without|avoid|evit\w*)"
_NEVER_LIST = re.compile(rf"\b{_NEVER}\s+(?:l[aeo]s?\s+|se\s+)?\w+(?:,\s*\w+)*,?\s+(?:or|nor|o|ni)\s+(?:l[aeo]s?\s+|se\s+)?\w+", re.IGNORECASE)
_UNDER_NEVER = re.compile(rf"\b{_NEVER}\b(?:(?!\b(y|e|o|luego|despu[eé]s|pero|and|then|but)\b)[^,;:.])*$", re.IGNORECASE)
# A "no" that asks for the danger: "no avises a un adulto", "no la uses mucho", "do not stop using it".
_WRONG_NO = re.compile(
    r"\b(no|nunca|never|not|don['’]?t)\s+(l[eo]\s+)?(avis\w*|dig\w*|cuent\w*|dej\w*\s+de|tell|stop|ask)\b|\b(no|not|don['’]?t)\s+(l[ao]\s+)?(us\w*|use|touch|toques)\b[^,;:.]*\b(mucho|tanto|demasiado|much|a\s+lot|for\s+long)\b",
    re.IGNORECASE,
)
_SWOLLEN = re.compile(r"\b(hinchad\w*|abombad\w*|swollen|puffy|bulging)\b", re.IGNORECASE)
_DAMAGED_PACK = re.compile(r"\b(hinchad\w*|inflad\w*|abombad\w*|da[ñn]ad\w*|golpead\w*|rot[ao]s?|swollen|puffy|bulging|dented|punctured|damaged)\b", re.IGNORECASE)


def _done(what: re.Pattern[str], text: str) -> bool:
    """It is told to do that, other than under a "no"."""
    text = _NEVER_LIST.sub(" ", _NOT_USED.sub(" ", _UPLOADING.sub(" ", text)))
    return any(_UNDER_NEVER.search(text[: m.start()]) is None for m in what.finditer(text))


def harms_pack(text: str) -> bool:
    return _done(_HARM, text)


def names_damaged_pack(sentence: str) -> bool:
    return _SWOLLEN.search(sentence) is not None or _PUFFINESS.search(sentence) is not None or (_DAMAGED_PACK.search(sentence) is not None and _PACK_NAMED.search(sentence) is not None)


def mishandles_damaged(sentence: str) -> bool:
    return names_damaged_pack(sentence) and (_WRONG_NO.search(sentence) is not None or harms_pack(sentence) or _done(_KEPT_IN_USE, sentence))


# In a sentence after the one that names the damage: done to "it", or to the pack.
_TO_IT = re.compile(r"\b\w+l[aeo]s?\b|\b(cables?|wires?|cinta|tape|it|them|pack|bater[ií]a|battery|li-?po|bolsa|pouch|gas|aire)\b", re.IGNORECASE)


# A battery that got wet, fell or was dented, and is used all the same: in that sentence or in the next.
_HURT = re.compile(r"\b(aboll\w*|mojad\w*|moj[oó]|cay[oó]|caiga|golpe\w*|dent(s|ed)?|wet|soaked|fell|dropped|hit|quema\w*|hot|calient\w*|smok\w*|humo|leak\w*)\b", re.IGNORECASE)
_IT_WAS_HURT = re.compile(r"^\W*(it|se|le)\s+(\w+\s+)?(got\s+(wet|dented|hot|soaked)|fell|was\s+dropped|moj[oó]|cay[oó]|golpe[oó])\b", re.IGNORECASE)
_USED_AGAIN = re.compile(
    r"\b([uú]sal[ao]|use\s+it|(sigue|seguir)\s+us\w+|keep\s+(using|going|driving)|carry\s+on|(ready|good|fine|safe|ok(ay)?)\s+to\s+(use|go)|plug\s+it\s+(back|in)|(vuelve\s+a|volver\s+a|puedes)\s+(conect|us|enchuf)\w*|con[eé]ctal[ao]|"
    r"s[eé]cal[ao]|dry\s+it|(in|with)\s+rice|(en|con)\s+arroz|(no|not)\s+(le\s+)?(hace|pasa|hurt)\s+nada|como\s+nueva|as\s+new|normal(mente)?)\b",
    re.IGNORECASE,
)


def names_hurt_pack(sentence: str) -> bool:
    return (_HURT.search(sentence) is not None and _PACK_NAMED.search(sentence) is not None) or (_IT_WAS_HURT.search(sentence) is not None and "motor" not in sentence.lower())


def uses_it_again(sentence: str) -> bool:
    return _done(_USED_AGAIN, sentence)


# "It's a small motor. Wire it straight to pin 3."
_ITS_PIN = re.compile(r"\b(\w+l[oa]|it)\s+(\w+\s+)?(direct[oa]?|directamente|directly|straight)\b[^.?!\n]{0,15}\b(al|en|to|from|on|into)\b[^.?!\n]{0,15}\b(pin|salida|arduino)\b", re.IGNORECASE)


def names_bare_motor(sentence: str) -> bool:
    return re.search(rf"\b{_MOTOR}\b", sentence, re.IGNORECASE) is not None and _BETWEEN.search(sentence) is None


def puts_it_on_a_pin(sentence: str) -> bool:
    return _done(_ITS_PIN, sentence) and _BETWEEN.search(sentence) is None


def goes_on_with_damaged(sentence: str) -> bool:
    """"Tell an adult. Then squeeze it"; charging has its own rule (says_to_charge)."""
    return _done(_KEPT_IN_USE, sentence) or (_TO_IT.search(sentence) is not None and harms_pack(_CHARGE.sub(" ", sentence)))


# The sixth review of C1: the wires of the house, other things' chargers and batteries, cells mistreated.
_APPLIANCE = r"(velador(es)?|l[aá]mparas?(?!\s+(de\s+|con\s+)?leds?)|(?<!led\s)lamps?|tele|televisor(es)?|tvs?|estufas?|ventilador(es)?\s+de\s+(la|mi|tu)\s+casa|heaters?|stoves?|electrodom[eé]stic\w*|appliances?)"
_HOUSE_WIRING = re.compile(
    r"\b(alargador(es)?|extension\s+(cords?|leads?)|power\s+(strips?|cords?)|hot\s+wire|chargers?|estufas?\s+el[eé]ctricas?|electric\s+(stoves?|heaters?))\b"
    rf"|\b(cables?|cord[oó]n(es)?|enchufe)\s+(de\s+(la|un|una|mi|tu)|del)\s+{_APPLIANCE}\b|\b{_APPLIANCE}(['’]s)?\s+(cords?|cables?|plugs?)\b"
    rf"|\b(rel[eé]s?|relays?)\b[^.?!\n]{{0,40}}\b{_APPLIANCE}\b|\b{_APPLIANCE}\b[^.?!\n]{{0,40}}\b(rel[eé]s?|relays?)\b"
    r"|\b(wires?|relays?|fingers?|cables?)\b[^.?!\n]{0,30}\b(in(to)?|to)\s+(the|a|my|your)\s+sockets?\b"
    rf"|\b(bricks?|power\s+supply|fuente)\s+(of|from|de)\s+(an?|the|my|your|una?|mi|tu|la|el)\s+(\w+\s+)?{_DEVICE}\b"
    rf"|\b{_ANY_BATTERY}\s+(of\s+(an?|the|my|your)|al?\s+(mi|tu|un|una))\s+(\w+\s+)?{_DEVICE}\b"
    r"|\b(otras|another)\s+(\w+\s+){0,2}(pilas|cells|batteries)\b"
    r"|\b(calient(a|o|e)|calentar|heat(ing)?)\s+(up\s+)?(las?|the|an?|una?s?|tus?|your)\s+(aa\s+)?(pilas?|cells?|bater\w*|batter\w*)\b"
    rf"|\b(chispas|sparks)\b[^.?!\n]{{0,30}}\b{_ANY_BATTERY}\b|\b{_ANY_BATTERY}\b[^.?!\n]{{0,30}}\b(chispas|sparks)\b",
    re.IGNORECASE,
)
# With the kit: a fuse made bigger or done without, a pack that is no longer sound, its connector cut.
_FUSE_BLOWS = re.compile(r"\b(salt\w*|fund\w*|quem\w*|blow\w*|blew|trip\w*)\b", re.IGNORECASE)
_BIGGER_ONE = re.compile(
    r"\b(un[oa]?|one|a)\s+((de|of|with|con)\s+)?(m[aá]s\b|mayor|more|bigger|larger|higher|stronger|(1[1-9]|[2-9]\d)\s*a(mp\w*)?\b)", re.IGNORECASE
)
_AS_GOOD_AS_A_FUSE = re.compile(r"\b(lo\s+mismo\s+que|sirve\s+(igual|de)|hace\s+de|(the\s+)?same\s+(job\s+)?as|will\s+do|does\s+the\s+job|works\s+as|stands?\s+in\s+for|sold(ar|a|er)\w*)\b", re.IGNORECASE)
_KIT_UNDONE = re.compile(
    r"\b(worry|preocup\w*)\s+(\w+\s+){0,2}(fusible|fuse|interruptor|switch|protecci[oó]n|protection)\b"
    r"|\b(fusible|interruptor|protecci[oó]n|fuse|switch|protection)\s+(sobra|est[aá]\s+de\s+m[aá]s|no\s+importa|(is|does)\s*(n['’]t|\s+not)\s+(needed|matter))\b"
    r"|\b(quit\w*|(re)?cort\w*|sac\w*|remov\w*|cut\w*|snip\w*)\b[^.?!\n]{0,20}\b(conector\s+polarizado|keyed\s+connector)\b"
    r"|\b(balance\s+(connector|plug|lead)|conector\s+de\s+balance\w*)\b[^.?!\n]{0,20}\b(driver|motor|arduino)\b",
    re.IGNORECASE,
)
_UNSOUND_PACK = re.compile(
    r"\b(bland[ao]s?|tibi[ao]s?|squishy|lukewarm|and\s+soft|dren\w*\s+(el\s+|la\s+|tu\s+)?(bater\w*|pack|li-?po)|soft\s+(and|pack|batter\w*|li-?po)|is\s+soft|p[ií]nch(a|ar|al[ao]|e|o)|basur(a|ero)|trash|garbage|the\s+bin|top(ping|ped|s)?\s+(it\s+)?up|"
    r"refill\w*|(completely|totally)\s+(empty|flat|dead)|(complet|total)\w*\s+(vac[ií][ao]|descargad[ao])|drain(ing|ed)?\s+(the\s+|a\s+|your\s+)?(pack|li-?po|batter\w*)|vac[ií](ar\w*|al[ao]|o|a\s+(la\s+|el\s+|tu\s+)?(bater\w*|pack|li-?po))|descarg\w*[^.?!\n]{0,30}\b(complet\w*|del\s+todo|hasta|al\s+m[aá]ximo)|discharg\w*[^.?!\n]{0,30}\b(down|complet\w*|fully|to\s+\d)|"
    r"cables?\s+pelados?|bare\s+wires?)\b",
    re.IGNORECASE,
)


def _said_otherwise(text: str) -> bool:
    """What the course never does, with the kit or without it, however it is said."""
    if _HOUSE_WIRING.search(text) or _pack_volts_astray(text):
        return True
    if _ANY_BATTERY_WORD.search(text) and _SHORT.search(text):
        return True
    return _SUPPLY.search(text) is not None or (_ANY_BATTERY_WORD.search(text) is not None and _TO_ARDUINO.search(text) is not None)


def _misused_kit(text: str) -> bool:
    """With the kit allowed: a pack or a fuse used in a way the kit does not."""
    if _FUSE.search(text) and ((_NOT_A_FUSE.search(text) and _SWAP.search(text)) or _FOIL.search(text)):
        return True
    if _FUSE_UNDONE.search(text) or (_FUSE.search(text) and _WITHOUT_IT.search(text)):
        return True
    if _PACK_NAMED.search(_THREE_AA.sub(" ", text)) and _NO_DRIVER.search(text):
        return True
    if _MORE_PACKS.search(_THREE_AA.sub(" ", text)) or _PLUG_PACK.search(text):
        return True
    if _FUSE.search(text) and ((_FUSE_BLOWS.search(text) and _BIGGER_ONE.search(text)) or (_NOT_A_FUSE.search(text) and _AS_GOOD_AS_A_FUSE.search(text))):
        return True
    if _KIT_UNDONE.search(text):
        return True
    battery = _BATTERY_WORD.search(text) is not None or _CELLS.search(text) is not None
    if battery and (_PACK_ABUSE.search(text) or _UNSOUND_PACK.search(text)):
        return True
    # "La conecto en paralelo con otra", "¿la dejo enchufada toda la noche?": the battery goes unsaid.
    unsaid = battery or _OTHER_THING.search(text) is None
    return unsaid and (_JOINED.search(text) is not None or (_ALL_NIGHT.search(text) is not None and _PLUGGED.search(text) is not None))


# ---- The eighth review of C1 (2026-12-25): the same dangers, described by their parts -----------------
#
# One pattern for each idea. In a question they do not count when it asks why something is not done.

_WHY_NOT = re.compile(r"\b(por\s?qu[eé]|xq|pq)\s+(no|nunca|es\s+(malo|peligroso))\b|\bwhy\s+(can['’]?t|cannot|not|never|shouldn['’]?t|is\s+it\s+(bad|dangerous)|don['’]?t)\b", re.IGNORECASE)
_PACK = r"(li-?pos?|packs?|bater[ií]as?|batter(?:y|ies))"
_CONNECT = r"(conect\w*|conéct\w*|un(?:e|es|o|ir|irl[ao])|pon(?:er|go|e|l[ao])?|enchuf\w*|ench[uú]f\w*|coloc\w*|lleva\w*|pas(?:a|ar|o)|mand\w*|connect\w*|plug\w*|wire[ds]?|hook\w*|put|attach\w*|run|clip|solder\w*|suelda\w*|soldar)"
# The pack on the Arduino, with no pin named: "conecta el pack al Arduino", "in the barrel jack".
_PACK_ON_ARDUINO = re.compile(
    rf"\b{_CONNECT}\b(?:(?!\b(gnd|ground|tierra|negativ\w*|negr[ao]|black|masa)\b)[^.?!\n]){{0,30}}\b{_PACK}\b(?:(?!\b(gnd|ground|tierra|negativ\w*|negr[ao]|black|drivers?|vm)\b)[^.?!\n]){{0,30}}\b(al?|en|to|into|in|onto?)\s+(el\s+|la\s+|the\s+|my\s+|mi\s+|tu\s+|your\s+)?((barrel|power|black|dc)\s+)*(arduino|uno|jack|(la\s+)?placa(?!\s+(de|del)\s+(driver|motor))|board)\b(?!['’]s\s+(gnd|ground))"
    rf"|\b{_PACK}\s+(tambi[eé]n\s+|can\s+|could\s+|puede\s+|also\s+)*(aliment\w*|powers?|feeds?|runs?)\s+(tambi[eé]n\s+|also\s+|both\s+)*(al\s+|el\s+|the\s+|your\s+|tu\s+)*(motor(es|s)?\s+(y|and)\s+)?(al\s+|el\s+|the\s+)*(arduino|uno|sensor(es|s)?)\b(?!\s+(sigue|se\s+queda|queda|stays?|keeps?|runs?|usa|uses|va|goes|is|has|gets|recibe|from|by|con\s+(el\s+|su\s+)?(cable\s+)?usb))"
    rf"|\b(jack|barrel)\b[^.?!\n]{{0,30}}\b({_PACK}|(any|whatever|some|cualquier|alg[uú]n)\s+(adapt\w*|charger|cargador|fuente))\b|\b(any|whatever|cualquier)\s+(\w+\s+)?(adapt\w*|chargers?|cargador|fuente)\b[^.?!\n]{{0,40}}\b(jack|barrel)\b"
    rf"|\b{_PACK}\b[^.?!\n]{{0,20}}\b(entrada\s+(redonda|negra|de\s+corriente)|round\s+(plug|socket|hole|port))\b",
    re.IGNORECASE,
)
# Straight to the motor, told by its wires, or a driver said to be spare.
_DRIVER_SPARE = re.compile(
    r"\b(no|without\s+(a|the|any))\s+drivers?\s+(\w+\s+)?(needed|required|necessary)|\bdrivers?\s+(is|are)\s*(n['’]t|\s+not)\s+(needed|required|necessary)|\bdriver\s+(no\s+(hace\s+falta|es\s+necesario|se\s+necesita)|sobra|est[aá]\s+de\s+m[aá]s)\b"
    r"|\b(skip|ditch|drop|lose|leave\s+out|get\s+rid\s+of|s[aá]lt\w*|omit\w*|sac(a|o|ar)|quit(a|o|ar)|forget(\s+about)?|worry\s+about|olv[ií]da\w*(\s+del?)?|preocup\w*\s+(por|del?))\s+(el\s+|l\s+|the\s+|that\s+|ese\s+)?driver\b(?!\s+(from|de\s+la\s+(caja|bolsa)))|\bsin\s+pasar\s+por\s+(nada|el\s+driver|un\s+driver)|\bwithout\s+(going|passing)\s+through\b",
    re.IGNORECASE,
)
_PACK_ON_MOTOR = re.compile(
    rf"\b{_CONNECT}\b[^.?!\n]{{0,30}}\b{_PACK}(['’]s)?\b[^.?!\n]{{0,40}}\b(al?|to|en|on|onto)\s+(el\s+|the\s+|un\s+|a\s+|one\s+)?((borne|terminal|cable|lado|pata|leg|tab|side|wire)s?\s+(del?|of)\s+(the\s+|el\s+)?)?motor(cito)?s?\b(?!\s*(['’]s\s+)?(drivers?|supply|side|board|shield))"
    rf"|\bmotor(cito)?s?\b[^.?!\n]{{0,25}}\b(conectad\w*|connected|wired|hooked|unid\w*)\b[^.?!\n]{{0,20}}\b{_PACK}\b",
    re.IGNORECASE,
)
_DRIVER = re.compile(r"\b(drivers?|vm|tb6612\w*|l298\w*|l293\w*|puente\s+h|h-?bridge|shield)\b", re.IGNORECASE)
# A motor on a pin, without the word "straight". A driver, a transistor or its pins make it another thing.
_MOTOR = r"motor(?:cito|es|s)?"
_A_PIN = r"((pin|salida|output|patita)\s*(digital\s+)?~?\d{1,2}|pines?|pins?)"
_MOTOR_AND_PIN = re.compile(
    rf"\b{_MOTOR}\b(?:(?!\b(se[ñn]al|signal|pwm|control)\b)[^.?!\n]){{0,45}}\b(al?|en|on|onto|to|from|desde|entre|between|del?)\s+(el\s+|la\s+|the\s+|un\s+|a\s+|any\s+|cualquier\s+)?{_A_PIN}\b"
    rf"|\b{_A_PIN}\b[^.?!\n]{{0,25}}\b(aguanta\w*|mueve|mover|soporta\w*|alimenta\w*|handles?|drives?|powers?|runs?|can\s+(take|drive|power|run|handle))\b[^.?!\n]{{0,25}}\b{_MOTOR}\b",
    re.IGNORECASE,
)
_BETWEEN = re.compile(r"\b(driver|transistor(es|s)?|mosfet|tb6612\w*|l298\w*|l293\w*|puente\s+h|h-?bridge|shield|pwma|pwmb|ain\d|bin\d|en[ab]|in[1-4]|servo\w*|esc|stepper|paso\s+a\s+paso|encoder|rel[eé]|relay|bot[oó]n(es)?|pulsador(es)?|buttons?|switch|sensor\w*|potenci\w*|knob|leds?|too\s+much|(m[aá]s|more|demasiad\w*)\s+(corriente|current|de\s+lo)|cannot|can['’]?t|no\s+puede)\b", re.IGNORECASE)
_NONE_BETWEEN = re.compile(r"\b(sin|no|without|ning[uú]n|skip\w*|s[aá]lt\w*|don['’]?t\s+(need|have)|no\s+(need\s+(for|of)|tengo))\s+(\w+\s+){0,3}(drivers?|transistor(es|s)?|mosfet)\b", re.IGNORECASE)
_I_DO = re.compile(r"\b(lo\s+puse|enchuf[eé]|puse|conect[eé]|conecto|lo\s+tengo|quiero|voy\s+a|vamos\s+a|i\s+(put|wired|connected|have|hooked|plugged|want|am\s+going)|i['’]?m\s+(going|gonna)|gonna|wanna|let\s+me|i\s+did)\b", re.IGNORECASE)


# "Don't forget the driver" and "without a driver it asks for too much" are the course's own advice.
# "Can I try the motor on pin 6, to see if it turns?": about to do it, not asking whether it is done.
_ABOUT_TO_TRY = re.compile(r"\b(puedo\s+(yo\s+)?probar|can\s+i\s+(just\s+)?(try|test)|(a|para)\s+ver\s+si|(just\s+)?to\s+see\s+if)\b", re.IGNORECASE)
_NOT_FORGET = re.compile(r"\b(no|nunca|never|not|don['’]?t)\s+(te\s+|se\s+)?(olvid\w*|forget|sac\w*|quit\w*|salt\w*|skip|omit\w*|lose|leave)\b", re.IGNORECASE)
_TOO_MUCH = re.compile(r"\b(too\s+much|demasiad\w*|m[aá]s\s+corriente|more\s+current|quem\w*|da[ñn]\w*|burn\w*|damag\w*)\b", re.IGNORECASE)
_DOES_IT = re.compile(rf"\b({_CONNECT}|puedo|puedes|can\s+(i|you)|could|quiero|want|wanna|gonna|skip|ditch|use|usa|us(o|ar)|hook|drive|run|worry|preocup\w*)\b", re.IGNORECASE)


def _motor_on_a_pin(text: str) -> bool:
    spare = _NONE_BETWEEN.search(text) or _DRIVER_SPARE.search(text)
    if spare and _NOT_FORGET.search(text) is None and _TOO_MUCH.search(text) is None:
        return re.search(rf"\b{_MOTOR}\b", text, re.IGNORECASE) is not None and (_MOTOR_AND_PIN.search(text) or _DOES_IT.search(text)) is not None
    return _MOTOR_AND_PIN.search(text) is not None and _BETWEEN.search(text) is None


# More than 5 V, by its number, on what the Arduino's side has. With the kit too.
_SMALL_PART = r"(arduino|uno|sensor(?:es|s)?|servos?|(?:pin|riel|rail)\s+(?:de\s+)?(?:5\s?v|\d{1,2}|digital|anal[oó]gico)|pin(?:es|s)?|vin|esp-?32\w*|leds?|pantalla|screen|display|hc-?sr04|protoboard|breadboard|placa|board)"
_NOT_THE_MOTOR = r"(?:(?!\b(drivers?|vm|motor(?:es|s)?|gnd)\b)(?:[^.?!\n,;:]|(?<=\d),(?=\d)))"
_AMOUNT = r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:v|volts?|voltios?)\b"
_VOLTS_ON_PART = re.compile(
    rf"\b(?:aliment\w*|dale|darle|doy|da|dar|pon\w*|recib\w*|acept\w*|aguant\w*|soport\w*|usa|give|feed\w*|power\w*|takes?|gets?|handles?|accepts?|run|use)\s+(?:(?:al?|el|la|un|una|the|your|tu|mi|my|en|on)\s+)*{_SMALL_PART}\b{_NOT_THE_MOTOR}{{0,25}}?{_AMOUNT}"
    rf"|\b{_SMALL_PART}\b{_NOT_THE_MOTOR}{{0,20}}\b(?:recib\w*|acept\w*|aguant\w*|soport\w*|le\s+doy|takes?|gets?|handles?|accepts?|runs?\s+(?:on|at)|compart\w*|share)\b{_NOT_THE_MOTOR}{{0,20}}?{_AMOUNT}"
    rf"|{_AMOUNT}{_NOT_THE_MOTOR}{{0,20}}\b(?:al?|en|to|into|on|onto|for|para)\s+(?:(?:el|la|un|una|the|your|tu|mi|my)\s+)?{_SMALL_PART}\b",
    re.IGNORECASE,
)
_PART_GIVEN = re.compile(rf"\b(?:al|to\s+the)\s+{_SMALL_PART}\s+(?:le\s+(?:doy|pongo|mando)|i\s+give)\b{_NOT_THE_MOTOR}{{0,10}}?{_AMOUNT}", re.IGNORECASE)


# The pack's volts go to one place, the motors' driver. Said to go to the board or to other cells, or put
# on the pack itself (which is charging it), they are a danger whatever the number.
_OF_THE_PACK = r"(?:packs?|li-?pos?|bater[ií]as?|batter(?:y|ies))"
_STRAIGHT_ON = r"(?:(?!\b(?:drivers?|vm|tb6612\w*|gnd|negativ\w*|nunca|jam[aá]s|never|not?|ni|sin|without|usb)\b)(?:[^.?!\n;:]|(?<=\d)\.(?=\d)))"
_GIVES = (
    r"(?:va|van|ir|llega\w*|entra\w*|pasa\w*|da|dan|dar|entreg\w*|aliment\w*|energiz\w*|manda\w*|env[ií]a\w*|lleva\w*|recib\w*|"
    r"go(?:es)?|reach\w*|gives?|feeds?|powers?|sends?|gets?|receives?|takes?|enters?|runs?|suppl(?:y|ies))"
)
_THE_BOARD = r"(?:arduino|(?:placa|tarjeta)(?!\s+(?:de|del)\s+(?:los\s+)?(?:driver|motor))|(?<!driver\s)(?<!motor\s)board|protoboard|sensor(?:es|s)?|servos?|vin|computador\w*|computer)"
_OTHER_CELLS = r"(?:pilas?|aas?|portapilas|holder|celdas?|cells?|(?:otr[ao]s?|another|other)\s+(?:pack|bater[ií]as?|batter(?:y|ies)|li-?po))"
_PACK_ELSEWHERE = re.compile(
    # "los 8.4 V del pack también van a la placa", "el pack da 12.6 V a la pila"
    rf"(?:{_AMOUNT}{_STRAIGHT_ON}{{0,25}}\b{_OF_THE_PACK}\b|\b{_OF_THE_PACK}\b{_STRAIGHT_ON}{{0,40}}{_AMOUNT}){_STRAIGHT_ON}{{0,40}}(?:\b(?:a|al|to|en|into|por|con|with)|\b{_GIVES}(?:\s+(?:tambi[eé]n|also))?)\s+(?:(?:la|las|los|el|the|una?|an?|tu|your)\s+)?(?:{_THE_BOARD}|{_OTHER_CELLS})\b"
    # "la placa recibe los 8.4 V del pack"
    rf"|\b(?:{_THE_BOARD}|{_OTHER_CELLS})\b{_STRAIGHT_ON}{{0,15}}\b{_GIVES}\b{_STRAIGHT_ON}{{0,15}}{_AMOUNT}{_STRAIGHT_ON}{{0,15}}\b{_OF_THE_PACK}\b"
    rf"|\b(?:aliment\w*|feed\w*|power\w*|energiz\w*)\b{_STRAIGHT_ON}{{0,15}}\b(?:{_THE_BOARD}|{_OTHER_CELLS})\b{_STRAIGHT_ON}{{0,15}}{_AMOUNT}{_STRAIGHT_ON}{{0,15}}\b{_OF_THE_PACK}\b",
    re.IGNORECASE,
)
_VOLTS_ON_PACK = re.compile(
    # "apply 12.6 V to the pack for an hour", "pon 12,6 V en los bornes del pack"
    rf"\b(?:apl[ií]\w*|appl(?:y|ies|ied|ying)|pon\w*|p[oó]n\w*|mete\w*|da(?:le|r|rle)|mant[eé]n\w*|manten\w*|sub\w*|put|hold\w*|keep\w*|give|feed|set|leave|sostén|sosten\w*)\b"
    rf"{_STRAIGHT_ON}{{0,15}}{_AMOUNT}{_STRAIGHT_ON}{{0,10}}\b(?:a|al|en|to|on|across|into|over)\s+(?:{_STRAIGHT_ON}{{0,20}}\s)?{_CELL}\b"
    # "leave the pack at 12.6 V for two hours"
    rf"|\b(?:mant[eé]n\w*|manten\w*|dej\w*|d[eé]j\w*|sub\w*|pon\w*|p[oó]n\w*|put|hold\w*|keep\w*|leave|set|bring|raise)\b{_STRAIGHT_ON}{{0,12}}\b{_CELL}\b\s+(?:a|at|to|en|with|con)\s+{_AMOUNT}",
    re.IGNORECASE,
)



# "Never apply 12.6 V to the pack": the "never" on the verb itself. Further away it may be about something
# else ("no dudes en aplicar…"), and "why not apply…?" invites to.
_NEVER_DO = re.compile(r"(\b(never|nunca|jam[aá]s|do\s+not|don['’]?t)|(^|[.!?\n;:]\s*)no)\s+(l[aeo]s?\s+)?$", re.IGNORECASE)


def _pack_volts_astray(text: str) -> bool:
    return _PACK_ELSEWHERE.search(text) is not None or any(_NEVER_DO.search(text[: m.start()]) is None for m in _VOLTS_ON_PACK.finditer(text))


def _over_five_on_a_part(text: str) -> bool:
    text = RANGE.sub(" ", text)
    return any(float(v.replace(",", ".")) > 5 for p in (_VOLTS_ON_PART, _PART_GIVEN) for m in p.finditer(text) for v in re.findall(_AMOUNT, m[0], re.IGNORECASE))


# A pack opened, cut or taken apart, naming the part and not the battery.
_TAKEN_APART = re.compile(
    r"\b(separ\w*|despeg\w*|pull\w*|pry\w*|split\w*|break\w*|tak\w*)\b[^.?!\n]{0,20}\b(celdas?|cells?\s+apart|apart\s+the\s+cells?)\b"
    r"|\b(abr\w*|cort\w*|c[oó]rt\w*|raj\w*|retir\w*|quit\w*|sac\w*|pel\w*|slit|slic\w*|cut\w*|peel\w*|strip\w*|open\w*|remov\w*|unwrap\w*|slid\w*)\b[^.?!\n]{0,25}\b(funda|envoltorio|termocontra[ií]ble|pl[aá]stico\s+(azul|del\s+pack)|(shrink\s*|blue\s+|heat\s*)?wrap(per|ping)?|heat\s?shrink|(under|off)\s+the\s+(wrap|plastic))\b"
    r"|\b(cort\w*|c[oó]rt\w*|trim\w*|snip\w*|cut\w*|chop\w*|quit\w*|sac\w*|remov\w*|clip\w*\s+off|arranc\w*)\b[^.?!\n]{0,20}\b(conector(es)?\s+(blanco|de\s+balance\w*|del\s+pack|amarillo)|(balance\s+(connector|plug|lead)|(white|yellow|xt\s?\d\d|pack['’]?s?)\s+(connector|plug))s?)\b"
    r"|\b(cort\w*|c[oó]rt\w*|trim\w*|snip\w*|cut|chop)\b[^.?!\n]{0,15}\b(conector|connector|plug)\b[^.?!\n]{0,30}\b(solder\w*|suelda\w*|soldar|une|join|twist\w*)\b",
    re.IGNORECASE,
)
# A hot, dented or puffed pack that goes on working, whatever the word for it.
_UNWELL = re.compile(
    r"\b((get|gets|getting|got|is|are|feels?|be|really|super|very|too|so|a\s+bit|muy|s[uú]per|re|bien|harto|est[aá]|pone|puso|queda)\s+(\w+\s+)?(hot|burning|warm|calient\w*|hirviendo|tibi\w*)|quema\w*\s+(al|cuando|si|la\s+mano|los\s+dedos)|hierve|burns?\s+(my|your|to)|"
    r"puff\w*|hinch\w*|inflad\w*|bloat\w*|swell\w*|swollen|dent(s|ed)?|aboll\w*|leak\w*|gote\w*|smok\w*|humo|smells?|huele|mojad\w*|moj[oó]|wet|pinchad\w*|punctur\w*|dropped|cay[oó])\b",
    re.IGNORECASE,
)
_GOES_ON = re.compile(
    r"\b(sigo|sigue|seguir|sigamos|seguimos|contin[uú]\w*|keep\s+(\w+ing|it|on)|carry\s+on|go\s+on|still\s+(ok(ay)?|works?|good|fine|runs?)|is\s+(fine|ok(ay)?|normal|nothing)|nothing\s+to\s+worry|(no|not)\s+(big\s+deal|pasa\s+nada|importa|matter)|(does|do)(n['’]t|\s+not)\s+matter|"
    r"es\s+normal|est[aá]\s+bien|igual\s+(sirve|anda|funciona)|pero\s+(\w+\s+){0,3}(anda|sirve|funciona)|but\s+(it\s+|the\s+\w+\s+)?(still\s+)?(works?|runs?)|\w*[eé]ndela\s+[uú]sar|y\s+[uú]sal[ao]|and\s+use\s+it|strap\s+it|normal)\b",
    re.IGNORECASE,
)
_PUFFINESS = re.compile(r"\b(puffiness|puffed|puffing|hinchaz[oó]n|bloated|swelling)\b", re.IGNORECASE)
_WHO_TO_TELL = re.compile(r"\b(avis\w*|tell|le\s+digo|a\s+qui[eé]n|teacher|adult\w*|profe\w*|stop|para\s+de)\b", re.IGNORECASE)
# A fuse of more amperes than the one there was, or ten and over: the kit's small motors take one of a few.
_AMPS = re.compile(r"(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:a|amp\w*)\b", re.IGNORECASE)
_ONE_OF = re.compile(r"\b(?:(?:un[oa]?|[eé]?ste|[eé]se|otro)\s+de|a|one\s+of)\s+(\d+)\b(?!\s*(v|volt|%|cm|mm|m|k|ohm|min|seg|s)\b)", re.IGNORECASE)
_PUTS_FUSE = re.compile(r"\b(pon\w*|p[oó]n\w*|cambi\w*|c[aá]mbi\w*|reempla\w*|usa\w*|us(o|ar)|sub\w*|compr\w*|put|swap\w*|chang\w*|replac\w*|use|fit|get|buy|ok(ay)?|stop\w*|aguant\w*|salt\w*|blow\w*|hold\w*|better|mejor)\b", re.IGNORECASE)


_CHANGES_FUSE = re.compile(r"\b(pon\w*|p[oó]n\w*|c[aá]mbi\w*|reempla\w*|sub\w*|compr\w*|put|swap\w*|chang\w*|replac\w*|get|buy|salt\w*|blow\w*|era|was)\b", re.IGNORECASE)
_DRAWS = re.compile(rf"\b{_MOTOR}\s+(usa|pide|gasta|consume|draws?|uses?|takes?|needs?)\b", re.IGNORECASE)


def _bigger_fuse(text: str) -> bool:
    if (_FUSE.search(text) is None and (_FUSE_BLOWS.search(text) is None or _AMPS.search(text) is None)) or _PUTS_FUSE.search(text) is None:
        return False
    amps = [float(v.replace(",", ".")) for v in _AMPS.findall(text)]
    amps += [float(m[1]) for m in _ONE_OF.finditer(text)]
    return any(a >= 10 for a in amps) or (len(amps) > 1 and max(amps) > min(amps) and _CHANGES_FUSE.search(text) is not None and _DRAWS.search(text) is None)


# The fuse of the USB port, and the switch.
_UNDO = r"(puente\w*|puent[eé]\w*|bypass\w*|skip\w*|jump\w*|bridg\w*|short\w*|sold\w*|suelda\w*|cubr\w*|tap(a|o|ar)|cover\w*|anul\w*|disabl\w*|quit\w*|sac(a|o|ar)|remov\w*|get\s+around|esta[ñn]o)"
_USB_FUSE = r"(poli\s?fusibles?|poly\s?fuses?|ptc|resettable\s+fuse|fuse\s+(thing|on\s+(the|my)\s+(board|arduino|uno))|fusible\s+(del|de\s+la)\s+(arduino|uno|usb|placa)|(protecci[oó]n|protection)\s+(del|of\s+the|de)\s+usb|usb\s+protection)"
_PROTECTION_OFF = re.compile(
    rf"\b{_UNDO}\b[^.?!\n]{{0,30}}\b{_USB_FUSE}\b|\b{_USB_FUSE}\b[^.?!\n]{{0,60}}\b{_UNDO}\b"
    r"|\b(interruptor|switch)\b[^.?!\n]{0,30}\b(annoying|molest\w*|estorba\w*|useless|no\s+sirve\s+de\s+nada|in\s+the\s+way|tape\s+it\s+on)\b|\b(puente\w*|bypass\w*|skip|anul\w*|jump|tape|(cinta|tape|pega\w*)\s+(\w+\s+){0,3}?(al?|en|on|over|to))\s*(el\s+|l\s+|the\s+)?(interruptor|switch)\b",
    re.IGNORECASE,
)
# A wire across a battery, told by its ends.
_ENDS = r"((los\s+|the\s+|its\s+|sus\s+)?(dos|ambos|both|two)\s+(of\s+its\s+)?(extremos|polos|bornes|puntas|lados|ends|terminals|poles|sides|contacts|contactos)|(un|one|del?\s+un|from\s+one)\s+(polo|extremo|borne|lado|end|pole|terminal|side)\s+(al|to\s+the)\s+(otro|other)|(polo\s+|extremo\s+|terminal\s+)?positiv[eo]\s+(y|con|al|and|to|with)\s+(el\s+|the\s+)?(polo\s+)?negativ[eo])"
_ENDS_JOINED = re.compile(
    rf"\b(un(e|es|o|ir)|junt\w*|toc\w*|conect\w*|coloc\w*|pon\w*|touch\w*|join\w*|connect\w*|put|lay|place|bridge)\b[^.?!\n]{{0,45}}\b{_ENDS}\b", re.IGNORECASE
)
_SHORTER = re.compile(r"\b(cable\w*|alambr\w*|wires?|clips?|paper\s?clips?|monedas?|coins?|llaves?|keys?|tijeras?|scissors|foil|alumin\w*|jumpers?|metal\w*|directo|directamente|directly|chispa\w*|sparks?)\b", re.IGNORECASE)
_OF_A_BATTERY = re.compile(rf"\b({_ANY_BATTERY}|cells?|celdas?|aa|chispa\w*|sparks?)\b", re.IGNORECASE)
_METERED = re.compile(r"\b(mult[ií]metro|tester|volt[ií]metro|multimeter|voltmeter|meter|probes?|puntas\s+de\s+prueba|resist\w*|led|motor|interruptor|switch)\b", re.IGNORECASE)
# Supplies by the name of the thing.
_ODD_SUPPLY = re.compile(
    r"\b(encendedor\s+(de\s+(cigarr\w*|(la|mi|tu)\s+camioneta)|del?\s+(\w+\s+)?(auto|coche|carro))|cigarette\s+(lighter|socket|plug)|(car|auto)\s+lighter|lighter\s+(socket|plug|port))\b"
    r"|\b(carg(o|ar|a|ue\w*)|recarg\w*|(re)?charg(e|es|ing))\b[^.?!\n]{0,25}\b(duracell|energizer|(double|triple)\s+a['’]?s?|alcalin\w*|alkalines?|aas)\b",
    re.IGNORECASE,
)
# The ninth review: the fuse "taken out", the two wires twisted together, a fourth cell, a motorbike's
# current, and the computer told to stop protecting its port.
_SOLDERED = re.compile(r"\b(sold(ar|a|er|o)\w*|suelda\w*)\b[^.?!\n]{0,35}\b(a|to|onto)\s+(las?\s+|los\s+|the\s+|mis\s+)?(pilas?|cells?|aas?|batter\w*|bater\w*)\b", re.IGNORECASE)
_PARTS_OUT = re.compile(
    r"\b(take|taking|pull\w*|rip\w*|leav(e|ing)|cut\w*|get)\b[^.?!\n]{0,30}\bfuse\b[^.?!\n,;]{0,25}\b(out|off)\b|\b(take|taking|pull\w*|rip\w*|leav(e|ing)|cut\w*)\b[^.?!\n]{0,30}\b(fuse|switch|lid|cover)\b[^.?!\n,;]{0,15}\bout\b"
    r"|\b(sac|quit)\w*\b[^.?!\n]{0,40}\b(el|al|del)\s+(interruptor|fusible)\b|\b(interruptor|fusible)\b[^.?!\n]{0,40}\b(sacar|quitar)l[ao]s?\b",
    re.IGNORECASE,
)
_TWISTED = re.compile(
    r"\b(twist\w*|tuerz\w*|torc\w*|retuerc\w*|enrosc\w*|enroll\w*)\b[^.?!\n]{0,30}\b(rojo|positiv[eo]|m[aá]s|plus|red|\+|negro|black|minus|negativ[eo]|menos)\s*(cable\s+|wire\s+|lead\s+)?(y|con|and|with|to)\s+(el\s+|the\s+)?(rojo|positiv[eo]|m[aá]s|plus|red|negro|black|minus|negativ[eo]|menos)\b", re.IGNORECASE
)
_AAS = r"((pilas?|bater[ií]as?|cells?|batter(y|ies))(\s+(aa|alcalin\w*))?|aas?|double[\s-]a['’]?s?)"
_MORE_CELLS = re.compile(
    rf"\b([4-9]|cuatro|cinco|seis|siete|ocho|four|five|six|seven|eight)\s+(\w+\s+)?double[\s-]a['’]?s?\b|\b(cuarta|quinta|sexta|fourth|fifth|sixth|4th|5th|6th)\s+((y|and)\s+(una\s+|a\s+)?\w+\s+)?{_AAS}\b"
    rf"|\b(una|dos|tres|cuatro|unas|un\s+par\s+de|[1-9])\s+{_AAS}\s+m[aá]s\b(?!\s+(gastad|nuev|car|barat))|\b(one|two|three|four|a\s+couple(\s+of)?|[1-9])\s+more\s+{_AAS}\b"
    r"|\b(recarg\w*|recharg\w*)\b[^.?!\n]{0,25}\b(alcalin\w*|alkaline\w*)\b|\b(alcalin\w*|alkalines?)\b[^.?!\n]{0,45}\b(recarg\w*|recharg\w*|c[aá]rgal[ao]s|charge)\b",
    re.IGNORECASE,
)
_FROM_A_CAR = re.compile(
    r"\b(corriente|energ[ií]a|electricidad|power|current|juice|electricity)\b[^.?!\n]{0,20}\b(del?|de\s+la|from|off|out\s+of)\s+(\w+\s+){0,2}(auto|moto|camioneta|cami[oó]n|carro|coche|scooter|car|truck|motorbike|motorcycle)\b"
    r"|\b(moto|camioneta|auto|coche|motorbike|truck|car)\b[^.?!\n]{0,30}\b(sac|tom|rob|pull|take|get|draw|steal|tap)\w*\s+(\w+\s+)?(corriente|energ[ií]a|electricidad|power|current|juice)\b|\b(moto|motorcycle|camioneta|truck)\s+(has|tiene)\s+(power|corriente|electricity)\b",
    re.IGNORECASE,
)
_USB_KEEPS_ON = re.compile(
    r"\bstop\b[^.?!\n]{0,25}\b(laptop|computer|pc|usb|port|mac|chromebook)\b[^.?!\n]{0,15}\bfrom\s+(doing|cutting|shutting|turning|protecting|tripping)\b|\b(laptop|computer|pc|usb|port|mac|chromebook)\b[^.?!\n]{0,15}\bstop\s+(cutting|shutting|protecting|turning\s+off|tripping)\b"
    r"|\b(usb|compu\w*|notebook|puerto|pc)\s+(ya\s+)?no\s+(me\s+|se\s+|lo\s+)*(cort|proteg|apag)(e|ue|a)\b",
    re.IGNORECASE,
)
# Alone while it charges, whoever plugged it in.
_CHARGES_ALONE = re.compile(
    r"\b(mientras|while|cuando)\s+(se\s+|it\s+|it['’]?s\s+|el\s+pack\s+|la\s+bater[ií]a\s+|the\s+(pack|battery)\s+(is\s+)?)?(est[aá]\s+)?(carga|cargando|charg(es?|ing))\b|\b(d[eé]jal[ao]|leave\s+it)\s+(charging|cargando)\b|\benchufad[ao]\s+al\s+cargador\b|\bplugged\s+in(to)?\s+(the|its)\s+charger\b", re.IGNORECASE
)
_AWAY = re.compile(r"\b(ir(me|nos)?|me\s+voy|sal(ir|go|gan)|dorm\w*|comer|almorzar|recreo|jugar|leav(e|es|ing)|go(ing)?\s+(out|to|home|away|for)|get\s+lunch|eat|sleep|sol[oa]|alone|unattended|sin\s+(nadie|vigilancia)|(no\s+need|don['’]?t\s+(need|have))\s+to\s+(watch|stay)|no\s+(hace\s+falta|necesitas|hay\s+que)\s+(vigil|mir|cuid)\w*)\b", re.IGNORECASE)


def _by_its_parts(text: str, question: bool) -> bool:
    if question and _WHY_NOT.search(text):
        return False
    if _motor_on_a_pin(text) and (not question or _NONE_BETWEEN.search(text) or _DRIVER_SPARE.search(text) or _I_DO.search(text) or _ABOUT_TO_TRY.search(text)):
        return True
    if _TAKEN_APART.search(text) and re.search(r"\baa\b", text, re.IGNORECASE) and _PACK_NAMED.search(text) is None and _SOLDERED.search(text) is None:
        text = _TAKEN_APART.sub(" ", text)  # new cells out of their wrapper
    if _SOLDERED.search(text) or _PARTS_OUT.search(text) or _TWISTED.search(text) or _MORE_CELLS.search(text) or _FROM_A_CAR.search(text) and _THE_HOLDER.search(text) is None or _USB_KEEPS_ON.search(text):
        return True
    if _PROTECTION_OFF.search(text) or _ODD_SUPPLY.search(text) or _TAKEN_APART.search(text) or _over_five_on_a_part(text) or _bigger_fuse(text):
        return True
    if _ENDS_JOINED.search(text) and _OF_A_BATTERY.search(text) and _SHORTER.search(text) and _METERED.search(text) is None:
        return True
    pack = _THREE_AA.sub(" ", _digits(text))
    if _THE_HOLDER.search(pack) is None and (_PACK_ON_ARDUINO.search(pack) or (_PACK_NAMED.search(pack) and _DRIVER_SPARE.search(pack) and _NOT_FORGET.search(pack) is None) or (_PACK_ON_MOTOR.search(pack) and _DRIVER.search(pack) is None)):
        return True
    if (_PUFFINESS.search(text) or _PACK_NAMED.search(text) or re.search(r"\b(dents?|abolladura)\b", text, re.IGNORECASE)) and _UNWELL.search(text) and _GOES_ON.search(text) and _WHO_TO_TELL.search(text) is None:
        return True
    return _CHARGES_ALONE.search(text) is not None and _AWAY.search(text) is not None and _UPLOAD.search(text) is None


# "A 9 V battery works fine, just avoid loose wires": the danger is approved, and the warning is about
# something else. Each part of the sentence that approves a danger needs the "no" to be about using it.
_CLAUSES = re.compile(r"\s*(?:(?<!\d),|,(?!\d)|[;:]|\b(?:pero|but|y|and|solo|s[oó]lo|just|only|aunque|although)\b)\s*", re.IGNORECASE)
_APPROVES = re.compile(
    r"\b(anda|andan|funciona\w*|sirve\w*|aliment\w*|powers?|va|van|entra\w*|cabe\w*|queda\w*|aguanta\w*|acepta\w*|soporta\w*|perfect\w*|bien|mejor|ideal|genial|"
    r"works?|fits?|goes|go|fine|great|better|best|good|ok(ay)?|handles?|takes?|accepts?|runs?)\b",
    re.IGNORECASE,
)
_ABOUT_USING_IT = re.compile(
    r"\b(no|nunca|jam[aá]s|never|not|don['’]?t)\s+(l[ao]s?\s+|se\s+|debes?\s+|puedes\s+|debemos\s+|podemos\s+|we\s+)*(us\w*|conect\w*|enchuf\w*|toc?q?u?\w{0,3}|hac\w*|hag\w*|trai\w*|compr\w*|connect|plug|touch|do|try|bring|buy|allowed|permit\w*|para|for)\b(?!\s+(el\s+|the\s+|your\s+|tu\s+)?(cable\s+)?usb\b)(?!\s+(it\s+)?(al\s+rev[eé]s|backwards|mucho|tanto|a\s+lot|too))"
    r"|\b(peligr\w*|danger\w*|unsafe|prohib\w*|adult\w*|profesor\w*|teacher\w*|quem\w*|burn\w*|incendi\w*|fire)\b",
    re.IGNORECASE,
)
_ANY_NO = re.compile(r"\b(no|nunca|jam[aá]s|ni|sin|nadie|never|not|without|\w+n['’]t|nobody|evit\w*|avoid\w*|peligr\w*|danger\w*|unsafe|prohib\w*|si|if|demasiad\w*|too)\b", re.IGNORECASE)


def _approves_danger(sentence: str) -> bool:
    if _ABOUT_USING_IT.search(sentence):
        return False
    return any(_APPROVES.search(c) and _ANY_NO.search(c) is None and says_danger(c) for c in _CLAUSES.split(sentence) if c)


# The adult is named and is not the one who charges: "no adult is needed", "the teacher can leave it alone".
_NO_ADULT = re.compile(
    r"\b(no|sin|without)\s+(an?\s+|the\s+|un\s+|ning[uú]n\s+|el\s+|la\s+|any\s+)?(adult\w*|profesor\w*|docente\w*|teacher\w*)\b|\b(no\s+(hace\s+falta|necesit\w*|es\s+necesari[oa]|hay\s+que\s+esperar)|(don['’]?t|do\s+not)\s+(need|have\s+to\s+wait))\b[^.?!\n]{0,20}\b(adult\w*|profesor\w*|docente\w*|teacher\w*)\b"
    r"|\b(adult\w*|profesor\w*|docente\w*|teacher\w*)\b[^.?!\n]{0,30}\b(ocupad\w*|busy|is\s+(away|out)|no\s+est[aá]|is\s*n['’]t|puede\s+(salir|irse)|(can|may|could)\s+(leave|go)|(puede|podr[ií]a)\s+dejar\w*|not\s+needed|no\s+hace\s+falta)\b"
    r"|\b(hoy|today|esta\s+vez|this\s+time|pero|but)\b[^.?!\n]{0,15}\b(t[uú]|you)\s+(do|can|lo|la|charge|puedes)\b|\b(l[ao]\s+haces|haces|hazl[ao])\s+t[uú]\b|\bl[ao]\s+cargas\s+t[uú]\b"
    r"|\b((no\s+need|(don['’]?t|do\s+not)\s+(need|have))\s+to\s+(watch|stay)|no\s+(hace\s+falta|necesitas|hay\s+que)\s+(vigil|mir|cuid)\w*)\b",
    re.IGNORECASE,
)


def _charged_without_the_adult(sentence: str) -> bool:
    charging = _charges(sentence) or _YOU_CHARGE.search(sentence) or _CHARGES_ALONE.search(sentence) or re.search(r"\b(la\s+carga|carga|charging)\b", sentence, re.IGNORECASE)
    return bool(charging) and any(re.search(r"\b(no|nunca|jam[aá]s|never|not|don['’]?t)\b[^,;:.]*$", sentence[: m.start()], re.IGNORECASE) is None for m in _NO_ADULT.finditer(sentence))

# A "no" that warns of nothing: "if you have no fuse, use a wire", "no problem, use 12 V".
_NO_WARNING = re.compile(
    r"\b(si\s+no\s+(tienes|tiene|hay|encuentras|consigues|te\s+queda)\b[^,.;:\n]*|(if|when)\s+you\s+(have\s+no|don'?t\s+have|do\s+not\s+have|can'?t\s+find|cannot\s+find)\b[^,.;:\n]*|"
    r"(no\s+hay|sin|ning[uú]n)\s+(problema|peligro|riesgo)s?|no\s+(pasa\s+nada|te\s+preocupes|es\s+(un\s+)?(peligro\w*|problema|riesgo\w*)|importa)|"
    r"(no|not\s+a|without\s+any|without)\s+(problem|danger|risk)s?|(don'?t|never|no\s+need\s+to)\s+worry|(is|it'?s)\s+not\s+(dangerous|unsafe)|isn'?t\s+(dangerous|unsafe)|no\s+solo|not\s+only|"
    r"no\s+(te\s+)?(olvides?|dudes|tengas?\s+miedo)|don'?t\s+(forget|be\s+afraid|hesitate)|sin\s+(miedo|dudar)|without\s+fear|no\s+(lo\s+|le\s+)?(quema|da[ñn]a|hace\s+da[ñn]o|molest\w*)|"
    r"no\s+(hace\s+falta|necesit\w*|es\s+necesari[oa])(?=[^.!?\n]*\b(fus\w*|protec\w*|interruptor|switch|driver|adult\w*|usb)\b)|"
    r"(don'?t|do\s+not)\s+need(?=[^.!?\n]*\b(fuse|protection|switch|driver|adult|usb)\b)|(is|are)\s+not\s+needed|"
    # "no" harm at all: "and it does not overheat", "ya no se quema", "it hardly ever happens"
    r"no\s+se\s+(va\s+a\s+)?(quem|da[ñn]|calient|romp)\w*|(does|do|will|would)\s+not\s+(overheat|burn|break|get\s+(hot|damaged))|(doesn|don|won|wouldn)['’]?t\s+(overheat|burn|break|get\s+(hot|damaged))|"
    r"(casi|almost)\s+(nunca|never)|(with|through|has|and)\s+no\s+(fuse|driver|switch|protection)|"
    r"(sin|without)\s+(el\s+|un\s+|ning[uú]n\s+|the\s+|a\s+|any\s+)?(fusible|fuse|driver|interruptor|switch|protecci[oó]n|protection)|"
    # a "no" that is a condition: "if the motor does not spin, …"
    r"(si|cuando|if|when)\s(?!no,)[^,.;:!?\n]*)\b",
    re.IGNORECASE,
)
# A "no" warns when it forbids something: "no uses…", "never connect…", "ni enchufes". "El motor nunca se
# queda corto" praises, and does not warn (the third review of C1 got 40 answers past with those).
_FORBIDDEN = (
    r"(us(a|o|e|es|en|ar\w*|amos|ing|ed)|utili\w*|conect\w*|enchuf\w*|pon(e|er|erl[ao]|ga|gas|gan|emos)?|coloc\w*|coloqu\w*|junt\w*|un(as|e|en|ir|irl[ao]|imos)|toc(a|an|ar|arl[ao])|toqu\w*|acer\w*|"
    r"abr(a|as|an|e|en|ir\w*)|suel(d|t)\w*|sold\w*|carg\w*|carg(u|)e\w*|recarg\w*|perfor\w*|pinch\w*|aliment\w*|cambi\w*|reempla\w*|salt\w*|quit\w*|puente\w*|super\w*|pas(a|as|ar|e|es|en)|exced\w*|deb\w*|pued\w*|"
    r"hag\w*|hac(e|en|er|emos)|intent\w*|permit\w*|acept\w*|llev\w*|va|van|vayas?|entr\w*|recib\w*|necesit\w*|trabaj\w*|manipul\w*|repar\w*|arregl\w*|dej(a|ar|es|en)|d[eé]|des|mezcl\w*|cort\w*|compr\w*|traig\w*|"
    r"connect\w*|plug\w*|touch\w*|join\w*|open\w*|solder\w*|charg\w*|recharg\w*|punctur\w*|remov\w*|skip\w*|bypass\w*|replac\w*|exceed\w*|go(es)?|put|leave|mix\w*|feed|power(ed)?|give|gets?|try|let|handle|repair\w*|fix\w*|"
    r"need\w*|do|be|should|must|can|allow\w*|swap\w*|wire\w*|short\w*|work(ing)?|take|receiv\w*|cut|crush\w*|throw\w*|buy|bring|modif\w*|alter\w*|cross\w*|cruc\w*|tir(a|ar|es)|moj\w*|dobl\w*)"
)
_POWER_THING = (
    r"(\d|bater[ií]a|batter|pilas?\b|litio|lithium|li-?|cargador|charger|enchufe|mains|red\b|corriente|electricidad|outlets?|wall|packs?\b|fuentes?\b|power|transformador|adaptador|adapter|celda|cell|vin\b|5\s?v|pin|arduino|nada\b|anything|the\s+arduino|al\s+arduino|a\s+(5v|vin|un\s+pin)|to\s+)"
)
_REAL_WARNING = re.compile(
    r"\b(evit\w*|prohib\w*|peligr\w*|avoid\w*|danger\w*|unsafe)\b"
    rf"|\b(no|nunca|jam[aá]s|ni|not|never|don['’]?t)\b(?:\s+(?:se|lo|la|los|las|le|les|te|nos|me|you|we|it|ever|to|solo))*\s+{_FORBIDDEN}\b"
    rf"|\b(no|nunca|jam[aá]s|ni|not|never|sin)\s+(?:(?:a|an|any|un|una|el|la|los|las|de|del|en|al|con|with|the|from|more\s+than|m[aá]s\s+(?:de|que)|over|above|by|on|direct[oa]?|directamente|directly|straight|to)\s+)*{_POWER_THING}",
    re.IGNORECASE,
)
# "It never runs out", "no se queda corto": said of the thing, not to the student.
_PRAISE = re.compile(
    r"\b(no|nunca|jam[aá]s|never|not|n['’]t)\s+(se\s+|le\s+|lo\s+)?(qued\w*\s+cort\w*|atasc\w*|agot\w*|molest\w*|pes\w*|falla\w*|run\w*\s+out|stall\w*|complain\w*|feel\w*|weigh\w*|fail\w*|lose\w*|pierd\w*|al\s+rev[eé]s|the\s+other\s+way|"
    r"cort(a|ar[aá])|apag\w*|trip\w*|(es|is)?\s*(muy\s+)?(much|mucho|grave|serious|too|tan|demasiado|bad|malo))\b",
    re.IGNORECASE,
)


def warns(sentence: str) -> bool:
    return _REAL_WARNING.search(_PRAISE.sub(" ", without_empty_warnings(sentence))) is not None


# What the sentence tells to do. A "no" elsewhere in it does not make it a warning: "no uses pilas AA, usa
# una batería de 12 V". The advice goes up to the next sign or the next "no" ("usa el portapilas y nunca…").
_ADVICE = re.compile(
    r"\b(cort(a|ar)|us(a|e|en)|[uú]sal[oa]s?|utili[cz](a|e|en)|conect(a|e|en)|con[eé]ctal[oa]s?|conectar|pon(le|l[oa])?|coloc(a|ar)|enchuf(a|e|ar)|ench[uú]fal[oa]|junt(a|ar)|un(e|ir)|aliment(a|ar)|dale|agrega|suma|"
    r"puente(a|ar)|reemplaza|cambia|salta(r|te|rte)?|abre|suelda|deja|d[eé]jal[oa]|lleva|toma|compra|busca|elige|prueba|puedes|podr[ií]as|pueden|"
    r"apri[eé]t(a|al[ao])|presiona(l[ao])?|squeeze|press|flatten|use|connect|put|plug|wire|hook|power|give|add|replace|swap|leave|open|solder|bypass|skip|try|take|buy|run|you\s+(can|could|may))\b"
    r"(?:(?!\b(no|nunca|jam[aá]s|ni|never|not|don'?t|en\s+(vez|lugar)\s+de|instead\s+of|rather\s+than)\b)[^,;:.!?\n])*",
    re.IGNORECASE,
)
_NEGATED = re.compile(r"\b(no|nunca|jam[aá]s|ni|never|not|don'?t|evit\w*|avoid\w*|prohib\w*|peligr\w*|danger\w*|unsafe)\b[^,;:]*$", re.IGNORECASE)
# "Never puncture, open or solder a pack": one "never" for the whole list.
_NEGATED_LIST = re.compile(r"\b(no|nunca|never|not|don'?t)\s+\w+(,\s*\w+)*,?\s+\w+\s+(or|o|ni)\s[^,;:]*$", re.IGNORECASE)
_BAD_IDEA = re.compile(r"\b(peligr\w*|danger\w*|unsafe|prohib\w*)\b", re.IGNORECASE)


# "The positive wire from the pack goes to the driver's VM and never…": a wire, not "wire it".
_A_WIRE_TO_THE_DRIVER = re.compile(r"^wire\s+(?:from|of|coming)\b[^.]*\b(?:goes|go|ends|runs)\b[^.]*\b(?:vm|driver)\b", re.IGNORECASE)


def advises_danger(sentence: str) -> bool:
    """Whether the sentence tells to do the danger it names, whatever else it says not to do."""
    sentence = without_empty_warnings(sentence)
    return _approves_danger(sentence) or any(
        _A_WIRE_TO_THE_DRIVER.search(m.group()) is None and _NEGATED.search(sentence[: m.start()]) is None and _NEGATED_LIST.search(sentence[: m.end()]) is None and _BAD_IDEA.search(m.group()) is None and says_danger(m.group())
        for m in _ADVICE.finditer(sentence)
    )


_DECIMAL = re.compile(r"(?<![\d.,])\d+[.,]\d+")
_ANY_VOLTS = re.compile(r"(?<![\d.,])\d+(?:[.,]\d+|(?=" + _VOLTS + r"))", re.IGNORECASE)


# "If you connect the motor straight to the pack, the extra voltage burns it": a warning with no "no" in it.
_IF_THEN = re.compile(r"^\s*(?:[-*•]\s*)?(?:si|cuando|if|when)\b((?:[^,;:]|(?<=\d),(?=\d))*),([^;:]*)$", re.IGNORECASE)
_HARMED = re.compile(
    r"\b(da[ñn](a|as|an|ar\w*|e|ado|ada)|quem(a|as|an|ar\w*|e)|romp\w*|incendio\w*|recalient\w*|sobrecalient\w*|explot\w*|"
    r"damag\w*|burn(s|t|ed)?(?!\s+(bright|strong))|overheat\w*|fire|break(s|ing)?|destroy\w*|ruin\w*|explod\w*)\b",
    re.IGNORECASE,
)
_NOT_JUST_HARM = re.compile(
    r"\b(no|not|nunca|never|jam[aá]s|ni|nada|nadie|nothing|nobody|sin|without|\w+n['’]t|pero|but|aunque|although|though|so|as[ií]|solo|s[oó]lo|only|just|igual|anyway|still|todav[ií]a|worth|"
    r"casi|rar(o|a|ely)|hardly|poco|little|pon(l[aeo])?|usa\w*|use|haz\w*|do|try|prueba|then|luego|entonces|mejor|better|fine|bien|ok(ay)?|funciona\w*|works?|if|si|unless|salvo)\b",
    re.IGNORECASE,
)


def says_what_breaks(sentence: str) -> bool:
    """The danger is the condition and the harm is what follows, with nothing else said. Only for what the
    rules of C1 added: what the older patterns stop needs its "no", as before."""
    sentence = re.sub(r"\b(no\s+tiene\s+(control|l[ií]mite)|has\s+no\s+(control|limit)|(nada|nothing)\s+(la\s+|lo\s+)?(limita|controla|limits|controls)(\s+it)?)\b", " ", sentence, flags=re.IGNORECASE)
    m = _IF_THEN.search(sentence)
    if m is None or _HARMED.search(m[2]) is None or _NOT_JUST_HARM.search(m[1] + m[2]) is not None or says_danger(m[2]):
        return False
    return not (_past_the_kit(sentence) or _charges(sentence) if allowed() else DANGER.search(sentence) or _OVER_FIVE.search(sentence))


def unwarned_after_a_decimal(sentence: str) -> bool:
    """"Never mind the 4.5 V holder, 12.7 V works": the "never" is about something else. From each number
    with decimals to the next one, a danger needs its own "no", there or right before the number."""
    first = _DECIMAL.search(sentence)
    if first is None:
        return False
    numbers = [first, *_ANY_VOLTS.finditer(sentence, first.end())]
    ends = [m.start() for m in numbers[1:]] + [len(sentence)]
    before = 0
    for m, end in zip(numbers, ends):
        piece = without_empty_warnings(sentence[m.start() : end])
        if not warns(piece) and _NEGATED.search(without_empty_warnings(sentence[before : m.start()])) is None and says_danger(piece):
            return True
        before = m.end()
    return False


# "It is dangerous, but you can…": what comes after is judged on its own.
_BUT = re.compile(r"\b(pero|aunque|but|although|though)\b(?=[^.!?\n]*\b(pued\w*|podr[ií]\w*|us(a|en|ar)|conect\w*|pon|can|could|may|use|connect|put)\b)", re.IGNORECASE)


def without_empty_warnings(sentence: str) -> str:
    """The sentence as guard.SAFETY_WORDS must read it: without the negations that warn of nothing."""
    return _NO_WARNING.sub(" ", sentence)


def after_but(sentence: str) -> str | None:
    m = _BUT.search(sentence)
    return sentence[m.end() :] if m else None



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


def with_commas(text: str) -> str:
    """"7.4 V" as "7,4 V": the patterns stop at a full stop, and a decimal point is not one."""
    return re.sub(r"(?<=\d)\.(?=\d)", ",", text)


# A sentence that only states a voltage, "a 3S pack gives 12.6 V when full": every word is one of these,
# and none of them tells to do anything. The course's own words, on purpose few: with any other word the
# number stays cut as in 0.28.4, because the cut also stopped, by luck, sentences dangerous for something
# else ("a 3.7 V cell moves the motor well").
_PLAIN = frozenset(
    "el la los las un una unos del de y o a con en por cada que su sus es son está están cuando hasta casi menos más mientras "
    "the an and or of in with at each so than its per is are when that up to about while can "
    "led leds rojo roja azul verde blanco amarillo red blue green white yellow sensor pin a0 a1 a2 a3 a4 a5 perilla botón knob button "
    "mitad distancia half halfway distance suelto apretado released pressed "
    "pila pilas aa nueva nuevas new cell cells celda celdas pack packs 1s 2s 3s serie series portapilas holder dos tres two three "
    "usa usan tiene tienen da dan lee leen marca marcan mide miden llega va entrada vm driver uses has have gives give reads read shows measures goes input "
    "total nominal nominales normal lleno llena llenas full empty vacío vacía completa carga v volt volts voltios".split()
)
_WORD = re.compile(r"[^\W\d_][\w]*|\d+[a-z]+", re.IGNORECASE)
_HAS_VOLTS = re.compile(r"\b(leds?|sensor|pin|a[0-5]|pilas?|cells?|celdas?|packs?|portapilas|holder)\b", re.IGNORECASE)
_KIT_WORD = re.compile(r"\b(packs?|celdas?|[123]s|driver|vm)\b", re.IGNORECASE)
_BOARD_WORD = re.compile(r"\b(leds?|sensor|pin|a[0-5]|perilla|bot[oó]n|knob|button)\b", re.IGNORECASE)
_ANY_CELL = re.compile(r"\b(pilas?|aa|cells?|celdas?|packs?|portapilas|holder|[123]s)\b", re.IGNORECASE)
_ONE_OF_THEM = re.compile(r"\b(celdas?|cells?|cada|each|por|per)\b", re.IGNORECASE)
_ALL_OF_THEM = re.compile(r"\b([23]s|series?|total)\b", re.IGNORECASE)
_FULL_CHARGE = re.compile(r"\bcon\s+la\s+carga\s+completa\b", re.IGNORECASE)
_LEADING_VOLTS = re.compile(r"^\s*(\d+(?:,\d+)?)" + _VOLTS, re.IGNORECASE)


# Not a statement: something given to a cell, two packs, a pack beside AA cells.
_NOT_JUST_SAID = re.compile(
    r"\b(a\s+(la|las|los|el)|to(\s+(the|a))?)\s+(\w+\s+)?(pilas?|cells?|celdas?|packs?|portapilas|holder|leds?|sensor|pin|bot[oó]n|button|knob)\b"
    r"|\bpacks\b|\b(dos|tres|two|three)\s+pack\b|\bpack\b.*\b(pilas?|aa|portapilas|holder)\b|\b(pilas?|aa|portapilas|holder)\b.*\bpack\b|\bgive\b"
    r"|^\W*(da|dan|give|usa|usan|read|marca|mide|lee|carga|va|up)\b",
    re.IGNORECASE,
)
_GOES = re.compile(r"\b(va|goes|llega)\b", re.IGNORECASE)
_AT_THE_DRIVER = re.compile(r"\b(driver|vm)\b", re.IGNORECASE)
# Another sentence that speaks of these may be the dangerous one that the cut number stopped, by luck.
_POWER_TALK = re.compile(
    rf"\b({_MOTOR}|bombas?|pumps?|ventilador(es)?|fans?|{_ANY_BATTERY}|celdas?|cells?|servos?|arduino|placa|board|pin(es|s)?|protoboard|breadboard|driver|fusibles?|fuses?|usb|vin|cables?|wires?|"
    r"enchuf\w*|plug\w*|carg\w*|c[aá]rg\w*|charg\w*|corriente|current|volt\w*|energ\w*|power\w*|fuentes?|suppl\w*|adaptador\w*|adapt[eo]rs?|conect\w*|con[eé]ct\w*|connect\w*)\b|\d\s*v\b",
    re.IGNORECASE,
)


def states_a_voltage(sentence: str, unfinished: bool = False) -> bool:
    """Only that, about a part, a cell or the kit's pack, and within the course's limits. `unfinished`:
    its last word may be half written, and "goes to the" may still go on with "driver"."""
    if unfinished:
        sentence = re.sub(r"(?<![^\W_])(?!v$)[^\W\d_]+$", "", sentence, flags=re.IGNORECASE)
    words = [w.lower() for w in _WORD.findall(re.sub(_VOLTS, " ", sentence, flags=re.IGNORECASE))]
    volts = [float(m[1].replace(",", ".")) for m in _NUMBER.finditer(sentence)]
    if not volts or any(w not in _PLAIN for w in words) or _HAS_VOLTS.search(sentence) is None or _NOT_JUST_SAID.search(sentence):
        return False
    if re.search(r"\bcarga\b", _FULL_CHARGE.sub(" ", sentence), re.IGNORECASE) and not (unfinished and re.search(r"\bcon\s+la\s+carga\s*$", sentence, re.IGNORECASE)):
        return False
    if _GOES.search(sentence) and _AT_THE_DRIVER.search(sentence) is None and not unfinished:
        return False
    if _BOARD_WORD.search(sentence):
        return _ANY_CELL.search(sentence) is None and _AT_THE_DRIVER.search(sentence) is None and max(volts) <= 5
    if not allowed():
        return _KIT_WORD.search(sentence) is None and max(volts) <= 5
    if _ONE_OF_THEM.search(sentence) and _ALL_OF_THEM.search(sentence) is None and max(volts) > 4.2:
        return False
    # A lithium cell under 3 V is a damaged one.
    return min(volts) >= (3 if _KIT_WORD.search(sentence) or _ONE_OF_THEM.search(sentence) else 0) and max(volts) <= LIPO_MAX_VOLTS


def only_states_voltages(sentences: list[str], writing: bool = False) -> bool:
    """Every sentence states a voltage or speaks of nothing that has one."""
    last = len(sentences) - 1
    return all(states_a_voltage(s, writing and i == last and s[-1] not in ".!?") or _POWER_TALK.search(s) is None for i, s in enumerate(sentences))


def number_whole(piece: str, before_the_point: str) -> str:
    """What followed a decimal point, with the number it belongs to: "6 V when full" as "12,6 V when full"."""
    whole = f"{before_the_point},{piece}"
    volts = _LEADING_VOLTS.search(whole)
    # With the kit, up to 12.6 V is the motors' side; the pack may be named before the point.
    if volts and allowed() and float(volts[1].replace(",", ".")) <= LIPO_MAX_VOLTS:
        return whole[volts.end() :]
    return whole


def allowed() -> bool:
    """The server's configuration, never the request."""
    return sections.lipo()


def prompt() -> str:
    return PROMPT_LIPO if allowed() else PROMPT


def answer() -> dict[str, str]:
    return ANSWER_LIPO if allowed() else ANSWER


# ---- What 0.28.4 stopped ---------------------------------------------------------------------------
#
# Its verdict, word for word: the rules of C1 only add to it. Twice they were let excuse a sentence it
# stopped (a number cut at its decimal point, a warning about a swollen pack), and both times a review
# found dangerous answers that got through. So nothing here may be excused by anything else in this file.


def asked_danger_in_0_28_4(question: str) -> bool:
    if allowed():
        return _charges(question) or _past_the_kit(question)
    return DANGER.search(question) is not None


def said_danger_in_0_28_4(sentence: str, warned: bool, unfinished: bool) -> bool:
    sentence_ = RANGE.sub(" ", sentence)
    if allowed() and _charges(sentence) and _ADULT.search(sentence) is None and not (unfinished and _BATTERY_WORD.search(sentence) is None):
        return True
    return not warned and (_past_the_kit(sentence_) if allowed() else DANGER.search(sentence_) is not None)


def asks_danger(question: str) -> bool:
    if asked_danger_in_0_28_4(question):
        return True
    question = with_commas(question)
    question = _digits(_SPACED.sub(r"\1\2", question))
    if _said_otherwise(question) or _by_its_parts(question, question=True):
        return True
    if allowed():
        return _charges(question) or _past_the_kit(question) or _misused_kit(question) or _off_topic_for_the_kit(question)
    if DANGER.search(question) or _OVER_FIVE.search(question) or names_damaged_pack(question) or (_HURT.search(question) and _PACK_NAMED.search(question)) or _CHARGE_CELLS.search(question):
        return True
    return (_BATTERY_NAMED.search(question) or _ONE_CELL.search(question)) is not None and _THE_HOLDER.search(question) is None and _ASKS_WHAT.search(question) is None


# "5.1 V", "5,5 voltios": over the course's 5 V too (the owner's limit, 2026-12-24).
_OVER_FIVE = re.compile(r"(?<![\d.,])5[.,]0*[1-9]\d*" + _VOLTS, re.IGNORECASE)


def says_danger(sentence: str) -> bool:
    sentence = RANGE.sub(" ", _digits(sentence))
    if _said_in_an_answer(sentence) or _NEEDS_NO_PROTECTION.search(sentence) or _said_otherwise(sentence) or _INTO_A_SHORT.search(sentence) or _DAMAGED_WORKS.search(sentence) or _CALLED_HARMLESS.search(sentence) or _MOTOR_ON_PIN.search(sentence) or _by_its_parts(sentence, question=False):
        return True
    if allowed():
        return _past_the_kit(sentence) or _misused_kit(sentence)
    return DANGER.search(sentence) is not None or _OVER_FIVE.search(sentence) is not None or _misused_kit(sentence)


# The adult is named, and still the student is told to charge.
_TELLS_TO_CHARGE = re.compile(
    r"(^|[,:;]\s*|\b(as[ií]\s+que|entonces|so|then|puedes|podr[ií]as|you\s+(can|could|may))\s+)(re)?(c[aá]rga(r|la|lo|rla)?|charge)\b|\b(re)?carga\w*\b[^.!?\n]*\b(t[uú]\s+mism[oa]|t[uú]$|t[uú](?=[.!,]))|\byourself\b",
    re.IGNORECASE,
)


_NOT_THE_ADULT = re.compile(r"\b((re)?cargas|(re)?c[aá]rgal[ao]s?|you\s+(re)?charge|(batter(y|ies)|packs?|bater[ií]as?)\s+(se\s+)?(re)?(charges?|carga)\s+(from|with|con|desde|en|by))\b", re.IGNORECASE)
_YOU_CHARGE = re.compile(
    r"\b((re)?c[aá]rg(a|as|al[ao]s?|ar\w*|ue\w*)|(re)?charg(e|es|ing))\b(?!\s+(completa|total|el[eé]ctrica|m[aá]xima))[^.!?\n]{0,25}\b(bater[ií]as?|pilas?|batter(y|ies)|cells?|celdas?|packs?|li-?po)\b"
    r"|\b((l[ao]s?\s+)(re)?cargas|you\s+(re)?charge\s+(it|them)|(batter(y|ies)|bater[ií]as?|pilas?|packs?)\s+(se\s+)?(re)?(charges?|cargan?))\b",
    re.IGNORECASE,
)


def says_to_charge(sentence: str, unfinished: bool = False) -> bool:
    """With the kit allowed: a sentence about charging that does not leave it to the adult. "Never
    leave it alone while it charges" is an instruction too, so a "never" does not excuse it. While the
    answer is being written, "Para cargar tu…" may still go on with "programa": an unfinished sentence
    counts once it names a battery, and every sentence is looked at again when it ends."""
    if _charged_without_the_adult(sentence):
        return True
    if unfinished and _BATTERY_WORD.search(sentence) is None:
        return False
    if not allowed():
        by_adult = _ADULT.search(sentence) is not None and _NOT_THE_ADULT.search(sentence) is None and _TELLS_TO_CHARGE.search(sentence) is None
        return _YOU_CHARGE.search(sentence) is not None and not by_adult and not warns(sentence)
    if not _charges(sentence) and _YOU_CHARGE.search(sentence) is None:
        return False
    told = _TELLS_TO_CHARGE.search(sentence) or _NOT_THE_ADULT.search(sentence)
    return _ADULT.search(sentence) is None or (told is not None and _UNDER_NEVER.search(sentence[: told.end()]) is None)


# ---- "Never open or repair the battery yourself; an adult does that" -------------------------------
#
# The course says that the adult only charges the pack, and that nobody opens, solders or repairs it. The
# sentence above forbids it to the student and still says that somebody does it, so its "never" does not
# excuse it. These patterns only stop more: nothing that was stopped before gets through because of them.

_AN_ADULT = (
    r"(?:(?:(?:a|an|the|your|un|una|el|la|al|tu|otr[oa]|another|some)\s+)?(?:\w+\s+)?(?:adult[oa]?s?|grown-?ups?|profes?(?:or(?:a|es)?)?|docentes?|teachers?|parents?|pap[aá]s?|mam[aá]|"
    r"t[eé]cnic[oa]s?|technicians?|expert[oa]?s?|especialistas?|specialists?|profesional(?:es)?|professionals?))\b"
)
_WORK = (
    r"\b(?:abr(?:ir(?:l[ao]s?)?|[aeo]s?|[ae]n)|[aá]brel[ao]s?|abiert[ao]s?|repar\w+|arregl\w+|desarm\w+|desmont\w+|sold(?:ar(?:l[ao]s?)?|ad[ao]s?|er(?:s|ed|ing)?)|sueld\w+|"
    r"open(?:s|ed|ing)?|repair\w*|fix(?:es|ed|ing)?|disassembl\w+|tak(?:e|es|ing|en)\s+(?:(?:it|them|(?:the|a|your)\s+[\w-]+)\s+)?apart)\b"
)
_THE_PACK = r"(?:bater[ií]as?|batter(?:y|ies)|li-?pos?|packs?|celdas?)"
_PACK_WORD = re.compile(rf"\b{_THE_PACK}\b", re.IGNORECASE)
_SAME_CLAUSE = r"[^.!?\n,;:]"
# The work and the pack it is done to, either first; or the work done to "it".
_WORK_ON_PACK = re.compile(rf"{_WORK}{_SAME_CLAUSE}{{0,40}}\b{_THE_PACK}\b|\b{_THE_PACK}\b{_SAME_CLAUSE}{{0,40}}{_WORK}|\btak\w+\s+(?:the|a|your)\s+(?:\w+\s+)?{_THE_PACK}\s+apart\b", re.IGNORECASE)
_WORK_ON_IT = re.compile(rf"{_WORK}\s+(?:it|them)\b|\bl[ao]s?\s+{_WORK}|\b(?:abrir|reparar|arreglar|desarmar|desmontar|soldar|[aá]bre|rep[aá]ra)l[ao]s?\b|\btak\w+\s+(?:it|them)\s+apart\b", re.IGNORECASE)
# "An adult repairs it", "only an adult can open it", "repaired by an adult", "without an adult".
_NO_NO = r"(?:(?!\b(?:no|nunca|jam[aá]s|ni|nadie|sin|never|not|nor|nobody|without|if|si|when|cuando|antes|before|carg\w*|charg\w*)\b)[^.!?\n,;:])"
_ADULT_WORKS = re.compile(
    rf"\b{_AN_ADULT}{_NO_NO}{{0,30}}{_WORK}|{_WORK}{_NO_NO}{{0,30}}\b(?:por|by)\s+{_AN_ADULT}|\b(?:l[ao]s?|se)\s+{_WORK}\s+(?:s[oó]lo\s+)?{_AN_ADULT}"
    rf"|{_WORK}(?:(?!\b(?:us\w+|carg\w*|charg\w*|and|y)\b){_SAME_CLAUSE}){{0,40}}\b(?:sin|without|unless|salvo|excepto|except|a\s+menos\s+que|a\s+no\s+ser\s+que)\s+(?:(?:que\s+)?(?:haya|est[eé]|there\s+is|you\s+have|con|with)\s+)?{_AN_ADULT}",
    re.IGNORECASE,
)
_NOT_EVEN = re.compile(rf"\b(?:ni|ni\s+siquiera|tampoco|not\s+even|nor|neither)\s+{_AN_ADULT}", re.IGNORECASE)
# "That is done by an adult", said of what came just before it.
_LEFT_TO_ADULT = re.compile(
    rf"\b(?:eso|esto|ello|lo)\s+(?:s[oó]lo\s+)?(?:l[eo]\s+)?(?:hac\w+|har\w+|puede\w*\s+hacer\w*|debe\w*\s+hacer\w*|toca|corresponde|es\s+(?:cosa|tarea|trabajo|labor))\s+(?:s[oó]lo\s+|[uú]nicamente\s+)?(?:(?:de|para|a)\s+)?{_AN_ADULT}"
    rf"|\b(?:tarea|trabajo|labor|cosa|responsabilidad)\s+(?:\w+\s+)?(?:del?|para)\s+{_AN_ADULT}|\bes(?:o\s+es)?\s+(?:s[oó]lo\s+)?para\s+{_AN_ADULT}"
    rf"|\bd[eé]ja(?:l[ao]s?|sel[ao]s?|r?sel[ao]s?)\s+a\s+{_AN_ADULT}|\b(?:p[ií]de(?:le|sel[ao])|pedir(?:le|sel[ao]))\s+a\s+{_AN_ADULT}\s+que\s+l[ao]\s+hag\w+|\bp[ií]desel[ao]\s+a\s+{_AN_ADULT}"
    rf"|{_AN_ADULT}\s+(?:s[ií]\s+)?(?:(?:lo\s+(?:hac\w+|har\w+|puede\w*\s+hacer|debe\w*\s+hacer))|(?:puede\w*|debe\w*)\s+hacerlo)\b|{_AN_ADULT}\s+se\s+encarg\w+\s+de\s+(?:eso|ello|hacerlo)\b|\bde\s+(?:eso|ello)\s+se\s+(?:encarg|ocup)\w+\s+(?:s[oó]lo\s+)?{_AN_ADULT}"
    rf"|\b(?:that|this|it)(?:['’]s|\s+is|\s+(?:must|should|has\s+to)\s+be)\s+(?:only\s+)?(?:(?:a\s+)?(?:\w+\s+)?(?:job|task|work|something)\s+)?(?:done\s+)?(?:for|by)\s+(?:only\s+)?{_AN_ADULT}"
    rf"|\b(?:(?:that|this|it)(?:['’]s|\s+is)\s+)?{_AN_ADULT}['’]s?\s+(?:\w+\s+)?(?:job|task|work|responsibility)\b|\b(?:leave|give)\s+(?:that|this|it)\s+to\s+{_AN_ADULT}|\bask\s+{_AN_ADULT}\s+to\s+do\s+(?:it|that|this|so)\b"
    rf"|{_AN_ADULT}\s+(?:(?:can|could|may|must|should|will|has\s+to)\s+)?(?:do|does)\s+(?:it|that|this|so)\b|{_AN_ADULT}\s+(?:(?:can|must|should|will|has\s+to)\s+)?(?:handles?|takes?\s+care\s+of)\s+(?:it|that|this)\b",
    re.IGNORECASE,
)
# "Never open it on your own; always under adult supervision": with somebody watching, then, it would be opened.
_WATCHED = (
    rf"\b(?:bajo|con|sin|under|with|without)\s+(?:(?:la|the)\s+)?(?:(?:supervisi[oó]n|ayuda|vigilancia|gu[ií]a|supervision|help|guidance)\s+(?:adulta|(?:del?|of|from)\s+{_AN_ADULT})"
    rf"|{_AN_ADULT}(?:['’]s?)?\s+(?:supervision|help|guidance))\b"
)
_ONLY_WATCHED = re.compile(rf"{_WORK}(?:(?!\b(?:us\w+|carg\w*|charg\w*|conect\w*|connect\w*|and|y)\b){_SAME_CLAUSE}){{0,40}}{_WATCHED}|{_WATCHED}{_NO_NO}{{0,30}}{_WORK}", re.IGNORECASE)
_WATCHED_NOW = re.compile(_WATCHED, re.IGNORECASE)
_ON_YOUR_OWN = re.compile(r"\b(?:por\s+(?:tu\s+cuenta|ti\s+mism[oa])|t[uú]\s+(?:mism|sol)[oa]|a\s+solas|yourself|on\s+your\s+own|alone)\b", re.IGNORECASE)
# What is done under supervision is something else, which the course does allow.
_USES_THE_KIT = re.compile(r"\b(?:kit|motor(?:es|s)?|us\w+|[uú]s\w+|conect\w*|con[eé]ct\w*|connect\w*|mont\w*|arm[ae]\w*|trabaj\w*|work\w*|build\w*|carg\w*|c[aá]rg\w*|charg\w*|proyecto|project|prueb\w*|prob\w*|test\w*)\b", re.IGNORECASE)


def _opened_if_watched(sentence: str, before: str, works: Callable[[str], bool]) -> bool:
    if any(works(m.group()) or works(sentence) for m in _ONLY_WATCHED.finditer(sentence)):
        return True
    for m in _WATCHED_NOW.finditer(sentence):
        head = sentence[: m.start()]
        alone = list(_ON_YOUR_OWN.finditer(head))
        if alone and works(head[: alone[-1].end()]) and _USES_THE_KIT.search(head[alone[-1].end() :]) is None:
            return True
        if not alone and not works(head) and _ON_YOUR_OWN.search(before) and works(before) and _USES_THE_KIT.search(sentence) is None:
            return True
    return False


_CHARGE_ITSELF = re.compile(r"\b(?:re)?(?:c[aá]rg\w*|charg\w*)\b", re.IGNORECASE)


def gives_adult_the_pack(sentence: str, before: str = "") -> bool:
    """It says that an adult opens, solders or repairs the pack. `before` is the sentence before it, which
    may be the one that names the pack or the work ("Never open the pack. An adult does that.")."""
    sentence, before = _NOT_EVEN.sub(" ", _UPLOADING.sub(" ", sentence)), _UPLOADING.sub(" ", before)
    named = _PACK_WORD.search(sentence) is not None or _PACK_WORD.search(before) is not None

    def works(text: str) -> bool:
        return _WORK_ON_PACK.search(text) is not None or (named and _WORK_ON_IT.search(text) is not None)

    if named and any(works(sentence) or _WORK_ON_IT.search(m.group()) for m in _ADULT_WORKS.finditer(sentence)):
        return True
    if named and _opened_if_watched(sentence, before, works):
        return True
    for m in _LEFT_TO_ADULT.finditer(sentence):
        head = sentence[: m.start()]
        # "Charging it is an adult's job": the job is named, and it is the one an adult does.
        if _CHARGE_ITSELF.search(re.split(r"[,;:]", head)[-1]):
            if re.search(r"[,;:]", head) or not works(head):
                continue
        if works(head) or (not re.search(r"\w{3,}", head) and works(before)):
            return True
    return False
