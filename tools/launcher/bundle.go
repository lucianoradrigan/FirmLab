package main

import (
	"archive/tar"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// An offline bundle (Etapa 12.4) for a lab without Internet: one .tar on a USB stick with what
// `install` would otherwise download. It goes over an unpacked release (or a clone):
//
//	images.tar                docker save of the profile's images (and Ollama's, for Full)
//	cache/platformio/...      the toolchains (.cache/platformio)
//	cache/ollama/...          Full: the tutor's models (.cache/ollama)
//	cache/assistant/...       Full: the tutor's index (.cache/assistant)
//	BUNDLE                    profile and launcher version
//
// Uncompressed on purpose: images, toolchains and models are compressed already.

func bundleDirs(profile string) []string {
	dirs := []string{"platformio"}
	if profile == "full" {
		dirs = append(dirs, "ollama", "assistant")
	}
	return dirs
}

func cmdBundle(in Install, args []string) error {
	fs := flag.NewFlagSet("bundle", flag.ContinueOnError)
	profile := fs.String("profile", "standard", "standard or full")
	out := fs.String("out", "", "the bundle file (default: embedded-ia-<version>-<profile>.tar)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *profile != "standard" && *profile != "full" {
		return errors.New("a bundle is for the standard or full profile (Lite is the release archive itself)")
	}
	if *out == "" {
		*out = fmt.Sprintf("embedded-ia-%s-%s.tar", version, *profile)
	}
	images, err := readImages(filepath.Join(in.Root, "infra", "images.tsv"))
	if err != nil {
		return err
	}
	tags := []string{}
	for _, img := range imagesFor(images, *profile) {
		tags = append(tags, img.Tag)
	}
	if *profile == "full" {
		tags = append(tags, ollamaImage(in))
	}
	tmp, err := os.CreateTemp("", "embedded-ia-images-*.tar")
	if err != nil {
		return err
	}
	tmp.Close()
	defer os.Remove(tmp.Name())
	if err := dockerRun(in.Root, append([]string{"save", "-o", tmp.Name()}, tags...)...); err != nil {
		return fmt.Errorf("docker save: %w (are the images built? embedded-ia install --profile %s)", err, *profile)
	}
	f, err := os.Create(*out)
	if err != nil {
		return err
	}
	defer f.Close()
	tw := tar.NewWriter(f)
	if err := addFile(tw, tmp.Name(), "images.tar"); err != nil {
		return err
	}
	for _, dir := range bundleDirs(*profile) {
		src := filepath.Join(in.Root, ".cache", dir)
		if !exists(src) {
			return fmt.Errorf("%s is missing: install the %s profile first", src, *profile)
		}
		if err := addTree(tw, src, "cache/"+dir); err != nil {
			return err
		}
	}
	meta := fmt.Sprintf("profile=%s\nversion=%s\n", *profile, version)
	if err := tw.WriteHeader(&tar.Header{Name: "BUNDLE", Mode: 0o644, Size: int64(len(meta))}); err != nil {
		return err
	}
	if _, err := io.WriteString(tw, meta); err != nil {
		return err
	}
	if err := tw.Close(); err != nil {
		return err
	}
	fmt.Printf("Bundle: %s\nOn the other computer: unpack the release, then  embedded-ia install --profile %s --from %s\n", *out, *profile, filepath.Base(*out))
	return nil
}

// ollamaImage: the model server's image as compose names it (OLLAMA_IMAGE or the pinned default).
func ollamaImage(in Install) string {
	if img := os.Getenv("OLLAMA_IMAGE"); img != "" {
		return img
	}
	data, _ := os.ReadFile(filepath.Join(in.Root, "infra", "compose.yaml"))
	for _, line := range strings.Split(string(data), "\n") {
		if i := strings.Index(line, "${OLLAMA_IMAGE:-"); i >= 0 {
			rest := line[i+len("${OLLAMA_IMAGE:-"):]
			if j := strings.Index(rest, "}"); j > 0 {
				return rest[:j]
			}
		}
	}
	return "ollama/ollama"
}

func addFile(tw *tar.Writer, src, name string) error {
	f, err := os.Open(src)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: info.Size(), ModTime: info.ModTime()}); err != nil {
		return err
	}
	_, err = io.Copy(tw, f)
	return err
}

func addTree(tw *tar.Writer, src, prefix string) error {
	return filepath.WalkDir(src, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, path)
		name := prefix + "/" + filepath.ToSlash(rel)
		info, err := d.Info()
		if err != nil {
			return err
		}
		switch {
		case d.IsDir():
			return tw.WriteHeader(&tar.Header{Name: name + "/", Typeflag: tar.TypeDir, Mode: 0o755, ModTime: info.ModTime()})
		case info.Mode()&fs.ModeSymlink != 0:
			target, err := os.Readlink(path)
			if err != nil {
				return err
			}
			return tw.WriteHeader(&tar.Header{Name: name, Typeflag: tar.TypeSymlink, Linkname: target, Mode: 0o777})
		case info.Mode().IsRegular():
			h, err := tar.FileInfoHeader(info, "")
			if err != nil {
				return err
			}
			h.Name, h.Uname, h.Gname, h.Uid, h.Gid = name, "", "", 0, 0
			if err := tw.WriteHeader(h); err != nil {
				return err
			}
			f, err := os.Open(path)
			if err != nil {
				return err
			}
			defer f.Close()
			_, err = io.Copy(tw, f)
			return err
		}
		return nil
	})
}

// unpackBundle puts a bundle's caches in .cache/ and loads its images. Entries are checked so a
// damaged or hostile file cannot write outside .cache/ (no "..", no absolute paths, links only
// inside their own tree).
func unpackBundle(in Install, bundle string) error {
	f, err := os.Open(bundle)
	if err != nil {
		return err
	}
	defer f.Close()
	cache := filepath.Join(in.Root, ".cache")
	tr := tar.NewReader(f)
	loaded := false
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return fmt.Errorf("reading the bundle: %w", err)
		}
		switch {
		case h.Name == "BUNDLE":
			continue
		case h.Name == "images.tar":
			if err := loadImages(in, tr); err != nil {
				return err
			}
			loaded = true
			continue
		}
		rel, ok := strings.CutPrefix(h.Name, "cache/")
		target := filepath.Join(cache, filepath.FromSlash(rel))
		if !ok || !insideDir(cache, target) {
			return fmt.Errorf("the bundle has an entry outside .cache/: %q", h.Name)
		}
		switch h.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
		case tar.TypeSymlink:
			if filepath.IsAbs(h.Linkname) || !insideDir(cache, filepath.Join(filepath.Dir(target), h.Linkname)) {
				return fmt.Errorf("the bundle has a link that points outside .cache/: %q", h.Name)
			}
			_ = os.Remove(target)
			if err := os.Symlink(h.Linkname, target); err != nil {
				return err
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			out, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, fs.FileMode(h.Mode)&0o755|0o600)
			if err != nil {
				return err
			}
			_, err = io.Copy(out, tr)
			out.Close()
			if err != nil {
				return err
			}
		}
	}
	if !loaded {
		return errors.New("the bundle has no images.tar")
	}
	return nil
}

func insideDir(dir, path string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}

func loadImages(in Install, r io.Reader) error {
	fmt.Println("  $ docker load")
	cmd := exec.Command("docker", "load")
	cmd.Dir, cmd.Stdin, cmd.Stdout, cmd.Stderr = in.Root, r, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("docker load: %w", err)
	}
	return nil
}
