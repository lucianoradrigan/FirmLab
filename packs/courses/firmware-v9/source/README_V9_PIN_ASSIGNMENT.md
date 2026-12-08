# v9 Detailed — pin assignment expansion

Preserves the 205-page Hardware edition and adds platform-specific pin engineering and reassignment exercises within existing labs. Baseline pin configurations remain unchanged by default. The updated Python and ESP-IDF examples use named constants; the ESP ADC example resolves the ADC unit and channel from the configured GPIO. STM32 examples require CubeMX regeneration for alternate-function and analog routing. See `pins/` and the reassignment boxes in `parts/`, `expanded/` and `detailed/`.

Use `lab_projects/10_pin_remap/pin_change_record.csv` to record one signal per row, expanding multi-signal buses as necessary. The supplied rows are planned exercises, not measurement data. Check board revision and available resources before wiring. All alternate assignments are standalone unless explicitly described as integrated.

Validation: LaTeX compiled and representative pages visually inspected. Three modified Python examples passed syntax compilation (no hardware execution). ESP-IDF and STM32 target builds and physical tests of the new assignments have not been performed. Official documentation links are provided in each new platform section.
