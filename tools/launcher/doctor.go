package main

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
	"strings"
)

// Machine is what doctor finds. The backend rules are tools/doctor.sh's (make doctor), so a
// developer and a student get the same answer: a GPU path only when it is ready, CPU otherwise.
type Machine struct {
	OS, Arch      string
	WSL           bool
	MemoryMB      int64 // 0 when unknown
	FreeDiskGB    int64 // -1 when unknown
	Docker        bool
	DockerVersion string
	NvidiaRuntime bool
	NvidiaGPU     string // name and memory from nvidia-smi, "" if none
	AMD           bool   // /dev/kfd (ROCm)
	Backend       string
}

func detect(root string) Machine {
	m := Machine{OS: runtime.GOOS, Arch: runtime.GOARCH, MemoryMB: memoryMB(), FreeDiskGB: freeDiskGB(root)}
	if data, err := os.ReadFile("/proc/version"); err == nil && strings.Contains(strings.ToLower(string(data)), "microsoft") {
		m.WSL = true
	}
	if out, err := exec.Command("docker", "info", "--format", "{{.ServerVersion}} {{json .Runtimes}}").Output(); err == nil {
		m.Docker = true
		text := strings.TrimSpace(string(out))
		m.DockerVersion, _, _ = strings.Cut(text, " ")
		m.NvidiaRuntime = strings.Contains(strings.ToLower(text), "nvidia")
	}
	if out, err := exec.Command("nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader").Output(); err == nil {
		m.NvidiaGPU = strings.TrimSpace(strings.SplitN(string(out), "\n", 2)[0])
	}
	m.AMD = m.OS == "linux" && exists("/dev/kfd") && exists("/dev/dri")
	m.Backend = backendFor(m)
	return m
}

// backendFor: the LLM_BACKEND `make web-ai` would pick (tools/doctor.sh --backend).
func backendFor(m Machine) string {
	switch {
	case m.Docker && m.NvidiaRuntime:
		return "nvidia"
	case m.Docker && (m.WSL || m.OS == "windows") && m.NvidiaGPU != "":
		// Docker Desktop on WSL2 exposes NVIDIA GPUs without a named runtime.
		return "nvidia"
	case m.AMD:
		return "amd"
	default:
		return "cpu"
	}
}

// Recommendation is the profile doctor suggests, with the reason in plain words.
type Recommendation struct {
	Profile string
	Why     string
}

// recommend: with Docker, Full, so the tutor (PhD Radrigan) is always installed with the rest; Lite
// only without Docker or without room for Standard. Standard stays an explicit choice
// (--profile standard), and is recommended only when there is room for it but not for the tutor's
// models. A computer without a GPU or 16 GB of memory still gets the tutor (the owner's decision of
// 2026-12-15): it answers slowly there, and the reason says so. No smaller model passed the
// tutor's evaluation (docs/asistente.md, Etapa 11), so the model is the same everywhere.
func recommend(m Machine) Recommendation {
	switch {
	case !m.Docker:
		return Recommendation{"lite", "Docker is not installed: the guide, lessons, simulations, the Arduino emulator, theory and PCB tutorials work without it"}
	case m.FreeDiskGB >= 0 && m.FreeDiskGB < 15:
		return Recommendation{"lite", fmt.Sprintf("only %d GB free: Standard needs about 15 GB", m.FreeDiskGB)}
	case m.FreeDiskGB >= 0 && m.FreeDiskGB < fullDiskGB:
		return Recommendation{"standard", fmt.Sprintf("only %d GB free: PhD Radrigan's models need about %d GB in all; use it from the course server (Settings)", m.FreeDiskGB, fullDiskGB)}
	case m.Backend != "cpu" || m.MemoryMB >= 16000:
		return Recommendation{"full", "everything, with PhD Radrigan, the tutor, running fast on this computer"}
	case m.MemoryMB > 0 && m.MemoryMB < 10000:
		return Recommendation{"full", "everything, with PhD Radrigan, the tutor; with less than 10 GB of memory its model may not load, and then the course server (Settings) answers instead"}
	default:
		return Recommendation{"full", "everything, with PhD Radrigan, the tutor; without a GPU or 16 GB of memory it answers slowly"}
	}
}

// fullDiskGB: free disk Full needs (about 17 GB installed) with some room left.
const fullDiskGB = 22

func printDoctor(w io.Writer, m Machine) {
	line := func(ok bool, text string) {
		mark := "[ok]     "
		if !ok {
			mark = "[missing]"
		}
		fmt.Fprintf(w, "  %s %s\n", mark, text)
	}
	fmt.Fprintln(w, "FirmLab · doctor")
	system := m.OS + "/" + m.Arch
	if m.WSL {
		system += " (WSL2)"
	}
	fmt.Fprintf(w, "  [info]    system: %s\n", system)
	if m.MemoryMB > 0 {
		line(m.MemoryMB >= 8000, fmt.Sprintf("memory: %d GB", m.MemoryMB/1024))
	}
	if m.FreeDiskGB >= 0 {
		line(m.FreeDiskGB >= 15, fmt.Sprintf("free disk: %d GB", m.FreeDiskGB))
	}
	if m.Docker {
		line(true, "Docker "+m.DockerVersion)
	} else {
		line(false, "Docker (only for the Standard and Full profiles): https://docs.docker.com/get-docker/")
	}
	if m.NvidiaGPU != "" {
		fmt.Fprintf(w, "  [info]    NVIDIA GPU: %s\n", m.NvidiaGPU)
		if m.Backend != "nvidia" {
			line(false, "Docker cannot reach the GPU: install nvidia-container-toolkit (Linux), or use Docker Desktop with WSL2 (Windows)")
		}
	}
	fmt.Fprintf(w, "  [info]    LLM_BACKEND: %s\n", m.Backend)
	r := recommend(m)
	fmt.Fprintf(w, "\nRecommended profile: %s (%s)\n", r.Profile, r.Why)
	fmt.Fprintf(w, "  → firmlab install --profile %s\n", r.Profile)
}
