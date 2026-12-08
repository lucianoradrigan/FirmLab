//go:build !windows

package main

import (
	"os"
	"syscall"
)

func socketGroup(st os.FileInfo) int {
	if sys, ok := st.Sys().(*syscall.Stat_t); ok {
		return int(sys.Gid)
	}
	return 0
}
