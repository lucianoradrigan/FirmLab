# UNO-07 – Two boards talk: the Uno and a Raspberry Pi 5

`src/main.cpp` is the Uno, `pi/main.py` the Pi. One message is one line; the Pi never waits longer
than its timeout. The Uno TX (5 V) reaches the Pi RX (3.3 V) through a divider or a level shifter.
Both run in the browser (avr8js and Pyodide) and their bytes cross a modelled line.
