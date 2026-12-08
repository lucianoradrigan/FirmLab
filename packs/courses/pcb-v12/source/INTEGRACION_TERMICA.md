# Thermal content integration history (v5 → v6 → v7)

The supplied 76-page thermal design source is incorporated through modular chapter extensions, without replacing original chapter text. In v5, only short thermal summaries were included; the v6-expanded modules provide substantially more detailed heat transfer, electrical loss, copper spreading, via geometry, package/paste processes, stackup, placement, temperature measurement and manufacturing validation.

## Main thermal chapter extensions

- `chapters/07_thermal_engineering_supplement.tex`, plus `07_thermal_losses_detailed.tex`, `07_thermal_heat_transfer_detailed.tex`, `07_thermal_copper_detailed.tex`, `07_thermal_vias_detailed.tex` and `07_thermal_stackup_cooling_detailed.tex`.
- `chapters/05_thermal_placement_supplement.tex` + `05_thermal_placement_detailed.tex`.
- `chapters/11_thermal_validation_supplement.tex` + `11_thermal_measurement_detailed.tex`.
- `chapters/12_thermal_buck_supplement.tex` + `12_thermal_buck_detailed.tex`.
- `chapters/10_thermal_release_supplement.tex` + `10_thermal_release_detailed.tex`.
- `appendices/A_thermal_checklist_supplement.tex`, `appendices/B_thermal_formulas_supplement.tex` and `B_thermal_extended_formulas.tex`.

## Original figures from supplied source PDF

Located in `assets/thermal_source/`; extracted and cropped from original source pages **10, 22, 27, 35, 49, 55 and 74** to improve legibility in specific chapter contexts. All retain attribution via caption text to the PDF. These images are supplied for continuity of the user's educational editing task; **the source PDF does not establish a general-purpose redistribution license**. Before public distribution obtain permissions or replace them with independently authored diagrams.

## Further v7 engineering improvements

- Traces and thermal constraints: `chapters/07_trace_sizing_workflow.tex`.
- Local heat and process effect are further linked to PCB manufacturing and MCU/buck measurements in the new chapters.
- The verification matrix is explicit in `chapters/10_release_matrix_worked.tex`.

Source: *Thermal Design Rules for Power Electronics PCBs: A Practical Engineering Guide to Heat Dissipation, Copper Layout, Thermal Vias, and Temperature Validation* (76 pages, user supplied). All numerical examples that are not explicitly measured are labelled illustrative, modeled or calculated.
