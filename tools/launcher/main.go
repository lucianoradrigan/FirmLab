// firmlab: the platform's launcher for students (Etapa 12.3). One binary per OS, no runtime
// to install; `make` stays for developers and calls the same compose files and image list.
//
//	firmlab doctor
//	firmlab install [--profile lite|standard|full] [--from <bundle>]
//	firmlab start [--server https://…] [--no-browser]
//	firmlab stop | status | update | uninstall
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

var version = "0.12.0-dev" // set by the release build: -ldflags "-X main.version=…"

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "firmlab:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Print(usage)
		return nil
	}
	if args[0] == "version" || args[0] == "--version" {
		fmt.Println(version)
		return nil
	}
	exe, _ := os.Executable()
	wd, _ := os.Getwd()
	root, err := findRoot(filepath.Dir(exe), wd)
	if err != nil {
		return err
	}
	in := Install{Root: root}
	switch args[0] {
	case "doctor":
		printDoctor(os.Stdout, detect(root))
		return nil
	case "install":
		return cmdInstall(in, args[1:])
	case "start":
		return cmdStart(in, args[1:])
	case "stop":
		return cmdStop(in)
	case "status":
		return cmdStatus(in)
	case "update":
		return cmdUpdate(in)
	case "uninstall":
		return cmdUninstall(in, os.Stdin)
	case "bundle":
		return cmdBundle(in, args[1:])
	}
	return fmt.Errorf("unknown command %q (firmlab help)", args[0])
}

const usage = `FirmLab · launcher

  firmlab doctor                 what this computer has, and the profile to install
  firmlab install [--profile P]  P = lite (no Docker), standard (compile and emulate), full (+ PhD Radrigan, the tutor)
          [--from bundle.tar]        install from an offline bundle (USB stick) instead of the network
  firmlab start [--server URL]   open the platform (URL: your course server, for the heavy parts)
          [--seccion S]              S = colegio or universidad: only that section; libre: both (the default)
  firmlab stop | status
  firmlab update                 a newer version; keeps your progress and your boards
  firmlab uninstall              removes what install added; asks before deleting your data
  firmlab bundle [--profile P]   (teachers) one file with everything, for computers without Internet
`

// chooseProfile: what doctor recommends, or Lite when this download is the Lite archive (it has
// no services to install), instead of failing on a profile the student did not ask for.
func chooseProfile(m Machine, hasServices bool) Recommendation {
	r := recommend(m)
	if r.Profile != "lite" && !hasServices {
		return Recommendation{"lite", "this download is the Lite archive; for " + r.Profile + " (" + r.Why + "), download the full archive"}
	}
	return r
}

func validProfile(p string) bool { return p == "lite" || p == "standard" || p == "full" }

func cmdInstall(in Install, args []string) error {
	fs := flag.NewFlagSet("install", flag.ContinueOnError)
	profile := fs.String("profile", "", "lite, standard or full (default: what doctor recommends)")
	from := fs.String("from", "", "an offline bundle made with `firmlab bundle`")
	if err := fs.Parse(args); err != nil {
		return err
	}
	m := detect(in.Root)
	if *profile == "" {
		r := chooseProfile(m, in.HasServices() || *from != "")
		*profile = r.Profile
		fmt.Printf("Profile: %s (%s)\n", r.Profile, r.Why)
	}
	if !validProfile(*profile) {
		return fmt.Errorf("unknown profile %q: lite, standard or full", *profile)
	}
	if *from != "" {
		if err := unpackBundle(in, *from); err != nil {
			return err
		}
	}
	if !exists(filepath.Join(in.WebDir(), "index.html")) {
		return errors.New("the built guide is missing (web/ in a release, apps/web/dist in a clone): download the release archive, or run `make build`")
	}
	state := in.LoadState()
	state.Profile = *profile
	state.Backend = m.Backend
	if *profile != "lite" {
		if !m.Docker {
			return errors.New("the " + *profile + " profile needs Docker, which does not answer here (firmlab doctor)")
		}
		if !in.HasServices() {
			return errors.New("this download is the Lite release: the " + *profile + " profile needs the full archive")
		}
		if err := installServices(in, state, *from != ""); err != nil {
			return err
		}
	}
	if err := in.SaveState(state); err != nil {
		return err
	}
	fmt.Printf("\nInstalled: %s. Next: firmlab start\n", *profile)
	return nil
}

