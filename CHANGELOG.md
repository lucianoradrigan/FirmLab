# Changelog

*Español: [CHANGELOG.es.md](CHANGELOG.es.md).* Versions follow [semver](https://semver.org/);
`make release VERSION=x.y.z` builds a version's archives locally (it publishes nothing).

## Unreleased — Line P: PCB labs, power and visual KiCad

- **Installing from the source code ends with FirmLab open:** `sh install.sh` (or `make start`) downloads what is missing, starts it in the background and opens the browser; before, it stopped at “Missing bin/…”. `make stop` turns it off.
- **A 3D model that does not arrive says so:** the board viewer blamed WebGL even when only the download had failed (FirmLab off, for instance). Now it says what to check, with a button to try again.
- **User guide in PDF** (`docs/guia-de-uso.pdf`, in Spanish): the whole platform explained with screenshots, two complete examples and what to do when something fails. `make guia` rebuilds it.
- **Authors and how to cite** FirmLab, in the README.
- **Two new videos:** PCB design, and from the wiring to the code with the AI tutor.
- **A project's sensors answer at their usual address:** a BME688 added with “Add and connect” stayed silent when simulated on the ESP32-S3.
- **The four videos, recorded again** with today's platform: the motor with its PID, the KiCad tutorials, the power circuits, the time control, the explanation
  of a fault and the sensor network. All six are on YouTube, linked from the front page and the README.
- **“Back to top” is no longer covered** by PhD Radrigan's button. And projects no longer say that no emulator connects two boards: over UART, compatible ones talk.
- **The control labs' overshoot no longer turns absurd:** after 10 s the panel lost the start of the step and could read 339 %. It now remembers it until the next set point.
- **The School tutor no longer says that an adult opens, solders or repairs the LiPo:** the adult only charges it, and nobody does the rest. It said so while warning (“never
  repair it yourself; an adult does that”). Its instruction is fixed, and the filter stops the sentence if it still comes up,
  also when it says that it is opened “under adult supervision”.
- **The School tutor stops more phrases about the pack:** taking its volts to the board or to other cells, or applying them to the pack itself. Its fixed answer adds
  “Never connect a motor to a pin: always use its driver”.
- **Stops that are not forgotten:** the BQ24074 block, if it stopped the charge by time, says so until you unplug the USB, and never “carga completa”. In POT-06 and in the
  balance block, with a cell over 4.25 V the program stops the charge in the charger and only a person resumes it, also after a restart.
- **The MCP73831 in the circuits is version 2ACI:** it ends at 7.5 % of the current and recharges under 96.5 % of 4.20 V (p. 26 of its sheet). The model, the part's page, POT-04
  and its kit used 5 % and 94 %, which belong to other versions.
- **The Uno's labs that restart when they hang turn the watchdog off as they start.** Without it, a chip with no boot loader restarted for ever. A note says what happens with an
  old boot loader and how to recover the board. Tested in the simulator, with both of Arduino's boot loaders.
- **The BQ25895 example always charges at 768 mA** and checks its limits before it allows the charge. The cell goes in after «cargador: listo», with 5 V USB.
  Hung, at 9 V and 5 °C, it gave 1.12 A in the simulator; now it gives 0.77 A. The cell takes 0.81 A.
- **A hung program no longer leaves anything on:** the Uno's SYS labs that drive motors, a coil, an actuator or a heater use its watchdog; POT-07 starts with the load cut
  and remembers the cut after a restart; the examples of the BQ25895, BQ25887 and BQ76920 stay within the cell's limits. The input transistor of the fast charging circuit no
  longer passes its gate voltage at 20 V. Tested in the simulators, not on a board.
- **Fast charging starts off** (POT-05, POT-10 and the fast charging circuit): the BQ25895 charged at 2.048 A before the program spoke, and the cell
  accepts 1.625 A. Now a resistor keeps the charge off, also with the ESP32 unpowered, restarting or hung; the program writes the limits, reads them
  back and only then allows it. Three readings with no answer, or a write that fails, turn it off. Tested in the emulator, not on a board.
- **KiCad tutorials you can see:** the hierarchical schematic, a project library with its own QFN, the stackup, GND and return paths,
  thermal vias, a battery charger, two layouts of a buck converter, pull-ups and ESD of an I²C connector, serial links, the filter
  and the noise of an ADC, a USB pair, a 50 Ω line, DRC, the release to the factory and the final challenge that joins them show each
  of their steps with KiCad 10's own window before and after, what you must see, the usual mistake, the menus in English and
  Spanish, a short clip where something moves, and the project of that step to open in KiCad. The handbook's
  whole text stays one click away. Each one has a film of 60 to 90 s made from its own steps. At the end, KiCad checks your board (with the API) or a list does.
- **The PCB handbook shows the real KiCad:** its thirty screenshot slots and Appendix H now carry KiCad 10's own windows, on the
  projects of the tutorials. The drawings of Chapter 17 that imitate KiCad say so.
- **A figure in every long section of the PCB handbook:** twenty-five drawings of our own. Thirteen replace figures whose license did not let us show them.
  The Web view of the handbook now shows the captions of their drawings, with the same number as the book.
- **The PCB handbook in Spanish:** its 268 sections, in the Web view, with KiCad's menus in both languages. It is a translation made with AI
  that the author has not reviewed yet, and the page says so; the English original is one click away. The book (PDF) stays in English.
- **An optional link to ZiroEDA** (PCB, at the end), an independent editor that brings KiCad to the browser: external, needs internet and not
  official KiCad. The course does not need it.
- **Five small layout exercises** (PCB › Small exercises): bring a capacitor to its pin, separate two tracks, free the antenna, choose a
  width and go around a cut in the plane, with the mouse, a finger or the keyboard. A simplified model: it does not replace the DRC.
- **Find the fault** (PCB › Find the fault): the handbook's fifteen failure modes and eight diagnosis cases, each with a KiCad board
  that has the fault, a question, the corrected board and both projects. DRC finds only one of them.
- **A board viewer in the page:** zoom, one side's copper, one net highlighted. It loads only when opened.
- **A part as a module or as the bare chip:** the BMI270, BME688, BMM350, MCP3008 and the new TMP102. As a chip, the
  project adds what its data sheet asks for (decoupling, address pin, regulator…), each with its page; take one out
  and the checks say what fails. The schematic and the KiCad file carry the package's pins and footprint. The code
  is the same in both.
- **Nine more parts in the catalogue,** each with its data sheet, 3D model, code for the four boards and “Try it”: the
  AS5600 angle sensor, the PCA9685, the BMA530, the LCD over I²C, a motor with encoder, a NEMA 17 with its driver, a
  brushless motor with its ESC, a logic-level MOSFET and a bus servo. The OLED now draws and the DHT22 answers, in
  “Try it” and in projects (the OLED also on the ESP32-S3). Every part of the catalogue has a 3D model of its own.
- **The bare ESP32-S3-WROOM-1, with its minimum circuit:** the module is one more board, with its 41 numbered pads and
  its 3D model, and runs the same projects as the DevKitC. In PCB › Circuits you pick each part around it (supply, EN,
  start-up, USB, pins and antenna): a checker says what is missing and cites Espressif's rule, and a simulation shows
  when it leaves reset and whether it starts your program or waits for a new one. The schematic changes with every
  choice and downloads for KiCad with its parts list, the whole node with a BME688 and a BMI270 as chips too.
- **Batteries and power, in eight blocks** (Universidad, PCB › Circuits › Power): reading the battery by ADC, safe charging,
  linear charging and heat, fast charging, balancing, protection, wireless charging and a node's budget. Each block works out
  its figures from the data sheet, draws the curve cell by cell, shows the schematic (it downloads for KiCad) and has a
  program that compiles for the ESP32-S3. It is design and simulation, awaiting a teacher's review: none was tried on hardware.
- **Parts › Energy and Peripherals (University):** fifteen power parts, with their 3D model, datasheet figures and safety notes: an 18650 cell, its protection board, a USB-C socket, a Qi receiver, three regulators, three linear chargers (MCP73831, TP4056, BQ24074), the BQ25895 and BQ25887 chargers, the BQ76920 monitor, the MAX17048 gauge and the STUSB4500 negotiator. The eight with a program run in the browser, next to a simulated cell whose time goes quicker; the I²C ones also in the emulated ESP32-S3.
- **Projects:** a project can have cells, a USB source and several regulators at once. The schematic, the 3D bench and the checks say which source feeds what, and warn when a charger does not match the number of cells.
- **Charts:** the limits of a curve are named in its legend, where they no longer cross the line.
- **Fixed:** the two-cell program now reads the chip's own «balancing» flag; before, it read the manual switches.
- **A new track, Module and power** (University, ESP32-S3), with 14 labs: four that go from the bare WROOM-1 to a node in
  KiCad (MOD-01 to 04) and ten on batteries and charging (POT-01 to 10). Each program runs in the emulated ESP32-S3 next to
  a simulated cell, charger or pad, is also given for ESP-IDF 5.5, and has its schematic, KiCad file and parts list. The 13
  systems labs of the Uno have their schematics too.
- **A kit in 33 labs** (MOD, POT, SEN-01 to 06 and SYS-01 to 13): questions before starting, data to analyse with a chart and
  a CSV, a program with one hidden fault and what it really does, a report template, a rubric and teacher's notes. The data
  are simulated, calculated or illustrative, and say so. All of it awaits a teacher's review.
- **Twelve more parts that measure,** each with its data sheet, 3D model, code for the four boards and “Try it”: DS18B20, SHT31,
  BH1750, VL53L0X, ADS1115, DS3231, INA219, INA226, HX711 with a load cell, MAX6675, an NTC and the ACS712. The I²C ones also
  answer in the emulated ESP32-S3. A project adds the DS18B20's pull-up and the divider of a 5 V analog output.
- **Eleven more parts to sense and command:** rotary encoder, joystick, PIR, force sensor, limit switch, Hall switch, TCRT5000, soil
  moisture, MQ-2, INMP441 and APDS-9960. Ten run in “Try it”, with their bounce, their hysteresis or their curves; the I²S microphone
  is not simulated and its page says so. The breadboard now places the DS18B20 with its pull-up.
- **Seven parts that move things:** DRV8833 and L298N with two motors each, a DRV8825 stepper driver, a solenoid and a
  small pump with their MOSFET, a 4-wire fan and an I²S amplifier with its speaker. “Try it” shows the volts that each
  driver keeps for itself, how the solenoid heats up, the pump running dry and the fan's tachometer; the amplifier is not simulated.
- **Eight parts that show and talk:** the ILI9341 colour display, an 8 × 8 matrix with a MAX7219, four digits with a TM1637,
  the 74HC595 with 8 LEDs, the SN65HVD230 (CAN), the MAX485 (RS-485), the RFM95W (LoRa) and the NEO-6M (GPS). “Try it” draws what
  the program sends, answers it as a Modbus thermometer, gives it a position or puts another LoRa node in the air; nothing is
  sent by radio. CAN is not simulated and its page says so.
- **Three more parts, with the table and page of their sheets:** the MAX30102 pulse sensor, which finds the beats of a simulated finger
  and gives no oxygen level (**it is not a medical device**, and its page, its program and its safety notes say so); the TMC2209 stepper
  driver, whose jumpers do not mean the same as the A4988's; and the HY2213 balancer, one for each cell, with its
  circuit and a new option in the balancing lab. MAX30102 and HY2213, only in Universidad.
- **The battery figures, checked again with every sheet open:** the simulated BQ25887 obeys its temperature register (as it comes, 20 % of the
  current under 10 °C and 4.0 V a cell over 45 °C), lab POT-03 says the temperatures its limits really give (near 9 and 11 °C), and the cards
  cite the right page. Still pending a teacher's review.
- **School:** the tutor also stops a student about to try a motor straight on a pin.
- **School:** the tutor reads each answer with its question and the turns before it, also while it is being written: "Yes, you can. Wire it straight
  to pin 6" is cut when the question was about a motor, a pump, a servo or a pack.
- **School:** the tutor no longer reads "12.6 V" as "6 V": an answer that only states a voltage is shown, with a point or a comma.
- **School:** for a swollen, dented, wet or hot battery or pack the tutor always says the same, with the kit or without it: do not touch it or
  charge it, move away and tell an adult now.
- **BQ25895:** its card, its circuit and lab POT-05 say that 0 to 45 °C is the example of its sheet and depends on the NTC's resistors.
- **A lighter build:** without source maps the site weighs 36 MB less, with nothing a student sees changed. `FIRMLAB_SOURCEMAPS=1` brings them back.
- **The Uno's SPI runs in the emulator** (as a master), with Arduino's own library.
- **Your own I²C chip** (Parts → Make your own I²C chip): write its table of registers in JSON, with no code, and the simulated Uno
  and ESP32-S3 find it on their bus. The page says what is wrong with the table, moves its values and writes its program. The
  explorer on the Uno needs no server.
- **Twelve Arduino libraries to include** in a project or a lab, on the Uno and the ESP32-S3: a fixed list, inside the compile image
  (`make images` builds it again). Each one was tried against the parts' models but the BME280's, which was only compiled.
- Fixed: the simulated DS18B20 lost its measurement if the program spoke to it before 750 ms; the DallasTemperature library read −127 °C.
- A project file larger than 2 MB is refused when it is opened.

## Unreleased — Line T: time, motion and communications

- **The simulation's time can be controlled:** pause, 0.1× to 4×, and going back through the last
  minute recorded, on the Uno, the ESP32‑S3 (QEMU), the NUCLEO (Renode) and the Raspberry Pi. Going
  back shows what happened; it does not undo the program.
- **Actuators move in 3D** as the program drives them: DC motor with inertia, servo, relay, LED strip,
  stepper and continuous servo. ESP32 projects in Arduino‑ESP32 run.
- **The serial monitor has a speed.** If it is not the program's, garbage comes out, as on the bench,
  and a notice gives both speeds. “Inside the UART line” shows bits, samples and errors.
- **Two boards talk over UART** in Projects (Uno, Raspberry Pi, ESP32‑S3 and NUCLEO), with the wires really
  crossed, and the skew between both simulations in sight.
- **Radio with distance** in IoT projects: map, signal, losses, collisions, hidden node and an explorer
  with LoRa. The links you already had do not change.
- **The simulation says what failed** and which fact shows it: a motor with STBY asleep, the serial
  line, a weak signal, collisions. The tutor starts from that fact.
- **School:** four extra projects (COL‑11 to COL‑14) with a 3 AA holder for the motors, and a LiPo kit,
  off by default, that only the teacher allows.
- **22 new University labs:** the systems SYS‑01 to SYS‑13 (the last one, a robot
  that balances), FOC‑01 (field-oriented control), UNO‑06, UNO‑07, OBJ‑07, ST‑27, IOT‑10, IOT‑11, BUS‑01
  and BUS‑02. The ESC (SYS‑07) and the arm (SYS‑08) also run on the ESP32‑S3 and the NUCLEO, the motor with encoder (SYS‑02) and the stepper (SYS‑03) on the ESP32‑S3, and the arm on the Raspberry Pi 5 too. Eight more labs are written step by step.
- **The microSD lab (SEN‑06) runs** in QEMU with a virtual card: the file it writes can be read and
  downloaded, and it is still there after a reset.
- **SPI parts:** on the NUCLEO, the RC522 reader now calls by its interrupt line (D2), and the ST7789
  display honours the blue-green-red colour order.
- **ESP‑25 (UART with ESP‑IDF) builds:** the guide shows its program with the wrong call corrected.
- **The NUCLEO runs in real time:** with one CPU for Renode, programs that wait ran at a little over half speed.
- **Data sheets reopened and corrected:** among others, the BMM350 chip takes at most 1.98 V on VDD (it said 3.6 V),
  and the relay, LDR and buzzer figures now come from a sheet.
- **Six labs step by step:** RPI‑23, RPI‑25, RPI‑26, RPI‑28, R1 and R2 check themselves as you go. The virtual RC522 now runs
  its self test, which R1 asks for.
- **CAN on the NUCLEO:** STA‑07 runs in Renode with two FDCAN controllers and a filter, inside BUS‑02. The model
  delivers whole frames, without arbitration or errors.
- **RS‑485 and CAN** with a teaching simulator, labelled “not emulated”: who drives the pair and until
  when; arbitration, ACK, error frames and the node that is taken off the bus. Each has its protocol card.
- **With no server (Lite)** the Uno labs run their program, already compiled.
- **Fixes:** TCP delivers in order and on BLE a loss delays; on the Uno, I²C costs its time, a very
  short pulse is seen, and an unconnected input with a pull‑up reads 1.
- **School's tutor recognises many more dangerous requests and answers** about batteries, chargers, mains
  electricity and fuses, however they are worded. It may now also stop a few correct answers about the LiPo kit.
- **Boxes keep what you type** on a busy computer, in the PCB calculators and when searching the resources,
  the atlas and the tutorials: clearing 2.5 and typing 5 could give 2.55.
- **The NUCLEO's slow motion keeps its pace** even when the computer is busy.
- **`analogRead` works on the emulated ESP32‑S3**, with a slider for the voltage, in the labs and in Projects: before,
  the program hung while starting. The emulator’s image has to be rebuilt (`make images`).
- **A progress file that does not fit in the browser changes nothing**, and says so; before, it was half loaded.
- **Going in and out of 3D benches no longer uses more memory each time.**
- **In Lite, the guide no longer asks for services that are not there:** the browser's console stays clean.

## 0.28.4 — 2026-12-23

A front page that explains the platform, and the videos on YouTube.

- **The front page explains what FirmLab is:** a diagram of firmware work (you write the code, wire
  it, test it and it goes to the real board), with each step's tools and what helps on all of them;
  what can be done; the resources with their figures, each opening its page; and buttons to
  University and School at the top, besides each section's card.
- **The videos play on YouTube** (captions in the page's language, no cookies until played). The page
  asks YouTube for nothing until play is pressed; offline, or when chosen, the copy that comes with
  the platform plays.
- **The README** links the four videos on YouTube (with the MP4 copy beside them) and leads at the
  top to installing on Windows, macOS and Linux.

## 0.28.3 — 2026-12-21

University lab videos and your own parts.

- **Four new University lab videos** (85 to 109 s), with the page in English, a narrating voice in
  English and English and Spanish captions: an overview of the labs, drivers and debugging in QEMU,
  multi-board systems over MQTT, and the STM32 in Renode with the Raspberry Pi. They are
  **1080p at 30 frames a second**. They replace the eight silent videos; For teachers no longer
  links videos.
- **`make videos`** narrates with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
  (Apache-2.0), on your computer and offline. It records at 1920×1080 and, with an NVIDIA card,
  draws the 3D on it at 60 frames a second ([tools/videos/README.md](tools/videos/README.md)).
- **Add a part of your own** (`#/parts/new`, «Add a part» in Parts): a sensor, actuator, display or
  input, over GPIO, PWM, ADC, I²C or SPI. The form checks it as it is written and shows how FirmLab
  wires it on each board, with its schematic. It is saved on the course server (`/api/user-parts`,
  the same permission as boards, `BOARDS_EDITORS`) or downloaded as `module.json` for
  `packs/components/`. It joins the catalogue and the projects: it is wired, checked and drawn
  (schematic, KiCad, 3D, parts list); it is not simulated
  ([docs/agregar-una-pieza.md](docs/agregar-una-pieza.md)).

## 0.28.2 — 2026-12-19

Demo videos (Etapa 28.1, Part B).

- **Eight short videos** (57 to 89 s, no voice, Spanish and English captions): what FirmLab is,
  the first School circuit, the sensor and the servo, For teachers, a guided University lab,
  several sensors over I²C and SPI with schematic, 3D and KiCad, QEMU and the bus NACKs, and the
  datasheet in 3D. They are on the **front page** (they play offline), in **For teachers** (V2, V3
  and V4) and in the README, with an animated clip of V1.
- **`make videos`** records them again from the platform, with Playwright and ffmpeg in Docker; each
  video is a script in `tools/videos/guiones` ([tools/videos/README.md](tools/videos/README.md)).
- **The 3D bench no longer falls back to 2D for no reason**: moving the pointer slowly over it drew
  few frames a second, which was taken for a slow computer. Now it measures how long each frame waits.

## 0.28.1 — 2026-12-19

Polish for the bench, the front page and installing (Etapa 28.1, Part A).

- **No false warnings.** The LED's resistor may go on either side (one in series between the pin
  and GND is enough); the LDR, the potentiometer, the button and the passive buzzer work either way
  round. New warning for an **LED put in backwards**, with its «What would happen for real?». Only a
  short circuit warns at once; the rest on «Test», at the end of a step or after 5 s untouched.
- **Help for students.** Each resistor's colour bands come from its value (3D and 2D) and its tip
  says «220 Ω: red, red, brown, gold»; + and − on the LED's and the active buzzer's legs.
  **Scaffolding**: projects 1 and 2 start built, 3 and 4 with the parts, 5 onwards empty; teachers
  change it in «For teachers». **«Next step»** places one part or one wire at a time, with its
  explanation; «Build it for me» can be hidden (teacher mode or `FIRMLAB_ARMALO=no`). The LED's
  resistor goes straight into the − rail: **one wire per LED** (the traffic light by hand goes from
  22 actions to 16). A ruler and the distance by the sensor's object.
- **By touch.** Everything the pointer explains also shows on a tap, in a balloon that closes by
  itself; a tap in the drawer puts the part where its ghost is; the button and the knob respond even
  with free holes under their body. A part dropped over its ghost lands where it is (turned like
  it); R works while dragging.
- **Front page** at `#/`: what FirmLab is, both sections with real captures, how it works and the
  credits. The choice is kept; the logo goes back to it; with a fixed section there is none.
- **README: how to install it**, step by step on Windows, macOS and Linux (Linux tested on Ubuntu
  24.04 with Lite).
- **A cleaner public repository**: the internal logbooks and notes in `taller/` left the repository
  and `check-public.sh` watches for them. **Continuous integration** on GitHub (brand, public data,
  types, lint, tests and the web build).

## 0.28.0 — 2026-12-19

One circuit, two presentations (Etapa 28B). The netlist is still the single source of truth; what
changes per section is the main view.

- **School: the 3D bench.** The Uno and a full-size 830-point breadboard on a table, the parts
  drawer on the left, warnings and properties on the right. Parts snap into the breadboard with a
  green or red preview, R turns them, a wire is two clicks (a curved tube with a pin at each end,
  red for 5 V, black for GND, a signal colour otherwise), parts move with their wires, Delete,
  undo and redo, «Tidy up» and the Iso, Top, Front and Fit views. Hovering a hole lights its whole
  row; hovering a wire or pin, its whole net.
- **The simulation on the bench.** LEDs glow with their pin (and its PWM), the servo turns at a
  real servo's speed, the buzzer trembles while it sounds, and the student presses the button,
  turns the knob, presses the keypad and drags an object in front of the ultrasonic sensor. The
  panel's controls stay, in step with the 3D.
- **Warnings next to the part** («This LED has no resistor», a short between 5 V and GND, a leg
  in no hole, a button with both legs in one row, a board pin left free) with «What would happen
  in real life?». **Guided build** in the 10 School projects: each step shows a ghost and is done
  when the student's bench connects the same, in any equivalent row. «Create your own» starts
  with an empty bench.
- **University: the schematic first**, with «This is how it will look» at its side: the automatic
  bench of the same circuit, smaller, with the selection in step and an «Enlarge» button.
- **2D view** of the same bench from above, with the same actions: automatic without WebGL or
  under 8 FPS, and by hand. The bench draws only when something changes: COL-10 at 27 FPS with
  SwiftShader (basic), 8.5 in high; a still bench draws nothing.
- **The parts' 3D models** (Etapa 28A): 22 own models, MIT, made with Blender scripts in the
  `firmlab-modelos` workshop and checked against a contract (legs, glowing, moving and screen
  nodes, the breadboard's grid) by `tools/models/instalar-piezas.ts` (`packs/bench`).
- Projects are schema 4: an optional `bench` (breadboard, parts and wires); schema 3 projects
  open unchanged.

## 0.27.1 — 2026-12-19

The NUCLEO‑G474RE in Renode uses the same sensors and parts as the ESP32 in QEMU (Etapa 27, Part B).

- **STA‑04 runs.** It used to hang in `Wire.begin()`: STM32duino counts its microseconds with the
  DWT, and the platform had none. It now reads the BME688 with the block's driver, and the page's
  slider changes the reading.
- **FirmLab's I²C in Renode** (`FirmLabI2C.cs`, MIT). It models the G474's controller, with the
  bus time from TIMINGR. Each transaction goes to sim-core's device server, with Renode's virtual
  time. ST‑25 now reads 0x61, the ID of the BME688 its README asks for.
- **FirmLab's SPI in Renode** (`FirmLabSPI.cs`, MIT): SPI1 with the ST7789, the RC522 and the
  MCP3008 on the Arduino connector. The chip-selects are GPIOs, and every edge reaches the part.
- **New lab STA‑05:** the eight channels of an MCP3008 over SPI, with sliders.
- **Comparison with the board:** STA‑04 lines up 228 of 244 transactions with the board, and the
  waits that depend on the sensor come out «good». Without the waits it fails as the board does
  (`docs/fidelidad.md`).

## 0.27.0 — 2026-12-18

The ESP32‑S3's whole firmware runs in QEMU with its I²C sensors and SPI parts. The sim-core models
are the single source of truth, the same ones WebAssembly and the Uno use.

- **Device server.** QEMU models only the bus controller. Each transaction goes, with the
  emulator's virtual time, to a Node process that runs the sim-core models. With `-icount` two runs
  give the same log, and the server paces the program to real time.
- **I²C in QEMU.** I2C0 and I2C1 with their command list, FIFOs, NACK and bus time.
  - SEN‑01…05 run their whole firmware when you choose "QEMU" in the panel, and ESPA‑04 reads the
    BME688 with Wire.
  - The I²C log and the timing switch work as in WebAssembly.
  - The three-way comparison (board, WebAssembly, QEMU) is in `docs/fidelidad.md`. Without the
    driver's waits, QEMU fails like the board: the BMI270 NACKs and the BME688 reads −130 °C.
- **SPI in QEMU.** GPSPI2 and GPSPI3 driven by the CPU, with hardware or GPIO chip selects. DMA is
  not modelled.
  - **ST7789 display**: what the firmware draws appears on a canvas (03‑display, 03b and the RFID
    track).
  - **RC522 reader** with three virtual cards (invented UIDs): R1…R8 read, authenticate and write
    them, and the IRQ reaches GPIO13.
  - **MCP3008** with eight sliders.
  - The panel shows the SPI log.
- **Catalogue and assemblies.** The RC522 and the MCP3008 join the catalogue with citations and
  safety notes. R1 and RPI‑22 have assemblies.
- **Runner.** Labs with libraries (the display, RFID) build: `make esp-labs-deps` fetches them once
  and the runner copies a lab's libraries into each job.



Connecting several devices is fast, guided and hard to get wrong, and the schematic reads like an
engineer's KiCad sheet.

- **One netlist is the single source of truth.** A project keeps its boards, links and parts with
  their pins and options. The diagram, schematic, 3D, parts list, checks and code all come from
  that netlist. Views keep only where each block sits. Saved projects and `.firmlab.json` files
  are migrated (schema 3).
- **Connect by bus.** «Add and connect» wires a part in one click:
  - I²C and SPI share their lines, and each SPI device gets its own CS;
  - a UART is crossed (TX→RX);
  - plain GPIO parts go to free pins.
  Each pin says why it fits or not. Templates cover an I²C sensor, an SPI display, a button and an
  LED. Pull-ups, the LED's resistor, dividers and level shifters are added as real components.
  Every warning that has a fix gets a «Fix» button. The reference task (three devices on an
  ESP32-S3) took 26 actions; it now takes 10, or 6 with templates, and ends with no errors.
- **A real schematic.**
  - Our own symbols: the MCU with grouped pins, the Pi's 40-pin header, sensors with their
    datasheet pin names, and passives.
  - Power and GND symbols, net labels named as KiCad does, and short orthogonal wires on a
    1.27 mm grid.
  - One block per device with its I²C address or CS, and a title block.
  - The layout is deterministic. Its quality is tested: no overlaps, no crossings, nothing off the
    grid, and the drawing's connectivity equals the netlist.
  - Exports: SVG, A4 PDF, `.net` and `.kicad_sch`. `kicad-cli sch erc` finds no errors in 22 of
    22 sheets (`make schematic-check`).
- **Editing.**
  - Move a block by dragging it or with the arrow keys. «Arrange» brings back the automatic layout.
  - Undo and redo (Ctrl+Z, Ctrl+Shift+Z) cover every change to the project.
  - A part or a net chosen in one view is marked in the others; «Code» lists the lines that use
    its pins.
  - Hovering a net shows its pins and voltage.
- **Labs use the same engine.**
  - 33 labs declare their assembly: SEN, OBJ, COL, the multi-board guides and others. Their
    «Connection» section shows the diagram, schematic and parts list, with «Open as a project».
  - The labs still without an assembly are listed in `docs/proyectos.md`.
- **School:**
  - each part added in «Create your own» connects itself to a simple Uno pin;
  - what keeps the circuit safe is said in plain words;
  - an optional «See the schematic» explains each symbol without jargon.
- Fixes:
  - the Uno no longer offers NC, IOREF or AREF as pins, and its parts run from 5 V;
  - the IM-V2's sensors use its own I²C bus (GPIO42/GPIO2).
- New guide: [`docs/proyectos.md`](docs/proyectos.md).

## 0.25.0 — unreleased

Better 3D models for the Arduino Uno and the Raspberry Pi Zero 2 W, and a way back from every
detail page.

- **«← All boards»** above each board, with the breadcrumb «Boards › Arduino Uno R3». The same
  bar is on the pages of a part, a sensor's models and School's projects, parts and plans. It is a
  link, so it works the same when the page was opened from a shared link; the browser's Back
  button still returns to the gallery.
- **Arduino Uno R3 from Arduino's own design.** Arduino publishes no STEP of the Uno, but it does
  publish the board (Eagle, CC BY-SA 4.0). KiCad 10 imports it and gives each footprint the
  model of KiCad's official 3D library that fits its pads; the USB-B, which the library lacks, is
  drawn by the course. The model shows the real board: every part, the silkscreen and the brand's
  teal. It is **CC BY-SA 4.0**, with its notice next to it (`LICENSE-board-model.txt`); FirmLab
  stays MIT. `tools/board3d/uno-oficial.sh` remakes it.
- **Raspberry Pi Zero 2 W, our own model (MIT)**, made in Blender from the official mechanical
  drawing and test pad sheet: the RP3A0, the wireless shield, mini-HDMI, both micro-USB, microSD,
  the camera connector, the unsoldered 40-pin header, the LED, the passives and the test pads.
- Both have a light version for the basic 3D quality, and the pictures on the boards page are
  made from the new models. The datasheet's descent to the ATmega328P and the RP3A0, the 3D view
  of Projects, School and the comparison work on them unchanged.
- A board kit can name its model's licence file (`model.notice`).

## 0.24.0 — unreleased

Two sections: University, the course as it was, and School, for students aged 14 to 18 with the
Arduino Uno and the Arduino language only.

- **Two tabs, University and School,** on every page. The first visit asks which one; a reader
  with earlier progress goes straight to University. A course can fix the section:
  `FIRMLAB_SECCION=colegio` on the server, `firmlab start --seccion colegio` on a laptop.
  University's pages, addresses and tests are unchanged.
- **School** (`#/colegio`): a panel with four cards, ten projects from a first LED to a parking
  barrier (what you will build in a drawing and in 3D, materials, building with safety notes, the
  simulated Uno with guided steps that tick themselves, what you learned and an extra challenge),
  «Make your own» with the Uno and School's parts, the parts explained simply, and a glossary.
  It all works with the Lite profile and without a network: each project brings its compiled
  firmware. `Servo` and `Keypad` libraries of our own for the Uno in PlatformIO.
- **For teachers** (`#/colegio/docentes`): how to use it in class without the Internet or Docker,
  fixing the section, moving progress, a 2½-hour learning path, a plan for each project (objectives,
  45 and 90 minutes, questions, a rubric, common mistakes), a shopping list per group with generic
  parts, and a space for the curriculum left to the course team. **Teacher mode** shows the
  challenges' solutions: a switch with a warning in Lite, the login's teacher groups on a server
  (`FIRMLAB_DOCENTES`). It hides them; it does not protect them (they are in the public repository).
- **PhD Radrigan in School:** simple and warm, always in tutor mode, never a solution or code, only
  the course's topics. Asking for a solution, mains, LiPo or more than 5 V, personal data or a
  sensitive topic gets a fixed answer, in code, without the model; it searches School's content
  only. `make assistant-eval-colegio` (26 cases).
- No accounts and no personal data in School: progress stays in the browser.

## 0.23.0 — unreleased

Parts you can hold: nine of them with their own page and model, in Projects with their electrical
checks, and six labs built around an object you would recognise.

- **Parts:** servo, HC-SR04, 4×4 keypad, WS2812B strip, DC motor with its driver, LDR, active and
  passive buzzers, and relay, each with what it is, how to wire it to each board (the divider when
  a 5 V output meets 3.3 V logic), code in each framework, data with citations and safety notes,
  and «Try it» on the Uno emulator. The pages list the labs that use the part.
- **Part models** in `sim-core`: servo angle, motor speed and current, relay click, buzzer tone, LDR
  curve; the HC-SR04 echo, the keypad matrix and the strip decoder answer the CPU inside avr8js.
- **Projects** check the new parts: the divider that is missing (and draw it in the schematic), a
  servo or motor fed from a pin, a strip's current, an active-low input; the generated code drives
  them in every framework.
- **ESP-NOW:** a link between two ESP32 boards without a router, with channel, fictitious MAC
  (`02:00:00:00:00:0N`), peer or broadcast, the 250-byte limit and the send callback; the
  `firmlab-espnow` block (ESP-IDF 5.5.5), ESPA-06 in Arduino-ESP32, the IOT-09 lab and an
  «ESP-NOW pair» guide in Projects.
- **Project labs OBJ-01…06:** parking barrier, sweeping radar (with a radar view), ambient lamp,
  keypad lock, light follower and door alarm (with a network notice). Guided on the Uno with checks
  from the console; one `main.cpp` per lab that also builds for Arduino-ESP32 (DevKitC-1, IM-V2)
  and STM32duino. The door alarm on the IM-V2 uses BOOT, the board's relay and its active-low LED.
- The parity matrix has seven new topics (ESP-NOW and the six labs); `make variants` builds the
  Uno pack too.
- **Simulation:** a slow PWM is also reported when its pulse changes by more than 20 µs, so a servo
  moving 10° is seen (before, only a duty change over 0.004 was, ≈ 14° at 50 Hz).

## 0.22.0 — unreleased

One topic, several frameworks: a lesson says which framework it is written in, and shows the same
topic in the board's other framework when there is one.

- **Framework parity matrix** (`docs/paridad-frameworks.md`, `packs/firmware/variants.json`): eight
  topics × six frameworks (Arduino AVR, Arduino-ESP32, ESP-IDF, STM32duino, STM32 HAL, Python on
  the Pi), each cell with its lab, toolchain, status and emulator, plus the 3.3 V / 5 V, ADC, timer
  and pin risks. A test keeps the table and the data in step.
- **New labs:** ESPA-01…05 in Arduino-ESP32 3.3.12 for the DevKitC and the IM-V2 (blink, ADC and
  PWM, serial, BME688 with the block library's driver, Wi-Fi and MQTT), and STA-01…04 in
  STM32duino for the NUCLEO-G474RE (blink, ADC and PWM, serial, BME688). `make variants` builds
  them all; the runner builds and runs them (QEMU, Renode).
- **Framework selector** in the lesson header: the lesson's own framework first; another one shows
  its status, logic voltage and toolchain, and opens in the emulator or links to its lesson. The
  choice is remembered per topic.
- **Projects → Code** can write Arduino-ESP32 for an ESP32-S3 board and STM32duino for the NUCLEO,
  with a `platformio.ini` pinned to the same toolchains.
- **Renode** answers the HSI48 ready flag, so STM32duino's clock setup runs; STM32duino's console
  is on USART2 (PA2/PA3), as with the HAL.
- `make handbook-idf` builds the handbook's ESP-IDF labs ESP-21…26 with ESP-IDF 5.5.5. ESP-25 does
  not build (`uart_set_pin` is called with 7 arguments; it takes 5) and is marked so.
- The IM-V2 example project puts its BME688 at 0x76, the board's address.

## 0.21.0 — unreleased

The simulation is checked against the IM-V2 on the bench, and the sensors at rest are judged by their datasheets.

- **Sensors at rest (D2.1):** a noise model of a still sensor is judged against the larger of 10 % of
  the measured spread and the datasheet's own resolution, cited in each module. The BMI270 models
  move from «poor» to «good»; the BMM350 and BME688 stay «poor».
- **Validated on the IM-V2:** the I²C waits last at least what they ask for (one more tick, as
  FreeRTOS needs), a device whose first transfer fails leaves the bus table, the WebAssembly engine
  waits on the real tick boundary and counts the ESP-IDF driver's cost, and the BMM350 waits for its
  power unit. The BMI270 configuration upload now takes what the board takes (within 1 %).
- **The IM-V2's BMA530** answers on the simulated bus with its identity.
- **Projects → Code** uses the board's own LEDs: on the IM-V2 the RGB LED (active low) shows blue at
  start-up and blinks green while running.
- **Minimal 3D quality:** when even the basic light draws under 5 frames a second, the board explorer
  shows the board's picture with the same points, cards and highlight, and a button back to 3D.
- The unused copy of the original ESP32 Labs web app is gone (the credit and licence stay); the
  repository is smaller.

## 0.20.0 — unreleased

Projects become complete: code for every board, a schematic and the assembly in 3D.

- **Projects → Code:** the complete program of every board in a project, ready to build: ESP-IDF
  for the ESP32-S3 and the IM-V2, Arduino for the Uno, STM32 HAL for the NUCLEO and Python
  (gpiozero, smbus2) for the Raspberry Pis, with the sensor drivers, the pins and the IoT links
  the project declares. A zip per board or for the whole project, a README per board, the
  differences against what you had, and building through the server where it can.
- **Projects → Schematic:** the electrical schematic drawn from the wiring (series resistors,
  I²C pull-ups, power nets), exported as SVG, PDF and KiCad (`.kicad_sch` and `.net`, checked
  with KiCad 10's ERC). During a simulation each net shows its level, PWM or bus traffic.
- **Projects → 3D:** the assembly in 3D: the boards' models, each part as a breakout module and a
  wire per signal in its bus colour. The LED lights, the relay switches and a pulse runs along a
  wire with traffic during the simulation (without pulses when reduced motion is on). Diagram,
  schematic, 3D and code share the selected part. A computer that draws 3D in software sees the
  diagram, with a button for the 3D.
- **Light 3D models** of the IM-V2 and the Raspberry Pi 5 for the basic 3D quality: the same
  parts in the same places, several times faster when drawn in software.
- **Sensor model wizard:** noise models and replays are judged by the same rule as the
  repository's models (D2).
- The Pi 5 model's licence note and the QEMU patch now name «FirmLab contributors».

## 0.19.0 — unreleased

One consolidated version: everything since 0.18.0, the new 3D board models and a 3D quality setting.

- **New 3D models** for the IM-V2, the Arduino Uno R3, the Raspberry Pi Zero 2 W and the Raspberry
  Pi 5: solder mask in each board's colour with a light clear coat, gold or tin pads, metal
  shields and connectors, matte plastics and baked contact shadows. No part moved: the explorer's
  points, the part highlight and the callouts work as before. The Pi 5 keeps its MIT licence, with
  a note on what was changed.
- **ESP32-S3 DevKitC-1 and NUCLEO-G474RE** stay drawn in code (ink outlines, the antenna's waves,
  the board colour following the theme), now with the same materials as the other four.
- **Settings → 3D quality: automatic / high / basic.** High lights the model files with a studio
  light (a room environment and neutral tone mapping); basic is the light every stage had.
  Automatic picks basic when the computer draws 3D in software or has few resources, and drops to
  basic for the session if a model keeps turning under 24 frames a second. Saved with the other
  preferences, so the progress file carries it.
- **Power:** a power calculator and a board comparator in Boards (it opens a summary of the
  differences in a new window), and an estimated power meter in the emulator for the Uno (the
  chip now really sleeps with `SLEEP`; the watchdog wakes it) and the ESP32-S3 sensor labs
  (light-sleep or awake during `vTaskDelay`, and the sensors' modes as the firmware sets them).
- **Datasheet:** power at a glance and a sensors page (BMI270, BME688, BMM350, MPU-6050), also in
  the Boards menu after the microcontrollers.
- **Labs:** the board in 3D beside the lab's header.
- **3D viewer:** the IM-V2 no longer stutters when turned.
- **Installer:** with Docker, everything is installed, the tutor included.
- **About** shows the version.

## 0.18.0 — unreleased

Real timing: the sensors take the time measured on a real board.

- **Real timing:** the BME688, BMI270 and BMM350 take the times measured on an InertialMetrics
  IM-V2:
  - a chip just reset does not answer (NACK);
  - a measurement is ready only after its duration;
  - the data-ready flag clears when the data is read;
  - each I²C transaction costs its bus time.

  A driver that does not wait fails as it does on the board. Ideal mode (everything at once) stays
  available for comparison.
- **The three browser engines:**
  - in WebAssembly, `vTaskDelay`, `esp_rom_delay_us` and `esp_timer_get_time` use the simulated
    clock;
  - on the Uno, the clock is the CPU's cycles;
  - on the Pi, `time.monotonic()` is simulated and a NACK raises `OSError 121`.
- **I²C transaction log** in the sensor labs: simulated time, address, read or write, register,
  ACK/NACK and bytes, with a device filter. PhD Radrigan sees the latest transactions.
- **Labs SEN‑01…05 and RPI‑BME:** a new step teaches waiting for data-ready. Its automatic check
  requires real timing.
- **NumPy on the browser's Pi:** RPI‑26 runs. NumPy (about 3 MB) downloads only when a program
  imports it, from the guide itself, with no internet.
- **Bench contract v2:** calibration format, verdict criterion, measured timings and a CC‑BY‑4.0
  licence for the measured data ([docs/fidelidad.md](docs/fidelidad.md), in Spanish).
- **Tests:** the web suite no longer hangs without JSPI, and says which file hung.

## 0.17.0 — unreleased

Sensor models and the ESP32's drivers in your browser.

- **Sensor models:** a lab's sensor can be fed by a model instead of the slider: a capture
  replayed, measured noise and drift, a measured response to an event, or a measured table. Each
  model shows where it comes from and its verdict; IoT nodes and guided steps can use them too.
- **Your own model:** `#/sensors/<sensor>` fits a model from a CSV in the browser, checks it on a
  held-out part of the capture, keeps it in your progress file and exports it in the bench's
  delivery format. It refuses anything that looks like a MAC or IP address or an e-mail.
- **ESP32 in the browser:** SEN‑01…05 run the blocks' drivers and your `main.c` compiled to
  WebAssembly against the sensor models; edited code is compiled by the runner.
- **3D boards:** home pictures regenerated; the model audit is up to date.

## 0.16.0 — unreleased

Sensors and IoT: a library of reusable blocks, two new themes of guided labs, and IoT projects
whose network runs in your browser.

- **Block library** (`packs/blocks`): small, commented code for sensors (BME688, BMI270, BMM350,
  FXL6408, microSD) and networking (Wi‑Fi, MQTT, UDP, TCP, BLE configuration, protobuf telemetry,
  deep sleep), with its Python counterparts for the Raspberry Pi and a Mosquitto setup. Every C
  block builds for the ESP32‑S3; the drivers are checked against sensor models in the browser.
- **Sensors** theme: I²C scan, BME688, BMI270, BMM350 compass, an I/O expander chip select and a
  microSD log. On the Pi, RPI‑BME reads the BME688 in the browser and checks itself.
- **IoT** theme: Wi‑Fi that reconnects, MQTT, protobuf against JSON, UDP against TCP, BLE
  configuration, live configuration with version and acknowledgement, deep sleep, and a sensor
  network.
- **IoT projects:** nodes (sensor, gateway, broker) and links with their topic, QoS, retain, port
  or BLE UUIDs, checked before anything runs; a simulated network with loss, latency and dropped
  links, a message log and a telemetry chart; the "Sensor network" guide builds one for you.
  Older projects are migrated without losing anything.
- **Communication protocols** (`packs/protocols`): one card per protocol the blocks speak (I²C,
  SPI, Wi‑Fi, BLE, UDP, TCP, MQTT, protobuf, JSON, CSV), with its facts and the standard they come
  from, what to get right, the usual mistakes, and the labs and blocks that use it. They are in
  Labs, below the catalogue's sensors, and each link of an IoT project leads to its own.

## 0.15.0 — unreleased

The datasheet starts from your board, PCB design has a home page and a colour per topic, and the
browser's Pi explains what it cannot do.

- **Datasheet:** the 3D descent starts at the active board and aims at its chip; switching board
  rebuilds it (the die and the bus scene too). Without WebGL you see your board's picture.
- **PCB design:** a new home with the reference shield in 3D, "Your route" through the six topics
  with your progress, "Pick up where you left off" and the four tools; the tutorial library on its
  own page, with colour filters kept in the URL (Back works). Each topic has a colour, an icon and
  a name, AA contrast and distinct for colour-blind readers.
- **The datasheet descent** plays by itself, with its own controls (no more scrolling through the
  page), and each layer shows what sets each chip apart: its numbers, its package and the die's
  blocks by family.
- **Calculators:** a good / take care / wrong verdict with icon and text; the **ERC/DRC review**
  grouped by severity with a summary ("3 errors, 5 warnings").
- **Raspberry Pi:** RPI-24, RPI-26, RPI-27 and the CAN gateway say why they do not run in the
  browser. In Safari (no JSPI) you can read and edit the code, with a notice. Stop ends the
  program as Ctrl+C does (`finally` and `except KeyboardInterrupt` run) and Firefox no longer logs
  an error.

## 0.14.0 — unreleased

The Raspberry Pi runs in the browser, the datasheet is even across all five boards, and the guide
is in English and Spanish.

- **PhD Radrigan** in his new drawing, without a circle, animated by the interaction (234 KB on
  the web).
- **Labs** in three pages: an entrance that says what there is (computed from the packs), Guided
  and Projects.
- **Raspberry Pi in the browser:** real Python (Pyodide) with simulated gpiozero, `smbus2` and
  `spidev`; RPI-21, 22, 23, 25 and 28 run with no server and no network, with a button, sensor
  sliders and Stop. The Uno's MPU-6050 gets a slider too.
- **An even datasheet:** each chip descends from its 3D board to its package (DIP-28, LQFP64,
  BGA, SiP) and its die; a bus scene on every block; the Pis' full pin functions; "How it boots"
  (BOOT0, BOOTRST, the Pi 5's EEPROM); the Pis' memory, clocks and power, cited or marked as
  unpublished.
- **Languages:** English and Spanish. A reader who had picked another language comes back in
  English. The site is 15 MB lighter.
- **NUCLEO:** buttons, LD2 and the MCU where the manual draws them (MB1367 rev. D); the virtual
  COM port warning, corrected (PA2/PA3, LPUART1 or USART2).
- The PCB handbook's contact e-mail is replaced by the project's issues page.

## 0.13.0 — unreleased

The platform is now **FirmLab**: labs one step at a time, multi-board projects, a datasheet for
every board and a tutor who reacts.

- **New name:** FirmLab, with its tagline "Learn firmware by doing". Progress, installs and
  `EMBEDDED_IA_*` variables saved under the old name keep working.
- **Settings** is a gear in the top bar; the **Boards** section shows each board's 3D image.
- **Labs → Guided:** each lab step by step: goal, what to do, what you should see, how it is
  checked (on the Uno, the emulator's serial output passes the step by itself), hints from PhD
  Radrigan one at a time, and why it works. Fully written for UNO-01, the ESP32-S3's first lab,
  ST-21 and RPI-21.
- **Labs → Projects:** several boards, parts from a catalogue (`packs/components`), links with
  their wires, wiring checks (wrong pin, pin used twice, I²C address clash, 5 V into 3.3 V),
  each board's pin map as code, an SVG diagram, `.firmlab.json` export and import, and what can
  be simulated. The tutor sees the project.
- **Simulation matrix** per board and part ([docs/emulacion.md](docs/emulacion.md)); the Uno's
  emulator gains I²C (TWI) with an MPU-6050 model; every board says where it runs.
- **Datasheet** for the ATmega328P, STM32G474, BCM2712 (with the RP1 behind the Pi 5's header)
  and RP3A0, each fact cited from its official document. The die is labelled "Schematic, not to
  scale".
- **PhD Radrigan** comes alive: idle, listening, thinking, talking, happy, concerned, waving and
  offline, still with reduced motion and paused off screen; "Meet PhD Radrigan" on the home
  page; he reacts when a step passes or a build fails, and opens the wiring checks.

## 0.12.0 — unreleased

The platform installs on a student's laptop, and a course server is sized and measured.

- **Three install profiles**, one launcher (`embedded-ia`) for Windows, macOS and Linux (amd64 and
  arm64), started with a double-click: **Lite** (the guide served locally, no Docker, works
  offline), **Standard** (+ compiling and emulation) and **Full** (+ Dr. Siete on the laptop).
  `embedded-ia doctor` recommends one; `install`, `start`, `stop`, `status`, `update`,
  `uninstall`; `bundle` makes one offline file for computers without Internet.
- **Course server:** Settings → Course server sends compiling, emulation and Dr. Siete to the
  course's server while the guide stays on the laptop (`LAPTOP_CLIENTS=on` on the server).
- **Progress as a file:** Settings → Download my progress / Load progress from a file, to move to
  another computer or keep a copy. A progress file never changes the course server.
- **Server presets** small, medium and large (`DEPLOY_PRESET`), `make deploy-doctor`, and a load
  test (`tools/loadtest`) with the measured capacity in `docs/servidor.md`.
- **Dr. Siete's line:** first come first served, with the student's place shown while waiting;
  `ASSISTANT_SLOTS` answers at a time on a GPU server.
- The emulator's WebSocket refuses pages from other sites (`RUNNER_ALLOWED_ORIGINS` for extras).
- The API and runner ports listen on 127.0.0.1 only.
- Guides: `docs/install-students.md`, `docs/servidor.md`.

## Earlier

Stages 0–11 (board packs, theory, KiCad, compiling and emulation, Dr. Siete, deployment, Arduino
Uno, Raspberry Pi): see [docs/arquitectura.md](docs/arquitectura.md) and [docs/avance.md](docs/avance.md).
