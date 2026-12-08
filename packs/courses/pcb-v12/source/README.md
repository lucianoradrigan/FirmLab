# PCB Design Engineering Handbook - Editable LaTeX v3

Main file: `main.tex`
Compiler: pdfLaTeX

This revision preserves all content from v2 and adds detailed material rather than replacing or shortening existing sections.

New material includes:
- expanded production readiness and prototype-to-production validation;
- detailed DFM, DFA, and DFT reviews;
- release baselines, version-control tags, and retest scope;
- expanded bring-up, oscilloscope/logic-analyzer measurement discipline, isolation, and errata logging;
- structured peer-review inputs and review passes for the capstone;
- detailed RF connector-launch behavior, return-current continuity, planar-line tradeoffs, RF fabrication effects, VNA reference planes, Touchstone usage, and an RF verification plan;
- Chapter 16: a detailed fifteen-mode pre-fabrication review;
- Appendix G: printable review, bring-up, errata, release-manifest, and RF-correlation records.

The Guided Lab remains as a fixed-layout PDF appendix (`lab_pages.pdf`); the handbook body is native LaTeX.


## KiCad 10 expansion (v4)

The KiCad sections were expanded using the official KiCad Learning Resources page and KiCad 10.0 documentation. Added topics include project-file anatomy and backups, project-local libraries and `${KIPRJMOD}`, symbol-field/ERC discipline, F8 schematic-to-PCB synchronization, interactive-router modes, manufacturing-output inspection, integrated simulation awareness, rule hierarchy, rule areas, KiCad 10 tuning profiles, `kicad-cli`, and jobsets. Existing handbook content was retained.


## Incremental thermal-design integration (v5)

Additional original LaTeX content is included via `\input{}` at the end of the existing files (no changes to `main.tex`, `handbook.sty` or existing chapter paragraphs/figures):

- Ch. 5: thermal coupling, component spacing and airflow.
- Ch. 7: loss budgets, heat-flow model, semiconductor thermal metrics, copper/EMI, thermal vias and stackup.
- Ch. 10: fabrication, assembly and validation evidence for thermal release.
- Ch. 11: thermal measurement, emissivity, junction estimation and test protocol.
- Ch. 12: optional, explicitly illustrative 120 W four-layer thermal scaling exercise; the original two-layer Project 2 is unchanged.
- Appendices A and B: additional thermal checks and quick-reference formulas.
- Appendix E: attribution to the supplied external 76-page thermal guide.

All new content lives in seven separate `*_thermal_*supplement.tex` files (including `05_thermal_placement_supplement.tex`). Compile `main.tex` with pdfLaTeX. See `INTEGRACION_TERMICA.md` for the detailed change map.


## Thermal expansion with original visual diagrams (v6)

This revision responds to feedback that v5 condensed the source material too heavily.
The thermal additions now develop the detailed engineering content alongside **selected
original images extracted directly from the instructor-provided PDF**, with attribution
in the relevant figure captions. Images are separated into readable cropped detail panels
where the PDF packed multiple comparisons into one image.

The original `main.tex`, `handbook.sty`, pre-existing chapter narrative and previous diagrams
remain intact. All new discussions are in independent `*_detailed.tex` files that are
called by minimal extra `\input{...}` lines inside v5 supplement files.

Topics covered in greater detail: conduction/switching/magnetic losses, temperature
feedback, convection/radiation and parallel heat paths, junction/case/board thermal
metrics, copper spreading versus EMI, via barrel and via-in-pad details, multilayer
stackup, cooling packages and TIMs, placement coupling, experimental thermography,
firmware thermal protection, and production qualification.

The supplied source PDF does not state a redistribution license. These images are
included for use within the instructor-provided handbook; confirm permission from
the rights holder before public or commercial redistribution.

See `INTEGRACION_TERMICA_V6.md` for the source-page and file-level map.


## v7 engineering-depth expansion
Original chapter hierarchy remains intact; additional self-contained `.tex` modules deepen safety, copper sizing, bus electrical design, return paths, footprint and manufacturing checks, buck pre-design, precision analog, RF/S-parameters, diagnostics and reproducible lab evidence. Existing v6 thermal figure modules and source attribution are retained. See `PLAN_MEJORAS_V7.md` and `examples/README.md`.

Plots and `.s2p` files in `examples/rf/` are *analytic model outputs only*. The package has blank templates but does not claim to include completed student KiCad projects or actual test data.

The PDF now uses **11 pt** body text (same color scheme and fonts); `handbook.sty` has a larger header height to prevent clipping. The original eight-page lab imaging annex is preserved, accompanied by native editable lab instructions before it.

## v9: physical communication links, ADC noise, battery charging and regulated power

The v8 project is preserved. Four new KiCad mini-tutorials are added as self-contained files under `chapters/tutorials/`, included at the ends of Chapters 7, 8 and 13:

- `07_rechargeable_battery_mcp73831_tlv755.tex`: MCP73831 single-cell charger, TLV755P regulator, optional MCP1700 LDO comparison, Type-C 5V sink role, Li-ion design restrictions, no-load-sharing limitation, practical layout and testing.
- `08_serial_link_distance_routing.tex`: I2C pull-up and bus-capacitance vs. cable length, UART short interconnects, RS-485 external link with terminations, bias and error-test procedure.
- `13_adc_noise_qualification.tex`: RC and anti-aliasing, sample-and-hold settling, ADC reference routing, two board revisions and reproducible measurements.
- `13_integrated_sensor_node_power_bus_adc.tex`: four-sheet end-to-end design review connecting power, ADC and serial interface.

Adds 10 labeled KiCad screenshot slots (30 in total including v8), three blank laboratory CSVs and a standard-library-only calculator with unit tests in `examples/calculators/`. All equations are conditional engineering models; sample values are explicitly illustrative and not measured hardware results. The project does not claim to contain finished `.kicad_sch` or `.kicad_pcb` designs for these new exercises.

For the integration, file-level locations and validation instructions, see `INTEGRACION_TUTORIALES_KICAD_V9.md`.

## v10: worked ESP32-S3 four-layer project
Added Chapter 17, `chapters/17_esp32_sensor_node_worked.tex`, before the appendices; preserved all v9 chapters and the existing Guided Lab A. The chapter includes original instructional diagrams, pin map, electrical design estimates, KiCad workflow, external reference links, and release/bring-up gates. Added editable CSV templates under `examples/esp32_worked/`. No complete new KiCad board or hardware verification is claimed. External repositories are linked, not bundled; third-party images are not reproduced. Main file remains `main.tex`, pdfLaTeX.

## v12: expanded Appendix H
Fourteen guided stages, five clearly labelled reconstructed reference views, and a capture log for all 30 existing screenshot slots. No real KiCad project or validation evidence was created by this revision.
