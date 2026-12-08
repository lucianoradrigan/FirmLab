---
title: Checking your KiCad project
summary: Upload your KiCad project as a ZIP and get the ERC and DRC explained, with links to the handbook.
---
## What it does

[Check your design](#/pcb/check) runs KiCad 10's **ERC** (schematic) and **DRC** (board) on your project, on the platform's server. Each violation comes with an explanation and a link to the handbook section about it.

## How to use it

1. In KiCad, save the project and close it.
2. Make a ZIP of the project folder (the `.kicad_pro`, `.kicad_sch` and `.kicad_pcb` files and any local libraries).
3. Upload it on the check page and wait a few seconds.

Nothing is kept on the server: the project is checked in a temporary folder that is deleted afterwards.

## Before you check

The [calculators](#/pcb/calculators) size traces, pull-ups and filters, and the [reference project](#/pcb/reference) shows a board with zero errors and a copy with one known DRC error.
