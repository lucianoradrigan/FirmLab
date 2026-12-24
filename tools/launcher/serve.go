package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"strings"
	"time"
)

// Routes to the services, as in the deployment's Caddyfile: the runner's paths go to the runner,
// every other /api path to the API.
func isRunnerPath(p string) bool {
	return p == "/api/build" || strings.HasPrefix(p, "/api/build/") || strings.HasPrefix(p, "/api/runner/") || p == "/api/emulate"
}

// guideHandler serves the built guide, the launcher's local-config.json and, when the Standard or
// Full services run, /api through to them (so the guide and its services share one origin).
func guideHandler(webDir, server, section string, apiPort, runnerPort int) http.Handler {
	mux := http.NewServeMux()
	config, _ := json.Marshal(struct {
		Server  string `json:"server"`
		Section string `json:"section,omitempty"`
		// Lite has no services: the guide does not ask for their health, which would only fill the
		// console with errors.
		Lite bool `json:"lite,omitempty"`
	}{server, section, apiPort <= 0 || runnerPort <= 0})
	mux.HandleFunc("/local-config.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(config)
	})
	if apiPort > 0 && runnerPort > 0 {
		api := proxyTo(apiPort)
		runner := proxyTo(runnerPort)
		mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
			if isRunnerPath(r.URL.Path) {
				runner.ServeHTTP(w, r)
				return
			}
			api.ServeHTTP(w, r)
		})
	} else {
		mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
			// Lite: no services here. The guide explains what to install (ServiceMissing).
			http.Error(w, `{"detail":"not installed: Lite profile"}`, http.StatusServiceUnavailable)
		})
	}
	files := http.FileServer(http.Dir(webDir))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// index.html and the service worker are always revalidated, so an update shows on reload.
		switch path.Base(r.URL.Path) {
		case "/", ".", "index.html", "sw.js", "registerSW.js", "manifest.webmanifest":
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
	return securityHeaders(mux)
}

func proxyTo(port int) *httputil.ReverseProxy {
	target := &url.URL{Scheme: "http", Host: fmt.Sprintf("127.0.0.1:%d", port)}
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.FlushInterval = -1 // PhD Radrigan answers as a stream (SSE)
	return proxy
}

// securityHeaders: the same headers as the deployment where they apply to a local page.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}

// freePort returns `want` if it is free on 127.0.0.1, otherwise the first free one after it.
func freePort(want int) (int, error) {
	for port := want; port < want+200; port++ {
		l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
		if err == nil {
			_ = l.Close()
			return port, nil
		}
	}
	return 0, fmt.Errorf("no free port from %d to %d", want, want+199)
}

func newServer(port int, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              fmt.Sprintf("127.0.0.1:%d", port),
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
}
