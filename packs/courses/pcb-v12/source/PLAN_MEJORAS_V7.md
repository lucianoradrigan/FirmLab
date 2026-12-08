# Plan integral de mejora y estado de ejecución — PCB Design Engineering Handbook v7

**Fecha:** 12 de noviembre de 2026  
**Público:** estudiantes de pregrado avanzado de ingeniería electrónica y telecomunicaciones.  
**Base de trabajo:** versión modular v6 del proyecto en el área de trabajo (94 páginas), construida sobre la v5 auditada (79 páginas).  
**Resultado de esta entrega:** v7 compilada, 120 páginas, LaTeX editable y recursos de cálculo reproducibles.

## Objetivo editorial

Elevar el Handbook desde una guía cualitativa hacia una obra de referencia docente con trazabilidad de hipótesis y limitaciones: **fenómeno físico → ecuación → cálculo con unidades → decisión de layout → variación de fabricación → medición → error frecuente**. No copiar una regla sin justificarla. En particular, no presentar cálculos teóricos ni archivos S-parameter generados como mediciones de equipos reales.

## Método aplicado

1. Conservar los capítulos originales, su orden y estructura modular. Agregar nuevas unidades `.tex` mediante `\input` en secciones pertinentes.
2. Ampliar **cálculos de ingeniería** con datos explícitos, rangos de aplicabilidad y advertencias sobre simplificaciones.
3. Incorporar **gráficos originales verificables** (microstrip y S-parameters analíticos), diagramas TikZ y las figuras térmicas extraídas de la fuente adjunta, con atribución.
4. Revisar **seguridad y procedimiento de medida**, priorizando la conexión de tierra de osciloscopios.
5. Integrar **plantillas de evidencia reproducible**, guía nativa de laboratorio ESP32-S3 e instrucciones que distinguen teoría, simulación y experimento.
6. Realizar compilación `latexmk -pdf` de un proyecto limpio, revisar referencias, avisos y desbordamientos, inspeccionar páginas renderizadas.

## Matriz de las 19 recomendaciones de la auditoría

| ID | Prioridad | Estado en v7 | Archivos y evidencia |
|---:|:---:|---|---|
| 1 | P0 | **Implementado** | `chapters/11_safe_probing_detailed.tex`: tierra de osciloscopio, método de medición, riesgos y dibujo seguro/inseguro |
| 2 | P1 | **Implementado** | `appendices/B_formulas.tex` + `B_worked_formula_notes.tex`: potencia resistiva vs potencia media, régimen de validez |
| 3 | P1 | **Implementado como procedimiento preliminar** | `chapters/07_trace_sizing_workflow.tex`: 1.76 mm calculados por 50 mV, camino de retorno, corrección de resistividad y dependencia de IPC-2152. **No** contiene tablas propietarias IPC |
| 4 | P1 | **Implementado** | `chapters/14_quantitative_design_and_sparameters.tex`: propagación de 100 mm, microstrip, 50 Ω nominal, tolerancias y gráfico reproducible |
| 5 | P1 | **Implementado con datos ilustrativos** | `chapters/08_interface_calculations.tex`: I²C 3.3 V, 100 pF, 2.2 kΩ, CAN 120 Ω por extremo, RS-485 y polarización insuficiente |
| 6 | P1 | **Implementado** | `chapters/06_reference_plane_transitions.tex`: vía de señal y continuidad retorno, GND/GND versus GND/alimentación |
| 7 | P1 | **Implementado** | `chapters/13_analog_precision_method.tex`: resistencia común y errores ADC, muestreo, RC, incertidumbre de adquisición |
| 8 | P1 | **Implementado como precálculo** | `chapters/12_buck_electrical_design_worked.tex`: 24 V a 12 V, 2 A, 400 kHz, 25 µH, corrientes/capacitores y limitaciones de control |
| 9 | P1 | **Implementado parcialmente** | `chapters/11_safe_probing_detailed.tex` da protocolo; **sin mediciones reales** para corroborar técnicas. Dependencia: laboratorio, instrumentos y prototipos |
| 10 | P1 | **Implementado con base ampliada v6** | Módulos `07_thermal_*_detailed.tex`, `11_thermal_measurement_detailed.tex`, `12_thermal_buck_detailed.tex` más esquemas fuente ampliados. Revisar licencia antes de distribución externa |
| 11 | P1 | **Parcial; dependencia externa** | `chapters/02_reproducible_labs.tex`, `chapters/17_lab_a_native_instruction.tex`, `examples/lab_templates/*`: guía nativa y plantillas; **no** hay archivos KiCad de placas terminadas ni datos reales. Se requerirá seleccionar componentes exactos y fabricar/probar diseños |
| 12 | P1 | **Implementado para trazabilidad** | `chapters/10_release_matrix_worked.tex`, fuentes térmicas v6 y registro de lanzamiento; evidencia de producción sigue pendiente del fabricante |
| 13 | P1 | **Implementado como auditoría guiada, no huella validada de producto** | `chapters/03_footprint_audit_worked.tex`, `chapters/04_manufacturing_stackup_detail.tex`: cobre/máscara/pasta/silkscreen y auditoría QFN de ejemplo. Falta elegir ordenable concreto |
| 14 | P1 | **Implementado analíticamente** | `examples/rf/*.s2p`, `examples/rf/make_rf_examples.py`, `assets/engineering/rf_analytical_sparameters.png`, capítulo 14; un VNA real/fixtures requieren calibración y hardware |
| 15 | P2 | **Implementado en las secciones críticas** | Incrustación de módulos nuevos antes de suplementos/retrospectivas; se conservó el orden de capítulos original |
| 16 | P2 | **Implementado con reserva** | `main.tex` 11 pt; 3 diagramas ajustados y guía de laboratorio en texto nativo. Las ocho capturas originales siguen rasterizadas, preservadas en anexo |
| 17 | P2 | **Avanzado, sujeto a verificación editorial** | `appendices/E_references.tex` con fuentes oficiales verificadas y edición/revisión cuando fue posible. Revisar permisos de figuras de PDF externo antes de publicación abierta |
| 18 | P2 | **Implementado** | Títulos matemáticos con `\texorpdfstring`, `handbook.sty` ajustado a 11 pt y `headheight=23pt`; sin referencias indefinidas ni overfull en compilación final |
| 19 | P2 | **Implementado** | `chapters/15_diagnostic_casebook.tex`: tres casos de diagnóstico con hipótesis, mediciones discriminantes y rúbrica de evidencia |

