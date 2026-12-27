# KiCad tutorial screenshot checklist (v8)

> **The thirty are here.** They are KiCad 10.0.8's own windows on the projects of the sixteen tutorials
> (`packs/courses/pcb-v12/kicad/tutorials`), taken by `make handbook-figures` in a container without network.
> A comparison puts two windows side by side; nothing is painted over them. The rest of this page is the
> original checklist, useful for a student who takes their own.

The project uses a conditional LaTeX figure slot: paste a PNG with the exact filename into `assets/kicad_tutorials/`, and compile. The placeholder will automatically change to the real screenshot. Do not modify the `figure` caption or label.

## Screenshot file manifest

| Tutorial module | Required PNG filename |
|---|---|
| `02_hierarchical_schematic.tex` | `hierarchy_root.png` |
| `02_hierarchical_schematic.tex` | `hierarchy_pins.png` |
| `14_rf_50ohm_launch.tex` | `rf50_geometry.png` |
| `14_rf_50ohm_launch.tex` | `rf50_launch.png` |
| `07_thermal_via_assembly.tex` | `thermal_via_array.png` |
| `14_usb_diffpair.tex` | `usb_tuning_profile.png` |
| `14_usb_diffpair.tex` | `usb_pair_routed.png` |
| `12_buck_placement_route.tex` | `buck_revA_revB.png` |
| `10_gerber_release.tex` | `gerber_plot_dialog.png` |
| `10_gerber_release.tex` | `gerbview_inspection.png` |
| `13_analog_adc_routing.tex` | `adc_filter_layout.png` |
| `08_i2c_protection_placement.tex` | `i2c_schematic.png` |
| `08_i2c_protection_placement.tex` | `i2c_esd_layout.png` |
| `03_custom_libraries_footprints.tex` | `custom_qfn_footprint.png` |
| `03_custom_libraries_footprints.tex` | `custom_library_tables.png` |
| `09_drc_rules_walkthrough.tex` | `drc_custom_rule.png` |
| `09_drc_rules_walkthrough.tex` | `drc_violation.png` |
| `06_ground_power_zones.tex` | `ground_power_zones.png` |
| `06_ground_power_zones.tex` | `ground_return_comparison.png` |
| `04_stackup_construction.tex` | `stackup_physical.png` |

## Screenshot capture guidance

- Capture real KiCad 10 UI in English at 100–150% scaling, ideally 1600 pixels or more horizontally.
- Include relevant menubar/dialog titles and visible board layers, rules, nets or annotations. Avoid desktop private information and irrelevant app chrome.
- Prefer PNG and crop to the functional interface without making text unreadable.
- Confirm the screenshot reflects the same project, version, and numerical assumptions explained in its tutorial.
- Do not use a mocked screenshot as evidence of a successful KiCad DRC run or of fabricated hardware.
- References: https://docs.kicad.org/10.0/en/pcbnew/pcbnew.html ; https://docs.kicad.org/10.0/en/eeschema/eeschema.html ; https://docs.kicad.org/10.0/en/getting_started_in_kicad/getting_started_in_kicad.html

## v9 screenshot additions: communications, ADC and rechargeable power

The following are extra \emph{real KiCad screenshot} names. Do not supply synthetic UI images or claim electrical verification from a drawing alone.

| Tutorial module | Required PNG filename | Required content |
|---|---|---|
| `07_rechargeable_battery_mcp73831_tlv755.tex` | `v9_battery_schematic.png` | MCP73831, exact TLV75533P, 1S protected battery, USB Type-C CC, disconnect, power nets |
| same | `v9_battery_layout.png` | USB/charger/LDO/cap placement, thermals and connector orientation |
| same | `v9_battery_drc.png` | Actual ERC/DRC state from same revision |
| `08_serial_link_distance_routing.tex` | `v9_i2c_distance_schematic.png` | Local and long-line I2C budgets, bus capacitance and Rp calculation |
| same | `v9_rs485_schematic.png` | Real transceiver MPN, A/B end termination, protection and DE/RE |
| same | `v9_rs485_layout.png` | Connector edge, TVS, transceiver, copper reference and end terminator |
| `13_adc_noise_qualification.tex` | `v9_adc_schematic_noise.png` | ADC reference, analog filter, signal naming and numerical budget |
| same | `v9_adc_layout_comparison.png` | Two checked KiCad design revisions, routing and return-plane comparison |
| `13_integrated_sensor_node_power_bus_adc.tex` | `v9_integrated_hierarchy.png` | Four KiCad sheets, port names and ERC state |
| same | `v9_integrated_layout.png` | Full layout with charger, ADC, RS485, return paths and DRC state |

The v9 module collection adds **10 screenshot slots**, for **30 total** conditional screenshots (including v8). In the absence of real KiCad CAD files and installed GUI screenshots the LaTeX intentionally displays captioned placeholders. The TikZ \emph{functional diagrams} are illustrative drawings, not representations of fabricated boards.
