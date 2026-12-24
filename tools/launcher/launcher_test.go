package main

import (
	"archive/tar"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestImagesComeFromTheSharedList(t *testing.T) {
	images, err := readImages(filepath.Join("..", "..", "infra", "images.tsv"))
	if err != nil {
		t.Fatal(err)
	}
	standard := imagesFor(images, "standard")
	tags := map[string]bool{}
	for _, img := range standard {
		tags[img.Tag] = true
		if !exists(filepath.Join("..", "..", img.Dockerfile)) || !exists(filepath.Join("..", "..", img.Context)) {
			t.Errorf("%s: %s or %s does not exist", img.Tag, img.Dockerfile, img.Context)
		}
	}
	for _, want := range []string{"firmlab/runner:dev", "firmlab/kicad-worker:dev", "firmlab/build-worker:dev"} {
		if !tags[want] {
			t.Errorf("standard profile lacks %s", want)
		}
	}
	if tags["firmlab/web:dev"] || len(imagesFor(images, "lite")) != 0 {
		t.Error("a student install must not build the dev server, and Lite builds nothing")
	}
}

func TestFindsTheInstallFromASubfolder(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "web", "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "web", "index.html"), []byte("<!doctype html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	got, err := findRoot(filepath.Join(root, "web", "assets"))
	if err != nil || got != root {
		t.Fatalf("findRoot = %q, %v; want %q", got, err, root)
	}
	if _, err := findRoot(t.TempDir()); err == nil {
		t.Error("an empty folder is not an install")
	}
}

func TestRoutesFollowTheDeployment(t *testing.T) {
	for path, runner := range map[string]bool{
		"/api/build": true, "/api/build/abc/firmware": true, "/api/runner/health": true, "/api/emulate": true,
		"/api/health": false, "/api/assistant/chat": false, "/api/buildings": false,
	} {
		if isRunnerPath(path) != runner {
			t.Errorf("isRunnerPath(%q) = %v", path, !runner)
		}
	}
}

func TestLiteServesTheGuideAndItsConfig(t *testing.T) {
	web := t.TempDir()
	if err := os.WriteFile(filepath.Join(web, "index.html"), []byte("guide"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := guideHandler(web, "https://course.example.edu", "", 0, 0)
	get := func(path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec
	}
	if rec := get("/"); rec.Code != 200 || !strings.Contains(rec.Body.String(), "guide") || rec.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("index: %d %q %q", rec.Code, rec.Body.String(), rec.Header().Get("Cache-Control"))
	}
	if rec := get("/local-config.json"); rec.Body.String() != `{"server":"https://course.example.edu","lite":true}` {
		t.Errorf("local-config.json = %q", rec.Body.String())
	}
	if rec := get("/api/runner/health"); rec.Code != http.StatusServiceUnavailable {
		t.Errorf("Lite has no services: got %d", rec.Code)
	}
	// Etapa 24.1: a school's launcher fixes the Colegio section for its guide.
	school := guideHandler(web, "", "colegio", 0, 0)
	rec := httptest.NewRecorder()
	school.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/local-config.json", nil))
	if rec.Body.String() != `{"server":"","section":"colegio","lite":true}` {
		t.Errorf("local-config.json with a section = %q", rec.Body.String())
	}
}

func TestStandardProxiesEachPathToItsService(t *testing.T) {
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "api "+r.URL.Path) }))
	defer api.Close()
	runner := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "runner "+r.URL.Path) }))
	defer runner.Close()
	h := guideHandler(t.TempDir(), "", "", port(t, api.URL), port(t, runner.URL))
	// "lite" only without services: the guide keeps asking for the ones that are there.
	for path, want := range map[string]string{"/api/health": "api /api/health", "/api/build": "runner /api/build", "/local-config.json": `{"server":""}`} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Body.String() != want {
			t.Errorf("%s → %q, want %q", path, rec.Body.String(), want)
		}
	}
}

