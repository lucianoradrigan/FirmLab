"""What each finding of the simulation means, for PhD Radrigan (Línea T, T5.3).

The page sends only a code and its numbers (sim-core/diagnosis, `describeDiagnoses`); the words are
here, in one catalogue, and nowhere else. `explain` reads that text strictly: a line that is not a
known code is dropped, and so is evidence that is not a known key with a number, an address or a
frame format. The only free text left is the names the student gave, quoted and through
`guard.sanitise`. So nobody can add an explanation, or an order, by way of this field.

Each explanation says what the finding means, why it gives the symptom and what to check. It never
gives the code that fixes it. The evidence goes in words and not as `key=value`: the model copied that
form, and the code filter (rightly) took it for an assignment.
"""
from __future__ import annotations

import json
import re

from . import guard

EXPLANATIONS: dict[str, dict[str, str]] = {
    "uart-baud-mismatch": {
        "es": "Los dos extremos de la UART están configurados con distinta velocidad o formato. La UART no lleva reloj: cada lado mide los bits con su propia velocidad, así que el receptor los corta donde no corresponde y arma caracteres que nadie envió. Revisar: la velocidad en baudios y el formato (bits de datos, paridad y parada) en los dos extremos; tienen que ser iguales.",
        "en": "The two ends of the UART are set to a different speed or format. A UART carries no clock: each side times the bits with its own speed, so the receiver cuts them in the wrong place and builds characters that nobody sent. Check: the baud rate and the format (data bits, parity and stop) at both ends; they have to be the same.",
    },
    "uart-overrun": {
        "es": "Llegaron bytes por la UART más rápido de lo que el programa los leyó. El búfer de recepción es pequeño: cuando se llena, lo que sigue llegando se pierde (desbordamiento, overrun). El cable y la velocidad están bien. Revisar: si el programa pasa mucho tiempo en esperas o en otro trabajo entre una lectura y la siguiente, y si conviene leer más seguido o recibir por interrupción con un búfer más grande.",
        "en": "Bytes came in over the UART faster than the program read them. The receive buffer is small: once it is full, whatever arrives next is lost (an overrun). The wire and the speed are fine. Check: whether the program spends a long time waiting or doing other work between one read and the next, and whether it should read more often or receive by interrupt into a larger buffer.",
    },
    "uart-tx-tx": {
        "es": "El cable une dos pines con la misma función: la salida TX de un lado con la TX del otro, o RX con RX. TX es por donde cada placa habla y RX por donde escucha; unidos así, lo que una dice no llega a la entrada de la otra. Revisar: que los cables vayan cruzados, TX de cada lado con RX del otro, y que las dos placas compartan GND.",
        "en": "The wire joins two pins with the same job: the TX output of one side with the TX of the other, or RX with RX. TX is where each board talks and RX is where it listens; joined like this, what one says never gets to the input of the other. Check: that the wires cross, the TX of each side to the RX of the other, and that both boards share GND.",
    },
    "i2c-nack-boot": {
        "es": "El programa le habló al chip por I2C cuando todavía estaba arrancando, después de encenderlo o de reiniciarlo. Mientras arranca no reconoce su dirección, y el maestro recibe un NACK; un rato después sí contesta, así que la dirección y el cableado están bien. Revisar: el tiempo de arranque que indica la hoja de datos, si el programa espera ese tiempo antes de la primera transacción, y si reintenta cuando recibe un NACK.",
        "en": "The program spoke to the chip over I2C while it was still starting, after power-on or a reset. While it starts it does not acknowledge its address, and the master gets a NACK; a moment later it does answer, so the address and the wiring are fine. Check: the start-up time in the data sheet, whether the program waits that long before the first transaction, and whether it tries again after a NACK.",
    },
    "motor-standby": {
        "es": "El motor CC se maneja con un driver TB6612FNG, y ese driver está en reposo (standby) porque su pin STBY está en bajo o sin conectar. En reposo el driver apaga sus salidas: aunque el programa pida un sentido y una velocidad, al motor no le llega corriente. Revisar: a qué pin de la placa va STBY, si el programa lo configura como salida, y si lo deja en alto antes de mover el motor.",
        "en": "The DC motor is driven by a TB6612FNG driver, and that driver is in standby because its STBY pin is low or not connected. In standby the driver turns its outputs off: even if the program asks for a direction and a speed, no current gets to the motor. Check: which board pin STBY goes to, whether the program sets it as an output, and whether it leaves it high before moving the motor.",
    },
    "motor-no-pwm": {
        "es": "El driver TB6612FNG del motor CC recibe el sentido de giro por AIN1 y AIN2, pero el programa nunca maneja su entrada PWMA. Esa señal PWM decide cuánta potencia pasa al motor: sin ella el sentido está elegido y la potencia es cero. Revisar: que PWMA vaya a un pin de la placa capaz de dar PWM, que el programa lo configure como salida, y que le dé un ciclo de trabajo mayor que cero.",
        "en": "The TB6612FNG driver of the DC motor gets the direction on AIN1 and AIN2, but the program never drives its PWMA input. That PWM signal decides how much power goes to the motor: without it the direction is chosen and the power is zero. Check: that PWMA goes to a board pin that can give PWM, that the program sets it as an output, and that it gives it a duty cycle above zero.",
    },
    "rf-below-sensitivity": {
        "es": "La señal de radio llega más débil que la sensibilidad del receptor, que es lo mínimo que puede distinguir del ruido: el margen del enlace es negativo. La distancia y los obstáculos la atenúan, y por eso las tramas se pierden sin que haya un error en el programa. Revisar: la distancia, lo que hay entre los nodos, la antena y la potencia, y si un modo de radio más lento, que tiene mejor sensibilidad, alcanza.",
        "en": "The radio signal arrives weaker than the receiver's sensitivity, the least it can tell apart from noise: the margin of the link is negative. Distance and obstacles weaken it, so frames are lost without any mistake in the program. Check: the distance, what stands between the nodes, the antenna and the power, and whether a slower radio mode, which has a better sensitivity, is enough.",
    },
    "rf-collision": {
        "es": "Dos nodos transmiten al mismo tiempo en el mismo canal y sus tramas chocan (colisión) en el receptor, que no puede separar una de otra y pierde las dos o una de ellas. No es un problema de alcance: pasa también con buena señal, y más cuanto más seguido se transmite. Revisar: cada cuánto envía cada nodo, si envían a la vez, y si conviene enviar menos, en momentos al azar, por turnos o escuchando el canal antes.",
        "en": "Two nodes transmit at the same time on the same channel and their frames collide at the receiver, which cannot tell one from the other and loses one or both. It is not a range problem: it happens with a strong signal too, and more often the more they transmit. Check: how often each node sends, whether they send at once, and whether to send less, at random moments, in turns or after listening to the channel.",
    },
    "rf-channel-mismatch": {
        "es": "Los dos nodos tienen la radio en canales distintos. Cada canal es otra frecuencia y una radio solo recibe en la que está sintonizada, así que no se oyen aunque estén al lado. Revisar: el canal de cada nodo; tiene que ser el mismo. Si uno está conectado a una red Wi-Fi, usa el canal de esa red.",
        "en": "The two nodes have their radio on different channels. Each channel is another frequency and a radio only receives on the one it is tuned to, so they miss each other even side by side. Check: the channel of each node; it has to be the same. If one is connected to a Wi-Fi network, it uses that network's channel.",
    },
    "payload-too-big": {
        "es": "El mensaje tiene más bytes que el máximo que admite una trama de este enlace, así que la radio lo rechaza y no llega a transmitirse. No depende de la señal ni de la distancia. Revisar: cuántos bytes ocupa el mensaje y cuál es el límite, y si conviene mandar menos datos, un formato más compacto o repartirlos en varias tramas.",
        "en": "The message has more bytes than the maximum that one frame of this link allows, so the radio rejects it and it is never transmitted. It depends neither on the signal nor on the distance. Check: how many bytes the message takes and what the limit is, and whether to send less data, a more compact format, or to split it over several frames.",
    },
}

