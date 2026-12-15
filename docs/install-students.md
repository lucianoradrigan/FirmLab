# Installing FirmLab on your computer

*Español: [instalar-alumnos.md](instalar-alumnos.md).*

FirmLab runs on Windows, macOS and Linux. With Docker, the installer installs **everything,
PhD Radrigan included** (Full), even without a GPU: there the tutor answers more slowly.
Without Docker it installs Lite. To see what it recommends on your computer: `firmlab doctor`.

| Profile | What it brings | What it needs | Space |
|---|---|---|---|
| **Lite** | The guide, the lessons, the simulations, the Arduino emulator, the theory and the PCB tutorials | A browser. No Docker; works offline | about 125 MB |
| **Standard** | Lite, plus compiling your code and emulating it (ESP32-S3, STM32) | Docker | about 10 GB |
| **Full** | Standard, plus PhD Radrigan, the tutor, on your computer | Docker. With 16 GB of memory or a GPU it answers fast; with less, slowly | about 17 GB |

With Lite or Standard you can also use the **course server** for what your computer cannot do
(compiling, emulating or asking PhD Radrigan). Your teacher gives you its address; enter it in
**Settings → Course server**.

## Install

1. Download the release archive. Your teacher tells you where: `firmlab-<version>-lite.tar.gz`
   for Lite, or `firmlab-<version>.tar.gz` for Standard and Full. Unpack it into a folder of
   your own, for example `Documents/firmlab`.
2. Double-click:
   - **Windows:** `start.bat`.
   - **macOS:** `FirmLab.command`. The first time, right-click → Open, because it does not
     come from the App Store.
   - **Linux:** `sh install.sh` in a terminal inside the folder.
3. The first time, it checks your computer, installs the recommended profile and opens the guide
   in your browser. For another profile: `sh install.sh standard`, or `install.ps1 standard` on
   Windows.

For Standard and Full, install Docker first ([Docker Desktop](https://docs.docker.com/get-docker/)
on Windows and macOS; on Windows with WSL2). The first install downloads several GB and takes a
while: let it finish with the computer plugged in.

**Without Internet:** your teacher can give you a `bundle` file on a USB stick. Install it with
`firmlab install --from firmlab-bundle.tar`.

## Every day

- **Open:** the same double-click. The guide is at `http://127.0.0.1:5180` (or another port if
  that one was taken); it stays the same on your computer.
- **Close:** close the launcher window or press Ctrl+C. With Standard or Full you can also run
  `firmlab stop`.
- **What is running?** `firmlab status`.

## Your progress

Your progress (what you read, the ticked boxes, your code and your settings) lives **in the
browser**, not in the folder. So:

- Always use the same browser and the same address.
- Before clearing the browser's data, moving to another computer or reinstalling, download it from
  **Settings → Download my progress**. To get it back: **Settings → Load progress from a file**.
- A progress file never changes the course server, or anything outside your progress.

## Update

Unpack the new release **over the same folder** and run `firmlab update`. Your progress (the
address does not change), the boards you added and PhD Radrigan's models are kept.

## Uninstall

`firmlab uninstall` removes what it installed: containers, images and state. It asks before
deleting your boards or the downloaded models. Then you can delete the folder.

## If something fails

- **"The runner is not running" or "PhD Radrigan is not available":** your profile does not include
  it. Install Standard or Full, or enter the course server's address in Settings.
- **PhD Radrigan is very slow:** without a GPU, a 16 GB computer takes about a minute per answer.
  Use the course server.
- **`firmlab doctor`** tells you what your computer has and what is missing.