**Alcance de las afirmaciones:** “Implementado” designa una ampliación documental. NO significa que un PCB físico, su EMC, su respuesta térmica, ni una medición de laboratorio estén validados.

## Nuevos recursos didácticos incluidos

- `examples/calculators/pcb_sizing.py`: reproduce ancho por caída de tensión, I²C y coeficiente de reflexión con solo Python estándar.
- `examples/rf/make_rf_examples.py`: genera gráficos de microstrip y Touchstone; requiere `numpy` y `matplotlib`. Las dos `.s2p` son respuestas **sintéticas analíticas** con topología declarada, no mediciones.
- `examples/lab_templates/`: CSV vacíos de registro de decisiones y pruebas; formato de entrega de fabricación.
- `chapters/17_lab_a_native_instruction.tex`: instrucciones editables de laboratorio ESP32-S3 para complementar las ocho páginas gráficas históricas.
- `assets/thermal_source/`: figuras de las páginas 10, 22, 27, 35, 49, 55 y 74 del documento térmico, con pies de figura que señalan su procedencia. **El PDF aportado no documenta una licencia pública de redistribución.**

## Limitaciones que requieren hardware o selección específica

1. **KiCad reproducible completo:** no es correcto inventar un esquemático o una placa terminada sin el código exacto del regulador, módulo ESP32-S3, sensores y fabricante. El Handbook incluye el procedimiento, plantillas y criterios; el proyecto nativo final debe generarse a partir de una BOM y geometría elegidas y revisadas.
2. **Comportamiento térmico, EMC, SI y ADC medidos:** faltan prototipos, osciloscopio/sondas, cámara IR, termopares, VNA y condiciones ambientales; no se inventaron medidas de rendimiento ni aprobaciones de seguridad.
3. **Materiales propietarios / derechos de figuras:** IPC-2152 no se copia y las siete figuras del PDF suministrado se deben mantener en un contexto de uso autorizado o reemplazar por versiones de autoría propia antes de distribuir públicamente la obra.
4. **Casos con números de parte comerciales:** se agregaron métodos y valores ilustrativos, pero cada diseño de producción exige revisar la hoja de datos y referencia de diseño de su componente elegido.
5. **Anexo histórico de capturas:** se conserva intacto para no perder diagramas existentes; el texto reeditable nuevo describe los pasos pero no convierte cada captura en gráfico vectorial.

## Criterios para futuras revisiones editoriales (no son trabajo programado)

- Cada fórmula: hipótesis, variables, unidades, sustitución, incertidumbre, decisión y criterio de validación.
- Cada recomendación RF/alta velocidad: stackup real, capa de referencia, geometría, tolerancias y plan de prueba.
- Cada PCB de laboratorio: archivos fuente KiCad, ERC/DRC, output Gerber/drill, datos de medida crudos y trazabilidad de revisiones.
- Cada figura externa: atribución individual, permiso de uso y resolución legible a impresión.
- Cada ensayo de potencia: método de sondaje seguro, límites, instrumentación, ambiente y carga registrados.
- Cada liberación: DFM, DFA, DFT, límites eléctricos y térmicos sustentados por evidencia, no solo DRC.

## Referencias técnicas verificadas

- NXP UM10204: https://www.nxp.com/docs/en/user-guide/UM10204.pdf
- TI SLVA689: https://www.ti.com/lit/an/slva689/slva689.pdf
- IPC-2152 (índice oficial): https://www.ipc.org/TOC/IPC-2152.pdf
- Tektronix, seguridad/técnica de sondas: https://www.tek.com/en/documents/application-note/probing-techniques-accurate-voltage-measurements-power-converters-oscillos
- KiCad 10 manual: https://docs.kicad.org/10.0/
- Analog Devices, ADC/driver: https://www.analog.com/en/resources/analog-dialogue/raqs/raq-issue-209.html
- Infineon, vias y pads: https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-recommendations-for-assembly-vdson-packages-applicationnotes-en.pdf
