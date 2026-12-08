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

// recommend: Lite without Docker; Full only with room for the tutor's model (16 GB of memory, or
// a GPU path); Standard otherwise, with Dr. Siete from the course server. The tutor's model is
// chosen by the evaluation, not by size: no small model passed it (docs/asistente.md, Etapa 11),
// so a laptop with less memory uses the course server for the tutor instead of a worse tutor.
func recommend(m Machine) Recommendation {
	switch {
	case !m.Docker:
		return Recommendation{"lite", "Docker is not installed: the guide, lessons, simulations, the Arduino emulator, theory and PCB tutorials work without it"}
	case m.FreeDiskGB >= 0 && m.FreeDiskGB < 15:
		return Recommendation{"lite", fmt.Sprintf("only %d GB free: Standard needs about 15 GB", m.FreeDiskGB)}
	case m.Backend != "cpu" || m.MemoryMB >= 16000:
		return Recommendation{"full", "enough memory (or a GPU) for Dr. Siete's local model"}
	default:
		return Recommendation{"standard", "Dr. Siete's model needs 16 GB of memory or a GPU: use it from the course server (Settings)"}
	}
}

func printDoctor(w io.Writer, m Machine) {
	line := func(ok bool, text string) {
		mark := "[ok]     "
		if !ok {
			mark = "[missing]"
		}
		fmt.Fprintf(w, "  %s %s\n", mark, text)
	}
	fmt.Fprintln(w, "Embedded IA · doctor")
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
	fmt.Fprintf(w, "  → embedded-ia install --profile %s\n", r.Profile)
}
