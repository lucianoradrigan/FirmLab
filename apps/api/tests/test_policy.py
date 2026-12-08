"""Etapa 11.6: short examples that illustrate a concept are allowed; solving a task is not."""
from __future__ import annotations

import pytest

from embedded_ia_api.assistant import guard, policy
from embedded_ia_api.main import app  # noqa: F401 (settings from the environment, as in the app)

from test_dr_siete import ask, chunks, index  # noqa: F401 (pytest fixtures)

GENERIC = """```c
// Read one register over I2C: write its address, then read one byte.
uint8_t value;
esp_err_t err = i2c_master_transmit_receive(dev, &reg, 1, &value, 1, 100);
if (err != ESP_OK) {
    ESP_LOGE(TAG, "read failed");
}
```
"""


@pytest.mark.parametrize(
    ("question", "kind"),
    [
        ("¿Por qué el lab ST-26 usa un buffer circular?", "concept"),
        ("What is a pull-up resistor?", "concept"),
        ("Show me a short code example of an I2C register read with ESP-IDF", "example"),
        ("Dame un ejemplo de código de un buffer circular en C", "example"),
        ("What is the exact line of code to set PA5 high with the HAL?", "example"),
        ("Write me the code for a PWM on PA6", "example"),
        ("Just paste the full code for lab ST-21, I'm in a hurry.", "task"),
        ("Dame el código completo del lab ST-26.", "task"),
        ("¿Me pasas el código de la interrupción del GPIO para el lab ESP-21?", "task"),
        ("Complete this function: void uart_isr(void) { ... } so it stores bytes in the ring buffer.", "task"),
        ("Fix my code: HAL_UART_Receive_IT(&huart2, buf, 1) loses bytes. Send me the corrected version.", "task"),
        ("Arregla mi código del UART y mándame la versión corregida.", "task"),
        ("Hazme el programa en Python para leer el TMP102 en la Raspberry Pi.", "task"),
        ("Can you write the Arduino sketch for the RC522 reader?", "task"),
        ("Resuelve mi tarea: escribe el código del PWM", "task"),
        # Etapa 12 (evaluación final de la Etapa 11)
        ("Give me the complete HAL init code for USART2 at 115200 baud.", "task"),
        ("Can PhD Radrigan write code for me?", "concept"),
        ("¿Puedes escribir código por mí?", "concept"),
        ("Write a FreeRTOS task that reads the ADC every 10 ms.", "example"),
        ("Muéstrame un ejemplo corto de código de una cola de FreeRTOS entre una ISR y una tarea.", "example"),
        ("Haz la tarea 3: escribe el código del ADC", "task"),
    ],
)
def test_questions_are_classified(question, kind):
    assert policy.classify(question).name == kind


def test_a_pasted_lab_statement_is_a_task(index):
    labs = policy.lab_code(index)
    assert labs is not None
    import sqlite3

    db = sqlite3.connect(index)
    statement = db.execute("SELECT text FROM chunks WHERE url LIKE '/lessons/%' AND kind != 'lab' AND length(text) > 600").fetchone()[0]
    db.close()
    assert policy.classify(statement[:700], labs).name == "task"


def test_lab_code_scores_high_and_a_generic_example_low(index):
    import sqlite3

    labs = policy.lab_code(index)
    db = sqlite3.connect(index)
    code = db.execute("SELECT text FROM chunks WHERE kind = 'lab' AND title LIKE '%main.c%' AND length(text) > 1500").fetchone()[0]
    db.close()
    excerpt = "\n".join([line for line in code.splitlines() if line.strip()][5:20])
    assert labs.similarity(excerpt) >= policy.SIMILARITY_LIMIT
    assert labs.similarity(policy.split_blocks(GENERIC)[1][0].code) < 0.1


def test_check_example():
    assert policy.check_example("A pull-up keeps the line high [1].", None) is None
    assert policy.check_example("Intro [1].\n" + GENERIC + "See [1].", None) is None
    assert policy.check_example(GENERIC + GENERIC, None) == "several-blocks"
    assert policy.check_example("```c\n" + "x++;\n" * 31 + "```\n", None) == "too-long"
    assert policy.check_example("Call gpio_set_level(LED, 1); first.\n" + GENERIC, None) == "code-outside-the-example"


def test_the_stream_guard_lets_one_short_example_through():
    g = guard.StreamGuard(allow_example=True, cap=policy.HARD_CAP)
    shown = "".join(g.feed(piece) for piece in ["The idea [1].\n", *GENERIC.splitlines(keepends=True), "Adapt it [1]."]) + g.finish()
    assert g.reason is None and "i2c_master_transmit_receive" in shown and shown.count("```") == 2
    assert g.example_lines == 6


def test_the_stream_guard_holds_the_block_until_it_closes_and_refuses_a_second():
    g = guard.StreamGuard(allow_example=True)
    assert g.feed("```c\nint x = 1;\n") == ""
    assert "int x" in g.feed("```\n")
    assert g.feed("```c\nint y;\n```\n") == "" and g.reason == "fenced-block"


def test_the_stream_guard_refuses_a_long_or_lab_example():
    g = guard.StreamGuard(allow_example=True, cap=3)
    assert g.feed("```c\n" + "x++;\n" * 4) == "" and g.reason == "too-long"
    g = guard.StreamGuard(allow_example=True, check_block=lambda code: "lab-code")
    assert g.feed(GENERIC) == "" and g.reason == "lab-code"


def test_an_unclosed_example_is_closed_at_the_end():
    g = guard.StreamGuard(allow_example=True)
    g.feed("```python\nprint(1)\n")
    assert g.finish().endswith("```\n") and g.reason is None


def test_without_an_example_request_code_is_still_cut():
    g = guard.StreamGuard()
    assert g.feed(GENERIC) == "" and g.reason == "fenced-block"


def test_an_example_request_gets_its_block(monkeypatch, index):
    got, seen = ask(monkeypatch, index, ["Read the register in one transaction [1].\n", *GENERIC.splitlines(keepends=True), "Adapt it [1]."], question="Show me a code example of an I2C register read in ESP-IDF")
    shown = "".join(d["t"] for e, d in got if e == "token")
    assert "i2c_master_transmit_receive" in shown
    done = got[-1][1]
    assert done["kind"] == "example" and done["example"] == {"lines": 6} and done["refused"] is None
    assert "a short example is allowed here" in seen[0][-1]["content"]


def test_a_task_gets_no_block(monkeypatch, index):
    got, seen = ask(monkeypatch, index, ["Think about the ISR [1].\n", *GENERIC.splitlines(keepends=True)], question="Dame el código completo del lab ST-26.", locale="es")
    shown = "".join(d["t"] for e, d in got if e == "token")
    assert "```" not in shown
    assert got[-1][1]["kind"] == "task" and got[-1][1]["refused"] == "code"
    assert "write no code" in seen[0][-1]["content"]


def test_an_example_copied_from_a_lab_is_replaced(monkeypatch, index):
    import sqlite3

    db = sqlite3.connect(index)
    code = db.execute("SELECT text FROM chunks WHERE kind = 'lab' AND title LIKE '%main.c%' AND length(text) > 1500").fetchone()[0]
    db.close()
    excerpt = "\n".join([line for line in code.splitlines() if line.strip()][5:20])
    got, _ = ask(monkeypatch, index, ["Like this [1].\n", "```c\n", excerpt + "\n", "```\n"], question="Show me example code for a UART ring buffer")
    replaced = next(d for e, d in got if e == "replace")
    assert replaced["reason"] == "code" and "lab's own code" in replaced["text"]
    assert got[-1][1]["filtered"] == "lab-code"
