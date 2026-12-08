//go:build windows

package main

import "os"

func socketGroup(os.FileInfo) int { return 0 }
