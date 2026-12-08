# PCB Design Engineering Handbook — v8 KiCad Guided Tutorial Expansion

## Scope and baseline

- Base: `PCB_Design_Handbook_LR_v7_Overleaf.zip`, 120-page edition.
- Output: LaTeX handbook expanded with **12 guided KiCad 10 mini-tutorials** and **20 conditional screenshot slots**.
- Original handbook class, typography, `handbook.sty`, technical sections, illustrations and legacy labs are retained.
- All examples are educational; no fabricated measurements, unsupported compliance claims or fake KiCad screenshots were added.
- KiCad command paths, editor names and default shortcuts were cross-checked against the official KiCad 10.0 manuals. Interface labels can differ by localization or minor version.

## Added tutorials and placement

| Host chapter | New module | Engineering task |
|---|---|---|
| `02_first_pcb_kicad.tex` | `02_hierarchical_schematic.tex` | Three-sheet sensor-node schematic and ERC/F8 synchronization |
| `03_datasheets_footprints.tex` | `03_custom_libraries_footprints.tex` | Portable custom symbol / QFN footprint / pin mapping |
| `04_anatomy_manufacturing.tex` | `04_stackup_construction.tex` | Fabricator-based four-layer stackup in Board Setup |
| `06_routing_return.tex` | `06_ground_power_zones.tex` | GND plane, power zones, return-path comparison |
| `07_power_thermal.tex` | `07_thermal_via_assembly.tex` | Thermal-barrel estimate, via array and assembly requirements |
| `08_interfaces_emc.tex` | `08_i2c_protection_placement.tex` | I2C pull-up calculation, TVS at connector and layout |
| `09_kicad_rules.tex` | `09_drc_rules_walkthrough.tex` | Net classes, enforceable custom width rule, deliberate DRC violation |
| `10_verification_outputs.tex` | `10_gerber_release.tex` | Gerber + drill + BOM + PnP + GerbView inspection |
| `12_buck_case.tex` | `12_buck_placement_route.tex` | Buck rev A/B, hot-loop area, switch node, feedback and safety |
| `13_capstone.tex` | `13_analog_adc_routing.tex` | RC filter, ADC source impedance and reference return |
| `14_highspeed_rf.tex` | `14_usb_diffpair.tex` | USB differential tuning profile, routing and skew review |
| `14_highspeed_rf.tex` | `14_rf_50ohm_launch.tex` | 50-ohm microstrip, SMA launch and RF validation plan |

## Source integration

- `main.tex`: one `\input{chapters/tutorials/_tutorial_format}` near the start, one `\input{appendices/H_kicad_capture_protocol}` following existing appendices.
- Host chapter files listed above: one or two `\input{chapters/tutorials/...}` directives appended after the original contents.
- New files: `chapters/tutorials/*.tex` (12 tutorials + shared presentation macros), `appendices/H_kicad_capture_protocol.tex`, and `assets/kicad_tutorials/README.md`.
- `handbook.sty`: **unchanged**.

## How the screenshot placeholders work

Each guided tutorial contains literal `\begin{figure}[H] ... \caption{...} \label{...} \end{figure}` structures. The content calls `\KiCadShotSlot{basename}{title}{required evidence}`. In a clean package, each becomes a prominent *Screenshot Placeholder* with a precise capture caption. If a real PNG named `basename.png` is added under `assets/kicad_tutorials/`, LaTeX includes the real file automatically on the next compile, without any source editing. See `assets/kicad_tutorials/README.md` for all 20 filenames.

The placeholders are intentionally not screenshots. A correct visual publication should capture from an actual KiCad project, with the stated settings, nets and component packages; no screenshot is a substitute for released KiCad project files or real measurements.

## Validation results

- Engine: `latexmk -pdf` using pdfLaTeX.
- Output pages: 138 (including the pre-existing scanned/image lab appendix).
- Fatal LaTeX errors: none.
- Undefined cross-references: none.
- Overfull boxes: none at current baseline.
- New dependencies: none.
- KiCad GUI click-by-click execution: not performed (KiCad hardware/project-specific screenshots not supplied; screenshots are correctly marked as future inserts).
- Live hardware, RF/EMC and thermal validation: not performed, and not claimed.

## Official KiCad reference documentation

- https://docs.kicad.org/10.0/en/eeschema/eeschema.html
- https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html
- https://docs.kicad.org/10.0/en/getting_started_in_kicad/getting_started_in_kicad.html
