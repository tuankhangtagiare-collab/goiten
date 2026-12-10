//go:build windows

package winintegration

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

const (
	runRegistryPath = `Software\Microsoft\Windows\CurrentVersion\Run`
	runValueName    = "GoiHocSinh"
)

// IsStartupEnabled checks whether Goi Hoc Sinh is registered to launch on Windows 10/11 login.
func IsStartupEnabled() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runRegistryPath, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer func() { _ = k.Close() }()

	val, _, err := k.GetStringValue(runValueName)
	return err == nil && strings.TrimSpace(val) != ""
}

// SetStartupEnabled adds or removes the HKCU Run registry entry for Windows 10 and Windows 11.
func SetStartupEnabled(enabled bool, startMinimized bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runRegistryPath, registry.SET_VALUE|registry.QUERY_VALUE)
	if err != nil {
		return fmt.Errorf("không thể truy cập Registry khởi động Windows: %w", err)
	}
	defer func() { _ = k.Close() }()

	if !enabled {
		err := k.DeleteValue(runValueName)
		if err != nil && err != registry.ErrNotExist {
			return err
		}
		return nil
	}

	exePath, err := os.Executable()
	if err != nil {
		return err
	}
	exePath, _ = filepath.Abs(exePath)

	cmd := fmt.Sprintf(`"%s"`, exePath)
	if startMinimized {
		cmd = fmt.Sprintf(`"%s" --autostart`, exePath)
	}
	return k.SetStringValue(runValueName, cmd)
}