// installServices builds the images (or uses the bundle's), downloads the toolchains and, for
// Full, the tutor's models and its index: the same steps as `make bootstrap` and `make
// assistant-models` + `make assistant-index`.
func installServices(in Install, state State, fromBundle bool) error {
	if !fromBundle {
		images, err := readImages(filepath.Join(in.Root, "infra", "images.tsv"))
		if err != nil {
			return err
		}
		for _, img := range imagesFor(images, state.Profile) {
			if err := dockerRun(in.Root, "build", "-q", "-t", img.Tag, "-f", img.Dockerfile, img.Context); err != nil {
				return fmt.Errorf("building %s: %w", img.Tag, err)
			}
		}
	}
	c := compose{in: in, backend: state.Backend, state: state}
	if !exists(filepath.Join(in.Root, ".cache", "platformio", "packages")) || !fromBundle {
		if err := c.run("run", "--rm", "-T", "-w", "/repo", "build-worker", "sh", "tools/toolchains.sh"); err != nil {
			return fmt.Errorf("downloading the toolchains: %w", err)
		}
	}
	if state.Profile == "full" {
		if !fromBundle {
			if err := c.run("--profile", "ollama-pull", "run", "--rm", "-T", "ollama-pull"); err != nil {
				return fmt.Errorf("downloading the tutor's models: %w", err)
			}
		}
		if err := c.run("--profile", "ollama", "up", "-d", "ollama"); err != nil {
			return err
		}
		if err := c.run("run", "--rm", "--no-deps", "-T", "api", "python3", "-m", "firmlab_api.assistant.index"); err != nil {
			return fmt.Errorf("building the tutor's index: %w", err)
		}
	}
	return nil
}

