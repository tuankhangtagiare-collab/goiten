//go:build windows

package winintegration

import (
	"syscall"
	"unsafe"
)

var (
	user32SI               = syscall.NewLazyDLL("user32.dll")
	kernel32SI             = syscall.NewLazyDLL("kernel32.dll")
	procCreateMutexW       = kernel32SI.NewProc("CreateMutexW")
	procFindWindowW        = user32SI.NewProc("FindWindowW")
	procPostMessageW       = user32SI.NewProc("PostMessageW")
	procRegisterWindowMsgW = user32SI.NewProc("RegisterWindowMessageW")
)

const (
	trayHiddenClassName = "GoiHocSinhTrayHiddenWindowClass"
	errorAlreadyExists  = 183
)

var (
	msgShowExisting uint32
	msgQuitExisting uint32
	instanceMutex   uintptr
)

func init() {
	showStr, _ := syscall.UTF16PtrFromString("WM_GOIHOCSINH_SHOW_WINDOW")
	quitStr, _ := syscall.UTF16PtrFromString("WM_GOIHOCSINH_QUIT_APP")
	r1, _, _ := procRegisterWindowMsgW.Call(uintptr(unsafe.Pointer(showStr)))
	r2, _, _ := procRegisterWindowMsgW.Call(uintptr(unsafe.Pointer(quitStr)))
	msgShowExisting = uint32(r1)
	msgQuitExisting = uint32(r2)
}

// AcquireSingleInstance returns true if this is the primary instance.
// If another instance is already running in the background tray, it signals that instance to open its window and returns false.
func AcquireSingleInstance() bool {
	namePtr, _ := syscall.UTF16PtrFromString(`Local\GoiHocSinh_SingleInstance_Mutex_v1`)
	h, _, lastErr := procCreateMutexW.Call(0, 1, uintptr(unsafe.Pointer(namePtr)))
	if h == 0 {
		return true
	}
	if errno, ok := lastErr.(syscall.Errno); ok && errno == errorAlreadyExists {
		_ = SignalExistingInstance(false)
		return false
	}
	instanceMutex = h
	return true
}

// SignalExistingInstance sends either a Show or Quit message to any running background tray instance.
func SignalExistingInstance(quit bool) bool {
	clsPtr, _ := syscall.UTF16PtrFromString(trayHiddenClassName)
	hwnd, _, _ := procFindWindowW.Call(uintptr(unsafe.Pointer(clsPtr)), 0)
	if hwnd == 0 {
		return false
	}
	msg := msgShowExisting
	if quit {
		msg = msgQuitExisting
	}
	procPostMessageW.Call(hwnd, uintptr(msg), 0, 0)
	return true
}
