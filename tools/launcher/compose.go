package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
)

// compose runs `docker compose` on the same files as the Makefile (infra/compose.yaml plus the
// infra/llm/<backend>.yaml override), with the variables the Makefile exports.
type compose struct {
	in      Install
	backend string
	state   State
}

func (c compose) files() []string {
	args := []string{"compose", "-f", filepath.Join(c.in.Root, "infra", "compose.yaml")}
	if c.backend != "" && c.backend != "cpu" {
		args = append(args, "-f", filepath.Join(c.in.Root, "infra", "llm", c.backend+".yaml"))
	}
	return args
}

func (c compose) env() []string {
	env := append(os.Environ(),
		"REPO_HOST="+c.in.Root,
		"LLM_BACKEND="+orDefault(c.backend, "cpu"),
		"API_PORT="+strconv.Itoa(c.state.APIPort),
		"RUNNER_PORT="+strconv.Itoa(c.state.RunnerPort),
	)
	if runtime.GOOS != "windows" {
		env = append(env, "UID="+strconv.Itoa(os.Getuid()), "GID="+strconv.Itoa(os.Getgid()))
		if st, err := os.Stat("/var/run/docker.sock"); err == nil {
			env = append(env, "DOCKER_GID="+strconv.Itoa(socketGroup(st)))
		}
	}
	return env
}

func (c compose) run(args ...string) error {
	all := append(c.files(), args...)
	fmt.Println("  $ docker", joinArgs(all))
	cmd := exec.Command("docker", all...)
	cmd.Env = c.env()
	cmd.Dir = c.in.Root
	cmd.Stdout, cmd.Stderr, cmd.Stdin = os.Stdout, os.Stderr, os.Stdin
	return cmd.Run()
}

// services: what Standard and Full start (the guide itself is served by the launcher).
func services(profile string) []string {
	if profile == "full" {
		return []string{"api", "runner", "ollama"}
	}
	return []string{"api", "runner"}
}

func profileFlags(profile string) []string {
	flags := []string{"--profile", "api", "--profile", "runner"}
	if profile == "full" {
		flags = append(flags, "--profile", "ollama")
	}
	return flags
}

func dockerRun(dir string, args ...string) error {
	fmt.Println("  $ docker", joinArgs(args))
	cmd := exec.Command("docker", args...)
	cmd.Dir = dir
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	return cmd.Run()
}

func orDefault(s, d string) string {
	if s == "" {
		return d
	}
	return s
}

func joinArgs(args []string) string {
	out := ""
	for i, a := range args {
		if i > 0 {
			out += " "
		}
		out += a
	}
	return out
}