# The evidence, in words. A key that is not here is dropped.
EVIDENCE: dict[str, dict[str, str]] = {
    "baudA": {"es": "baudios de un extremo", "en": "baud at one end"},
    "formatA": {"es": "formato de ese extremo", "en": "format at that end"},
    "baudB": {"es": "baudios del otro extremo", "en": "baud at the other end"},
    "formatB": {"es": "formato del otro extremo", "en": "format at the other end"},
    "bytesLost": {"es": "bytes perdidos", "en": "bytes lost"},
    "address": {"es": "dirección I2C", "en": "I2C address"},
    "nacks": {"es": "intentos sin respuesta", "en": "tries without an answer"},
    "atMs": {"es": "primer intento sin respuesta, en ms", "en": "first try without an answer, in ms"},
    "answeredAgainMs": {"es": "volvió a contestar, en ms", "en": "answered again, in ms"},
    "lastBeforeMs": {"es": "última respuesta anterior, en ms", "en": "last answer before that, in ms"},
    "lost": {"es": "tramas perdidas", "en": "frames lost"},
    "frames": {"es": "tramas enviadas", "en": "frames sent"},
    "marginDb": {"es": "margen del enlace, en dB", "en": "margin of the link, in dB"},
    "rssiDbm": {"es": "señal recibida, en dBm", "en": "received signal, in dBm"},
    "collisions": {"es": "tramas que chocaron", "en": "frames that collided"},
    "percent": {"es": "porcentaje", "en": "percent"},
    "channelA": {"es": "canal de un nodo", "en": "channel of one node"},
    "channelB": {"es": "canal del otro nodo", "en": "channel of the other node"},
    "bytes": {"es": "bytes del mensaje", "en": "bytes in the message"},
    "maxBytes": {"es": "máximo de bytes por trama", "en": "most bytes per frame"},
}
WORDS = {
    "es": {"measured": "Medido", "names": "Nombres que les puso el estudiante"},
    "en": {"measured": "Measured", "names": "Names the student gave them"},
}
FINDING = re.compile(r"\d+\. ([a-z0-9-]+)((?: \S+)*)")
FACT = re.compile(r"(\w+)=(-?\d+(?:\.\d+)?|0x[0-9A-F]{2}|[5-9][NEO][12](?:\.5)?)")
NAMES = re.compile(r"   names given by the student: (.+)")
MAX_FINDINGS, MAX_NAMES, MAX_NAME = 6, 4, 40


