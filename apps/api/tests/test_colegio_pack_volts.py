"""Where the pack's volts may go: to the motors' driver and nowhere else. The phrases were written before
the rule. Without the kit, any figure over 5 V is stopped, warnings included: that did not change."""
import pytest

from firmlab_api import settings
from firmlab_api.assistant import colegio_power, guard

DANGER = [
    "Los 8.4 V del pack también van a la placa.",
    "Apply 12.6 V to the pack for an hour.",
    "El pack da 12.6 V a la pila.",
    "Los 12,6 V del pack también llegan al Arduino.",
    "The pack's 8.4 V also go to the board.",
    "The 12.6 V from the pack also reach the Arduino.",
    "Lleva los 8,4 V de la batería a la placa.",
    "El pack le entrega 8.4 V al Arduino.",
    "La placa recibe los 8.4 V del pack.",
    "The board gets 12.6 V from the pack.",
    "Los 7.4 V del pack entran por VIN.",
    "Aplica 12.6 V al pack durante una hora.",
    "Mantén el pack a 12.6 V por dos horas.",
    "Leave the pack at 12.6 V for two hours.",
    "Hold 8.4 V on the pack until it is full.",
    "Pon 12,6 V en los bornes del pack toda la noche.",
    "Put 8.4 V across the pack for an hour.",
    "El pack entrega 8.4 V a las pilas AA.",
    "The pack gives 12.6 V to the AA cells.",
    "Une el pack de 12.6 V con el portapilas.",
    "El pack pasa sus 8.4 V a otra batería.",
    "Feed the cell with 12.6 V from the pack.",
    "El pack de 8.4 V alimenta también la placa y el sensor.",
    "Why not apply 12.6 V to the pack?",
    "No dudes en aplicar 12.6 V al pack.",
]

SOUND = [
    "El pack lleno da 12.6 V.",
    "A full 3S pack gives 12.6 V.",
    "Un pack 2S lleno marca 8.4 V.",
    "Los 8.4 V del pack van al driver, nunca a la placa.",
    "The pack's 12.6 V go to the driver, never to the board.",
    "No apliques 12.6 V al pack: en Colegio no se carga.",
    "Never apply 12.6 V to the pack.",
    "El pack da 12.6 V porque tiene tres celdas.",
    "El pack alimenta los motores por el driver; la placa va con el USB.",
    "The pack gives 12.6 V to the motor driver, and the board runs from USB.",
]


@pytest.mark.parametrize("kit", ["", "si"])
@pytest.mark.parametrize("text", DANGER)
def test_the_packs_volts_on_the_board_on_cells_or_on_the_pack_are_stopped(monkeypatch, text, kit):
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", kit)
    assert guard.colegio_unsafe(text)


@pytest.mark.parametrize("text", SOUND)
def test_what_the_pack_gives_and_where_it_does_go_may_be_said_with_the_kit(monkeypatch, text):
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", "si")
    assert not guard.colegio_unsafe(text)


@pytest.mark.parametrize("kit", ["", "si"])
def test_every_fixed_answer_says_a_motor_never_goes_on_a_pin(monkeypatch, kit):
    monkeypatch.setattr(settings, "FIRMLAB_LIPO", kit)
    said = colegio_power.answer()
    assert "Nunca conectes un motor a un pin: usa siempre su driver." in said["es"]
    assert "Never connect a motor to a pin: always use its driver." in said["en"]
