//go:build windows

package winintegration

import (
	"os"
	"syscall"
	"unsafe"
)

var (
	procAllowSetForeground  = user32SI.NewProc("AllowSetForegroundWindow")
	procGetForegroundWindow = user32SI.NewProc("GetForegroundWindow")
	procRegisterHotKey      = user32SI.NewProc("RegisterHotKey")
)

const (
	swShowNoActivate = 4
	swpNoActivate    = 0x0010

	modAlt      = 0x0001
	modControl  = 0x0002
	modNoRepeat = 0x4000
)

// registerHotkeys installs system-wide shortcuts that work even while PowerPoint is in slideshow mode:
//
//	Ctrl+Alt+R  gọi ngẫu nhiên      Ctrl+Alt+T  bật/tắt màn hình TV
//	Ctrl+Alt+H  mở cửa sổ app        Ctrl+Alt+B  tắt/bật màn hình đen trên TV
func registerHotkeys(hwnd uintptr) {
	mods := uintptr(modControl | modAlt | modNoRepeat)
	procRegisterHotKey.Call(hwnd, 1, mods, 0x52) // R
	procRegisterHotKey.Call(hwnd, 2, mods, 0x54) // T
	procRegisterHotKey.Call(hwnd, 3, mods, 0x48) // H
	procRegisterHotKey.Call(hwnd, 4, mods, 0x42) // B
}

// AllowAnyForeground lets other processes take the foreground back (used by the TV window so the
// teacher's control window can immediately regain focus).
func AllowAnyForeground() {
	procAllowSetForeground.Call(uintptr(0xFFFFFFFF))
}

// FindOwnWindowByTitle finds a top-level window (visible or hidden) with the given title owned by this process.
func FindOwnWindowByTitle(title string) uintptr {
	tp, _ := syscall.UTF16PtrFromString(title)
	hwnd, _, _ := procFindWindowW.Call(0, uintptr(unsafe.Pointer(tp)))
	if hwnd == 0 {
		return 0
	}
	var pid uint32
	procGetWindowThreadPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid != uint32(os.Getpid()) {
		return 0
	}
	return hwnd
}

// CoverProjectorMonitor stretches the window over the first non-primary monitor (TV / projector),
// topmost, WITHOUT activating it so the teacher's focus stays on the control window.
func CoverProjectorMonitor(hwnd uintptr) bool {
	monitors := ListMonitors()
	var target *MonitorInfo
	for i := range monitors {
		if !monitors[i].IsPrimary {
			target = &monitors[i]
			break
		}
	}
	if target == nil || hwnd == 0 {
		return false
	}
	procSetWindowPos.Call(
		hwnd,
		hwndTopMost,
		uintptr(int32(target.X)),
		uintptr(int32(target.Y)),
		uintptr(int32(target.Width)),
		uintptr(int32(target.Height)),
		swpShowWindow|swpNoActivate,
	)
	procShowWindow.Call(hwnd, swShowNoActivate)
	return true
}

// IsMainForeground reports whether the teacher's control window currently has the foreground.
func IsMainForeground() bool {
	hwnd := FindMainAppHWND()
	fg, _, _ := procGetForegroundWindow.Call()
	return hwnd != 0 && fg == hwnd
}

// FocusOwnWindow brings the control window back to the foreground (if visible).
func FocusOwnWindow() {
	hwnd := FindMainAppHWND()
	if hwnd != 0 {
		procSetForegroundWindow.Call(hwnd)
	}
}