func cmdStart(in Install, args []string) error {
	fs := flag.NewFlagSet("start", flag.ContinueOnError)
	server := fs.String("server", "", "your course server, for compiling, emulation and PhD Radrigan")
	noBrowser := fs.Bool("no-browser", false, "do not open the browser")
	section := fs.String("seccion", "", "colegio or universidad: show only that section; libre: both")
	if err := fs.Parse(args); err != nil {
		return err
	}
	switch *section {
	case "":
	case "colegio", "universidad":
	case "libre":
		*section = "-"
	default:
		return fmt.Errorf("--seccion %q: use colegio, universidad or libre", *section)
	}
	state := in.LoadState()
	if state.Profile == "" {
		return errors.New("not installed yet: firmlab install")
	}
	if *server != "" {
		state.Server = *server
	}
	// Remembered like the server: a school's computers keep their section across starts.
	if *section == "-" {
		state.Section = ""
	} else if *section != "" {
		state.Section = *section
	}
	var err error
	// The same port as last time when it is free: the browser keeps the progress per address.
	if state.Port, err = freePort(orPort(state.Port, 5180)); err != nil {
		return err
	}
	apiPort, runnerPort := 0, 0
	if state.Profile != "lite" {
		if state.APIPort, err = freePort(orPort(state.APIPort, 8000)); err != nil {
			return err
		}
		if state.RunnerPort, err = freePort(orPort(state.RunnerPort, state.APIPort+1)); err != nil {
			return err
		}
		c := compose{in: in, backend: state.Backend, state: state}
		up := append(profileFlags(state.Profile), "up", "-d", "--no-build")
		if err := c.run(append(up, services(state.Profile)...)...); err != nil {
			return fmt.Errorf("starting the services: %w", err)
		}
		apiPort, runnerPort = state.APIPort, state.RunnerPort
	}
	state.PID = os.Getpid()
	if err := in.SaveState(state); err != nil {
		return err
	}
	srv := newServer(state.Port, guideHandler(in.WebDir(), state.Server, state.Section, apiPort, runnerPort))
	address := fmt.Sprintf("http://127.0.0.1:%d/", state.Port)
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	fmt.Printf("\nFirmLab (%s) at %s\nKeep this window open; close it or press Ctrl+C to stop.\n", state.Profile, address)
	if !*noBrowser {
		openBrowser(address)
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	select {
	case err := <-errc:
		return err
	case <-stop:
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	return stopServices(in, in.LoadState())
}

func orPort(p, d int) int {
	if p > 0 {
		return p
	}
	return d
}

func stopServices(in Install, state State) error {
	state.PID = 0
	_ = in.SaveState(state)
	if state.Profile == "lite" || state.Profile == "" {
		return nil
	}
	c := compose{in: in, backend: state.Backend, state: state}
	return c.run(append(profileFlags(state.Profile), "stop")...)
}

func cmdStop(in Install) error {
	state := in.LoadState()
	if state.PID > 0 && state.PID != os.Getpid() {
		if p, err := os.FindProcess(state.PID); err == nil {
			_ = p.Signal(os.Interrupt)
			if runtime.GOOS == "windows" {
				_ = p.Kill()
			}
		}
	}
	return stopServices(in, state)
}

func cmdStatus(in Install) error {
	state := in.LoadState()
	if state.Profile == "" {
		fmt.Println("Not installed. Next: firmlab doctor, then firmlab install")
		return nil
	}
	fmt.Printf("Profile: %s · version %s\n", state.Profile, version)
	if state.Server != "" {
		fmt.Printf("Course server: %s\n", state.Server)
	}
	address := fmt.Sprintf("http://127.0.0.1:%d/", orPort(state.Port, 5180))
	client := http.Client{Timeout: 2 * time.Second}
	if resp, err := client.Get(address); err == nil {
		resp.Body.Close()
		fmt.Printf("Running at %s\n", address)
	} else {
		fmt.Println("Stopped. Next: firmlab start")
	}
	if state.Profile != "lite" {
		c := compose{in: in, backend: state.Backend, state: state}
		return c.run(append(profileFlags(state.Profile), "ps", "--format", "table {{.Service}}\t{{.Status}}")...)
	}
	return nil
}

// cmdUpdate: a clone pulls; a release says where the new archive goes. The reader's progress
// lives in the browser (same address: same port) and the boards they added in .cache/boards:
// neither is touched.
func cmdUpdate(in Install) error {
	state := in.LoadState()
	if in.IsLegacy() {
		// Installed before the rename: the services run as the old compose project. Stop them (the
		// data lives in bind mounts under .cache, untouched) and keep the state under the new name.
		if in.HasServices() && state.Profile != "" && state.Profile != "lite" {
			c := compose{in: in, backend: state.Backend, state: state}
			_ = c.run(append(append([]string{"-p", legacyProject}, profileFlags(state.Profile)...), "down")...)
		}
		state.PID = 0
		if err := in.SaveState(state); err != nil {
			return err
		}
		fmt.Println("Renamed: this install is now FirmLab (state in .firmlab/; the old .embedded-ia/ can be deleted).")
	}
	if exists(filepath.Join(in.Root, ".git")) {
		cmd := exec.Command("git", "pull", "--ff-only")
		cmd.Dir, cmd.Stdout, cmd.Stderr = in.Root, os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil {
			return fmt.Errorf("git pull: %w (local changes? see `git status`)", err)
		}
	} else {
		fmt.Println("This is a release: unpack the new archive over this folder (or install --from a bundle), then run update again.")
	}
	if state.Profile == "" || state.Profile == "lite" {
		return nil
	}
	return installServices(in, state, false)
}

// cmdUninstall removes what install added (containers, the images of infra/images.tsv, the
// tutor's models) and asks before deleting the reader's own data (boards they added).
func cmdUninstall(in Install, input *os.File) error {
	state := in.LoadState()
	_ = cmdStop(in)
	reader := bufio.NewReader(input)
	ask := func(q string) bool {
		fmt.Print(q + " [y/N] ")
		answer, _ := reader.ReadString('\n')
		answer = strings.ToLower(strings.TrimSpace(answer))
		return answer == "y" || answer == "yes" || answer == "s" || answer == "si" || answer == "sí"
	}
	if in.HasServices() && state.Profile != "lite" && state.Profile != "" {
		c := compose{in: in, backend: state.Backend, state: state}
		_ = c.run("--profile", "api", "--profile", "runner", "--profile", "ollama", "down")
		if images, err := readImages(filepath.Join(in.Root, "infra", "images.tsv")); err == nil {
			for _, img := range imagesFor(images, "standard") {
				_ = dockerRun(in.Root, "image", "rm", img.Tag)
			}
		}
		if exists(filepath.Join(in.Root, ".cache", "ollama")) && ask("Delete the tutor's downloaded models (.cache/ollama, several GB)?") {
			_ = os.RemoveAll(filepath.Join(in.Root, ".cache", "ollama"))
		}
		if ask("Delete the downloaded toolchains (.cache/platformio, several GB)?") {
			_ = os.RemoveAll(filepath.Join(in.Root, ".cache", "platformio"))
		}
	}
	if exists(filepath.Join(in.Root, ".cache", "boards")) && ask("Delete the boards you added (.cache/boards)? They cannot be recovered") {
		_ = os.RemoveAll(filepath.Join(in.Root, ".cache", "boards"))
	}
	_ = os.RemoveAll(filepath.Join(in.Root, ".firmlab"))
	_ = os.RemoveAll(filepath.Join(in.Root, legacyStateDir))
	fmt.Println("Done. Your reading progress lives in the browser: export it from Settings before clearing the browser's data.")
	return nil
}

func openBrowser(address string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", address)
	case "darwin":
		cmd = exec.Command("open", address)
	default:
		cmd = exec.Command("xdg-open", address)
	}
	if err := cmd.Start(); err != nil {
		fmt.Println("Open this address in your browser:", address)
	}
}
