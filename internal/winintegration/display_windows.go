//go:build windows

package winintegration

import (
	"fmt"
	"os"
	"syscall"
	"unsafe"
)

var (
	procEnumDisplayMonitors = user32SI.NewProc("EnumDisplayMonitors")
	procGetMonitorInfoW     = user32SI.NewProc("GetMonitorInfoW")
	procEnumWindows         = user32SI.NewProc("EnumWindows")
	procGetWindowThreadPID  = user32SI.NewProc("GetWindowThreadProcessId")
	procIsWindowVisible     = user32SI.NewProc("IsWindowVisible")
	procGetWindowTextLenW   = user32SI.NewProc("GetWindowTextLengthW")
	procSetWindowPos        = user32SI.NewProc("SetWindowPos")
	procShowWindow          = user32SI.NewProc("ShowWindow")
	procMonitorFromWindow   = user32SI.NewProc("MonitorFromWindow")
)

const (
	monitorDefaultToNearest = 2
	monitorInfoFlagPrimary  = 1

	swRestore  = 9
	swMaximize = 3

	swpNoSize     = 0x0001
	swpNoMove     = 0x0002
	swpShowWindow = 0x0040

	hwndTopMost   = ^uintptr(0)     // (HWND)-1
	hwndNoTopMost = ^uintptr(0) - 1 // (HWND)-2
)

type winRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type monitorInfoW struct {
	CbSize    uint32
	RcMonitor winRect
	RcWork    winRect
	DwFlags   uint32
}

