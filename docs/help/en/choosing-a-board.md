---
title: Choosing your board
summary: Pick the board on your bench once; every screen then shows its pinout, labs and documents.
---
## The active board

The platform always works with **one active board**. Its picture and name are in the top bar, on every screen. The lessons, the pinout, the datasheet, the 3D model and the documents all follow it.

## How to change it

1. Click the board in the top bar and pick another one from the menu, or
2. open the [board gallery](#/boards) and choose a card. Opening a board's page also makes it the active board.

Your choice is saved in this browser. It also travels in the address (`?board=`), so a link you share opens on the same board.

## When content belongs to another board

Some labs are written for one board only. If you open one with another board active, the page says whose it is, offers to switch, and lists the labs of your board on the same theory. It never shows another board's pins under your board's name.

## Support levels

- **Catalog**: pinout, documents and 3D model.
- **Simulated**: its labs run a simulator in the browser.
- **Emulated**: its firmware runs unchanged in an emulator (QEMU or Renode).

Raspberry Pi boards are Linux computers: they are at Catalog level, and their labs are read-only.