func port(t *testing.T, raw string) int {
	t.Helper()
	var p int
	if _, err := fmtSscan(raw[strings.LastIndex(raw, ":")+1:], &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestRecommendsByWhatTheComputerHas(t *testing.T) {
	cases := []struct {
		m    Machine
		want string
	}{
		{Machine{Docker: false, MemoryMB: 32000, FreeDiskGB: 100, Backend: "cpu"}, "lite"},
		{Machine{Docker: true, MemoryMB: 32000, FreeDiskGB: 5, Backend: "cpu"}, "lite"},
		// With Docker the tutor is always installed, slow or not (2026-12-15).
		{Machine{Docker: true, MemoryMB: 8000, FreeDiskGB: 100, Backend: "cpu"}, "full"},
		{Machine{Docker: true, MemoryMB: 12000, FreeDiskGB: 100, Backend: "cpu"}, "full"},
		{Machine{Docker: true, MemoryMB: 0, FreeDiskGB: -1, Backend: "cpu"}, "full"},
		{Machine{Docker: true, MemoryMB: 32000, FreeDiskGB: 18, Backend: "cpu"}, "standard"},
		{Machine{Docker: true, MemoryMB: 16384, FreeDiskGB: 100, Backend: "cpu"}, "full"},
		{Machine{Docker: true, MemoryMB: 8000, FreeDiskGB: 100, Backend: "nvidia"}, "full"},
	}
	for _, c := range cases {
		if got := recommend(c.m).Profile; got != c.want {
			t.Errorf("recommend(%+v) = %s, want %s", c.m, got, c.want)
		}
	}
	docker := Machine{Docker: true, MemoryMB: 8000, FreeDiskGB: 100, Backend: "cpu"}
	if chooseProfile(docker, true).Profile != "full" || chooseProfile(docker, false).Profile != "lite" {
		t.Error("with Docker the full archive installs Full; the Lite archive installs Lite instead of failing")
	}
	if backendFor(Machine{Docker: true, NvidiaRuntime: true}) != "nvidia" || backendFor(Machine{Docker: true, NvidiaGPU: "RTX"}) != "cpu" {
		t.Error("a GPU counts only when Docker reaches it (tools/doctor.sh's rule)")
	}
}

func TestABundleCannotWriteOutsideItsCache(t *testing.T) {
	for _, entry := range []tar.Header{
		{Name: "cache/../../evil", Typeflag: tar.TypeReg},
		{Name: "elsewhere/file", Typeflag: tar.TypeReg},
		{Name: "cache/platformio/link", Typeflag: tar.TypeSymlink, Linkname: "/etc/passwd"},
		{Name: "cache/platformio/link", Typeflag: tar.TypeSymlink, Linkname: "../../../outside"},
	} {
		var buf bytes.Buffer
		tw := tar.NewWriter(&buf)
		entry.Mode = 0o644
		if err := tw.WriteHeader(&entry); err != nil {
			t.Fatal(err)
		}
		tw.Close()
		root := t.TempDir()
		file := filepath.Join(root, "b.tar")
		if err := os.WriteFile(file, buf.Bytes(), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := unpackBundle(Install{Root: root}, file); err == nil || !strings.Contains(err.Error(), "outside .cache") {
			t.Errorf("%q → %v, want a refusal", entry.Name, err)
		}
	}
}

func TestStateKeepsThePort(t *testing.T) {
	in := Install{Root: t.TempDir()}
	if err := in.SaveState(State{Profile: "lite", Port: 5181}); err != nil {
		t.Fatal(err)
	}
	if s := in.LoadState(); s.Port != 5181 || s.Profile != "lite" {
		t.Errorf("state = %+v", s)
	}
}

func fmtSscan(s string, p *int) (int, error) { return fmt.Sscan(s, p) }

// Etapa 13.1: an install made before the rename keeps its profile and port, and update moves
// the state to the new folder.
func TestUpdateOverAnInstallWithTheOldName(t *testing.T) {
	root := t.TempDir()
	in := Install{Root: root}
	if err := os.MkdirAll(filepath.Join(root, legacyStateDir), 0o755); err != nil {
		t.Fatal(err)
	}
	old := []byte(`{"profile":"lite","port":5190}`)
	if err := os.WriteFile(filepath.Join(root, legacyStateDir, "state.json"), old, 0o644); err != nil {
		t.Fatal(err)
	}
	if !in.IsLegacy() {
		t.Fatal("an install with only .embedded-ia/state.json is legacy")
	}
	if s := in.LoadState(); s.Profile != "lite" || s.Port != 5190 {
		t.Fatalf("legacy state not read: %+v", s)
	}
	if err := cmdUpdate(in); err != nil {
		t.Fatal(err)
	}
	if in.IsLegacy() || !exists(filepath.Join(root, ".firmlab", "state.json")) {
		t.Fatal("update must write the state under .firmlab")
	}
	if s := in.LoadState(); s.Profile != "lite" || s.Port != 5190 {
		t.Fatalf("state changed by the update: %+v", s)
	}
}