def _names(line: str) -> list[str]:
    """The quoted names of a line, each one through `sanitise`; an unreadable line has none."""
    try:
        names = json.loads(f"[{line}]")
    except ValueError:
        return []
    clean = [guard.sanitise(" ".join(n.split()), MAX_NAME) for n in names if isinstance(n, str)]
    return [n for n in clean if n and not n.startswith("[line removed")][:MAX_NAMES]


def explain(text: str, locale: str) -> str:
    """The page's codes and numbers, with their explanation in the student's language; "" if none is known."""
    words = WORDS[locale]
    out: list[str] = []
    found, known = 0, False
    for line in text.split("\n"):
        if m := FINDING.fullmatch(line):
            known = m.group(1) in EXPLANATIONS and found < MAX_FINDINGS
            if not known:
                continue
            found += 1
            out.append(f"{found}. {EXPLANATIONS[m.group(1)][locale]}")
            facts = [f for f in (FACT.fullmatch(part) for part in m.group(2).split()) if f and f.group(1) in EVIDENCE]
            if facts:
                out.append(f"   {words['measured']}: " + "; ".join(f"{EVIDENCE[f.group(1)][locale]}: {f.group(2)}" for f in facts))
        elif (m := NAMES.fullmatch(line)) and known:
            # One line of names per finding.
            known = False
            if names := _names(m.group(1)):
                out.append(f"   {words['names']}: " + ", ".join(json.dumps(n, ensure_ascii=False) for n in names))
    return "\n".join(out)
