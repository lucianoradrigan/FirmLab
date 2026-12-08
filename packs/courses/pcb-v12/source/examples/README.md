# Accompanying engineering examples (v7)

These are **educational models, blank lab records, and reproducibility aids**, not records from a fabricated product.

- `calculators/pcb_sizing.py`: self-contained first-order PCB width, I2C pull-up and reflection calculations. Does **not** compute an IPC-2152 thermal current rating.
- `rf/make_rf_examples.py`: produces idealized microstrip width sweep and analytical 2-port `s2p` files; requires numpy/matplotlib. The two .s2p files shipped here are theoretical model outputs, never VNA measurements.
- `lab_templates/*.csv` and `release_record.md`: **blank** editable templates to populate with real student design and test results.

**Not supplied:** completed student KiCad schematics/boards, PCB fabrication Gerbers, oscilloscope evidence, real thermal measurements or calibrated VNA data. To satisfy the full lab reproducibility objective, create those objects in KiCad from the assignments and measurements.
