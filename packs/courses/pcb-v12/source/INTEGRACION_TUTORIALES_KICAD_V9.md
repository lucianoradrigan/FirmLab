# v9 — Guided KiCad practical modules: Serial, ADC, Li-ion Charging and LDOs

## Scope

This is an incremental extension of v8, with all original chapters, styles and v8 tutorials retained. The handbook remains in English for consistent academic presentation. No new LaTeX packages were added. The new teaching blocks have objectives, ordered KiCad steps, calculations, real-screenshot placeholders, measurement plans, common mistakes and evidence requirements.

## Additions by host file

| Host | New included module | Main new topics |
|---|---|---|
| `chapters/07_power_thermal.tex` | `chapters/tutorials/07_rechargeable_battery_mcp73831_tlv755.tex` | MCP73831 charge-current resistor; USB-C 5 V sink; protected 1S battery; TLV75533P dropout, dissipation and stability; optional MCP1700; MCP73871 power path |
| `chapters/08_interfaces_emc.tex` | `chapters/tutorials/08_serial_link_distance_routing.tex` | I2C pull-ups and bus capacitance; UART voltage/cable caveats; RS-485 end termination, bias, physical cable, layout and tests |
| `chapters/13_capstone.tex` | `chapters/tutorials/13_adc_noise_qualification.tex` | ADC RC/anti-alias bandwidth, acquisition settling, ground-reference noise and comparative layouts |
| `chapters/13_capstone.tex` | `chapters/tutorials/13_integrated_sensor_node_power_bus_adc.tex` | Integrated four-sheet KiCad challenge and manufacturing-release evidence |

Supplemented `appendices/E_references.tex` with component/measurement sources, `appendices/H_kicad_capture_protocol.tex` with updated screenshot count, and `assets/kicad_tutorials/README.md` with all 10 new names. The main LaTeX file and `handbook.sty` are unchanged.

## What the examples *do not* imply

1. MCP73831 is a **charger**, not a full system load-sharing IC. The simple baseline requires load disconnect during charging. For simultaneous operation use a verified power-path architecture, e.g. MCP73871.
2. A 3.3-V TLV755P or MCP1700 **does not guarantee** 3.3 V for the entire voltage range of a single Li-ion cell. Dropout, load current, temperature and battery protection must be included.
3. The I2C 6-m **no-solution** exercise depends on assumed 50 pF/m, 100 pF fixed, 3 mA sink and 300-ns rise budget. It is a constraint demonstration, not a standard maximum length.
4. The RS-485 100-m cable is a **calculation scenario**; no physical data link is included, and a given length/bitrate is not guaranteed.
5. The ADC example uses a **generic** 12-bit ADC acquisition model. Students must use the selected converter/MCU-specific data.
6. No fabricated screenshots, KiCad project files, lab measurements, RF claims, or physical safety approvals are presented.

## Calculation files and reproducibility

- `examples/calculators/serial_adc_battery_v9.py` prints all chapter example budgets.
- `examples/calculators/test_serial_adc_battery_v9.py` checks basic I2C, ADC and charger/LDO calculations.
- `examples/lab_templates/v9_serial_cable_worksheet.csv`, `v9_power_test_record.csv`, and `v9_adc_noise_record.csv` are **blank/illustrative** records, not measurements.

Run `cd examples/calculators && python3 -m unittest test_serial_adc_battery_v9.py`.

## Figure capture protocol

10 new conditional screenshot slots are listed in `assets/kicad_tutorials/README.md`; the existing 20 remain. Add actual KiCad 10 PNG screenshots with the indicated names to replace the placeholders automatically. Original TikZ functional diagrams are schematic educational illustrations, not photos or actual PCB evidence.

## Validation

- `latexmk -pdf -interaction=nonstopmode -halt-on-error main.tex` from the archive root.
- Verify `.kicad_pro/.kicad_sch/.kicad_pcb` and any actual on-board measurements separately when projects and hardware are built.
- Recheck exact component datasheet suffix, charge current limits, protected battery pack, connector pinout and regulatory/safety requirements before manufacturing.

## Key official references

- TI TLV755P: https://www.ti.com/lit/ds/symlink/tlv755p.pdf
- Microchip MCP73831: https://www.microchip.com/en-us/product/MCP73831
- Microchip MCP1700: https://www.microchip.com/en-us/product/MCP1700
- Microchip MCP73871: https://www.microchip.com/en-us/product/MCP73871
- Microchip USB Type-C AN1953: https://www.microchip.com/content/dam/mchp/documents/OTH/ApplicationNotes/ApplicationNotes/00001953A.pdf
- Renesas RS-485 guide: https://www.renesas.com/en/document/tcb/rs-485-design-tips-tutorial
- Microchip ADC sampling: https://onlinedocs.microchip.com/oxy/GUID-A299F4E7-F38C-4DF5-96C0-A87B9F519156-en-US-4/GUID-453EFDD7-7AC4-4A86-8D6F-B1587249F23B.html
- KiCad 10: https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html
