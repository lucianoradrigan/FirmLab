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

## Install in 3 steps

For Linux, macOS and Windows (with WSL2). It needs Internet the first time and about 25 GB of disk.

**1. Get your computer ready** (only once):

- **Windows:**
  1. In PowerShell **as administrator**: `wsl --install`. Restart, open **Ubuntu** from the Start menu and create your user.
  2. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), open it and turn Ubuntu on in **Settings → Resources → WSL integration**.
  3. In the **Ubuntu** window: `sudo apt update && sudo apt install -y make curl unzip`. Steps 2 and 3 also go in that window.
- **macOS:** install [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) and open it. In Terminal: `xcode-select --install` (it brings `make`).
- **Linux (Ubuntu or Debian):** install [Docker Engine](https://docs.docker.com/engine/install/) with the `compose` plugin. Then: `sudo apt install -y make curl unzip` and `sudo usermod -aG docker $USER`; log out and back in.

**2. Download and install.** In the terminal:

```sh
curl -L -o firmlab.zip https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip
unzip firmlab.zip
cd FirmLab-main
sh install.sh
```

You can also [download the ZIP](https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip) with the browser.

**3. Use it.** When it finishes, it opens at **http://localhost:5180**. The first time can take over half an hour.

- **Open it another day:** `sh install.sh` in the same folder, with Docker open. It takes seconds and needs no Internet.
- **Turn it off:** `make stop`.
- **With PhD Radrigan, the tutor:** `make web-ai`. The first time it downloads about 7 GB more.
- **Something fails?** `make doctor` says what your computer is missing.

Tested on Linux. macOS and Windows are not yet tested on a real computer: if something doesn't fit,
[tell us](https://github.com/lucianoradrigan/FirmLab/issues).

## Install with a release archive

If your teacher gave you a `firmlab-<version>….tar.gz` archive:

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

## Every day (with the archive)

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