// MonitorInfo describes a connected display (Laptop screen vs Classroom TV / Projector).
type MonitorInfo struct {
	Index     int    `json:"index"`
	Label     string `json:"label"`
	X         int    `json:"x"`
	Y         int    `json:"y"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	WorkX     int    `json:"workX"`
	WorkY     int    `json:"workY"`
	WorkW     int    `json:"workW"`
	WorkH     int    `json:"workH"`
	IsPrimary bool   `json:"isPrimary"`
	hMonitor  uintptr
}

// ListMonitors enumerates all active displays connected to Windows 10/11.
func ListMonitors() []MonitorInfo {
	var raw []MonitorInfo

	cb := syscall.NewCallback(func(hMon uintptr, hdc uintptr, lprc uintptr, lparam uintptr) uintptr {
		var mi monitorInfoW
		mi.CbSize = uint32(unsafe.Sizeof(mi))
		ret, _, _ := procGetMonitorInfoW.Call(hMon, uintptr(unsafe.Pointer(&mi)))
		if ret != 0 {
			isPri := (mi.DwFlags & monitorInfoFlagPrimary) != 0
			idx := len(raw)
			lbl := fmt.Sprintf("Màn hình %d (TV / Máy chiếu)", idx+1)
			if isPri {
				lbl = fmt.Sprintf("Màn hình %d (Màn chính / Laptop)", idx+1)
			}
			raw = append(raw, MonitorInfo{
				Index:     idx,
				Label:     lbl,
				X:         int(mi.RcMonitor.Left),
				Y:         int(mi.RcMonitor.Top),
				Width:     int(mi.RcMonitor.Right - mi.RcMonitor.Left),
				Height:    int(mi.RcMonitor.Bottom - mi.RcMonitor.Top),
				WorkX:     int(mi.RcWork.Left),
				WorkY:     int(mi.RcWork.Top),
				WorkW:     int(mi.RcWork.Right - mi.RcWork.Left),
				WorkH:     int(mi.RcWork.Bottom - mi.RcWork.Top),
				IsPrimary: isPri,
				hMonitor:  hMon,
			})
		}
		return 1
	})

	procEnumDisplayMonitors.Call(0, 0, cb, 0)
	return raw
}

// FindMainAppHWND locates the visible Wails main window belonging to this process.
func FindMainAppHWND() uintptr {
	myPID := uint32(os.Getpid())
	var found uintptr

	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if hwnd == 0 || (activeTray != nil && hwnd == activeTray.hwnd) {
			return 1
		}
		var pid uint32
		procGetWindowThreadPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
		if pid != myPID {
			return 1
		}
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		tlen, _, _ := procGetWindowTextLenW.Call(hwnd)
		if vis != 0 && tlen > 0 {
			found = hwnd
			return 0
		}
		return 1
	})

	procEnumWindows.Call(cb, 0)
	return found
}

// CurrentMonitorIndex returns which monitor index the main window currently resides on.
func CurrentMonitorIndex() int {
	hwnd := FindMainAppHWND()
	monitors := ListMonitors()
	if hwnd == 0 || len(monitors) == 0 {
		return 0
	}
	hMon, _, _ := procMonitorFromWindow.Call(hwnd, monitorDefaultToNearest)
	for _, m := range monitors {
		if m.hMonitor == hMon {
			return m.Index
		}
	}
	return 0
}

// MoveToMonitor moves the application window onto a target monitor (e.g. TV/Projector)
// and optionally pins it Always-On-Top so students see it right over PowerPoint Slideshow.
func MoveToMonitor(monitorIndex int, maximize bool, topMost bool) (*MonitorInfo, error) {
	monitors := ListMonitors()
	if len(monitors) == 0 {
		return nil, fmt.Errorf("không tìm thấy màn hình hiển thị")
	}
	if monitorIndex < 0 || monitorIndex >= len(monitors) {
		monitorIndex = 0
	}
	target := monitors[monitorIndex]
	hwnd := FindMainAppHWND()
	if hwnd == 0 {
		return &target, nil
	}

	// Restore first before moving across monitors with different DPI/resolutions
	procShowWindow.Call(hwnd, swRestore)

	zOrder := hwndNoTopMost
	if topMost {
		zOrder = hwndTopMost
	}

	w := target.WorkW * 88 / 100
	h := target.WorkH * 88 / 100
	if w < 960 && target.WorkW >= 960 {
		w = 960
	}
	if h < 640 && target.WorkH >= 640 {
		h = 640
	}
	x := target.WorkX + (target.WorkW-w)/2
	y := target.WorkY + (target.WorkH-h)/2

	procSetWindowPos.Call(
		hwnd,
		zOrder,
		uintptr(x),
		uintptr(y),
		uintptr(w),
		uintptr(h),
		swpShowWindow,
	)

	if maximize {
		procShowWindow.Call(hwnd, swMaximize)
	}
	procSetForegroundWindow.Call(hwnd)
	return &target, nil
}

// PlaceMiniWidget positions the window as a compact Always-On-Top floating bar in the top-right of the active monitor.
func PlaceMiniWidget(monitorIndex int, width, height int) (*MonitorInfo, error) {
	monitors := ListMonitors()
	if len(monitors) == 0 {
		return nil, fmt.Errorf("không tìm thấy màn hình")
	}
	if monitorIndex < 0 || monitorIndex >= len(monitors) {
		monitorIndex = CurrentMonitorIndex()
	}
	target := monitors[monitorIndex]
	hwnd := FindMainAppHWND()
	if hwnd == 0 {
		return &target, nil
	}

	procShowWindow.Call(hwnd, swRestore)
	x := target.WorkX + target.WorkW - width - 20
	y := target.WorkY + 20

	procSetWindowPos.Call(
		hwnd,
		hwndTopMost,
		uintptr(x),
		uintptr(y),
		uintptr(width),
		uintptr(height),
		swpShowWindow,
	)
	procSetForegroundWindow.Call(hwnd)
	return &target, nil
}

// SetWindowTopMost toggles Always-On-Top without moving or resizing the window.
func SetWindowTopMost(topMost bool) {
	hwnd := FindMainAppHWND()
	if hwnd == 0 {
		return
	}
	zOrder := hwndNoTopMost
	if topMost {
		zOrder = hwndTopMost
	}
	procSetWindowPos.Call(hwnd, zOrder, 0, 0, 0, 0, swpNoMove|swpNoSize|swpShowWindow)
}
