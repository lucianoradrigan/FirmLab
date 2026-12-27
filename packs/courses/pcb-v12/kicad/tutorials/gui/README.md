# KiCad's own window, photographed

`shots.py` of each visual tutorial opens the project of a step in KiCad 10, presses what the step
says and saves the window. Nothing is drawn or retouched: what the page shows is KiCad's answer.

```bash
make tutorial-steps TUTORIAL=drc-walkthrough                # states, shots and pictures
make tutorial-steps TUTORIAL=drc-walkthrough SHOTS="edit"   # only those shots again
make tutorial-clips TUTORIAL=drc-walkthrough                # the clips it recorded
make handbook-figures                                       # the handbook's 30 screenshots and Appendix H's 5
```

- `run.sh`: two containers without network. One gives the screen (Xvfb, from the Playwright image),
  the other runs KiCad (`firmlab/kicad-worker:dev`). They share only the X socket.
- `config/10.0`: KiCad's settings, so it opens without its welcome dialog and always with the same panels. It holds
  no name and no path of anyone's computer.
- `app.py`: opens a project, finds the board on the screen, opens dialogs, saves pictures and records clips.
  It stops if KiCad opens a window nobody asked for, instead of photographing it.
- `x11.py`: mouse, keyboard and screen through X11 (ctypes; no package to install).

Pictures and frames land in `.cache/tutorial-shots/`, which is not versioned. `views.py` turns them
into the WebP files of `<tutorial>/views`, which are.
