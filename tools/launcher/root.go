package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// Install is one copy of the platform on this computer: a clone of the repository or an unpacked
// release (the same tree), plus the launcher's state in .firmlab/state.json.
type Install struct {
	Root string
}

// State is what the launcher remembers between runs. The port matters: the guide keeps the
// reader's progress in the browser per origin, so http://127.0.0.1:<port> must not change.
type State struct {
	Profile    string `json:"profile,omitempty"`
	Port       int    `json:"port,omitempty"`
	APIPort    int    `json:"apiPort,omitempty"`
	RunnerPort int    `json:"runnerPort,omitempty"`
	Server     string `json:"server,omitempty"`
	// Etapa 24.1: the section fixed for this computer's guide (colegio, universidad), or none.
	Section string `json:"section,omitempty"`
	Backend string `json:"backend,omitempty"`
	PID     int    `json:"pid,omitempty"`
}

// findRoot looks for the install from the launcher's own folder and from the working folder,
// walking up: a folder with infra/compose.yaml (a full tree) or web/index.html (a Lite release).
func findRoot(starts ...string) (string, error) {
	for _, start := range starts {
		dir, err := filepath.Abs(start)
		if err != nil {
			continue
		}
		for {
			if exists(filepath.Join(dir, "infra", "compose.yaml")) || exists(filepath.Join(dir, "web", "index.html")) {
				return dir, nil
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	return "", errors.New("no FirmLab install here: run the launcher from the folder you downloaded")
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// WebDir is the built guide: web/ in a release, apps/web/dist in a clone (make build).
func (in Install) WebDir() string {
	if release := filepath.Join(in.Root, "web"); exists(filepath.Join(release, "index.html")) {
		return release
	}
	return filepath.Join(in.Root, "apps", "web", "dist")
}

// HasServices says whether this tree can run the Standard and Full services (a release can be Lite only).
func (in Install) HasServices() bool {
	return exists(filepath.Join(in.Root, "infra", "compose.yaml"))
}

func (in Install) statePath() string { return filepath.Join(in.Root, ".firmlab", "state.json") }

// legacyStateDir is where the launcher kept its state before the platform was renamed FirmLab
// (Etapa 13.1). It is still read, so an install made with the old name keeps its port (and the
// progress the browser keeps for that address) and its profile.
const legacyStateDir = ".embedded-ia"

// legacyProject is the docker compose project name before the rename.
const legacyProject = "embedded-ia"

func (in Install) legacyStatePath() string {
	return filepath.Join(in.Root, legacyStateDir, "state.json")
}

// IsLegacy says whether this install still has only the state written under the old name.
func (in Install) IsLegacy() bool { return !exists(in.statePath()) && exists(in.legacyStatePath()) }

func (in Install) LoadState() State {
	var s State
	path := in.statePath()
	if in.IsLegacy() {
		path = in.legacyStatePath()
	}
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &s)
	}
	return s
}

func (in Install) SaveState(s State) error {
	if err := os.MkdirAll(filepath.Dir(in.statePath()), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(in.statePath(), append(data, '\n'), 0o644)
}

// Image is one line of infra/images.tsv, the list `make images` builds too.
type Image struct {
	Tag, Dockerfile, Context, Profile string
}

func readImages(path string) ([]Image, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var out []Image
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimRight(scanner.Text(), "\r")
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		cols := strings.Split(line, "\t")
		if len(cols) != 4 {
			return nil, errors.New("infra/images.tsv: a line without 4 tab-separated columns: " + line)
		}
		out = append(out, Image{cols[0], cols[1], cols[2], cols[3]})
	}
	return out, scanner.Err()
}

// imagesFor are the images a profile needs: none for Lite, the "standard" ones for Standard and Full.
func imagesFor(all []Image, profile string) []Image {
	if profile == "lite" {
		return nil
	}
	var out []Image
	for _, img := range all {
		if img.Profile == "standard" {
			out = append(out, img)
		}
	}
	return out
}
