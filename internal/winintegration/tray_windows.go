//go:build windows

package winintegration

import (
	_ "embed"
	"runtime"
	"sync"
	"syscall"
	"unsafe"
)

//go:embed icon32.png
var embeddedTrayPNG []byte

var (
	shell32                    = syscall.NewLazyDLL("shell32.dll")
	procShellNotifyIconW       = shell32.NewProc("Shell_NotifyIconW")
	procRegisterClassExW       = user32SI.NewProc("RegisterClassExW")
	procCreateWindowExW        = user32SI.NewProc("CreateWindowExW")
	procDefWindowProcW         = user32SI.NewProc("DefWindowProcW")
	procGetMessageW            = user32SI.NewProc("GetMessageW")
	procTranslateMessage       = user32SI.NewProc("TranslateMessage")
	procDispatchMessageW       = user32SI.NewProc("DispatchMessageW")
	procDestroyWindow          = user32SI.NewProc("DestroyWindow")
	procPostQuitMessage        = user32SI.NewProc("PostQuitMessage")
	procCreatePopupMenu        = user32SI.NewProc("CreatePopupMenu")
	procAppendMenuW            = user32SI.NewProc("AppendMenuW")
	procDestroyMenu            = user32SI.NewProc("DestroyMenu")
	procTrackPopupMenu         = user32SI.NewProc("TrackPopupMenu")
	procGetCursorPos           = user32SI.NewProc("GetCursorPos")
	procSetForegroundWindow    = user32SI.NewProc("SetForegroundWindow")
	procCreateIconFromResEx    = user32SI.NewProc("CreateIconFromResourceEx")
	procLoadImageW             = user32SI.NewProc("LoadImageW")
	procLoadIconW              = user32SI.NewProc("LoadIconW")
	procGetModuleHandleW       = kernel32SI.NewProc("GetModuleHandleW")
)

const (
	wmDestroy       = 0x0002
	wmCommand       = 0x0111
	wmUser          = 0x0400
	wmTrayCallback  = wmUser + 42
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmRButtonUp     = 0x0205
	wmContextMenu   = 0x007B

	nimAdd    = 0x00000000
	nimModify = 0x00000001
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004
	nifInfo    = 0x00000010

	niifInfo = 0x00000001

	mfString    = 0x00000000
	mfSeparator = 0x00000800

	tpmRightButton = 0x0002
	tpmBottomAlign = 0x0020
	tpmReturnCmd   = 0x0100

	menuCmdOpen        = 1001
	menuCmdRandomNow   = 1004
	menuCmdToggleTV    = 1005
	menuCmdCheckUpdate = 1002
	menuCmdQuit        = 1003

	imageIcon      = 1
	idiApplication = 32512
)

type wndClassExW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type point struct {
	X int32
	Y int32
}

type msg struct {
	HWnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
}

type notifyIconDataW struct {
	CbSize            uint32
	HWnd              uintptr
	UID               uint32
	UFlags            uint32
	UCallbackMessage  uint32
	HIcon             uintptr
	SzTip             [128]uint16
	DwState           uint32
	DwStateMask       uint32
	SzInfo            [256]uint16
	UTimeoutOrVersion uint32
	SzInfoTitle       [64]uint16
	DwInfoFlags       uint32
	GuidItem          [16]byte
	HBalloonIcon      uintptr
}

// TrayCallbacks connects system tray events back to the Wails application.
type TrayCallbacks struct {
	OnOpen        func()
	OnCheckUpdate func()
	OnQuit        func()
	OnHotkey      func(id int)
}

// Tray manages a native Windows 10 / 11 Notification Area (System Tray) icon.
type Tray struct {
	mu             sync.Mutex
	hwnd           uintptr
	hIcon          uintptr
	nid            notifyIconDataW
	cb             TrayCallbacks
	msgTaskbar     uint32
	balloonShown   bool
}

var activeTray *Tray

// StartTray initializes and displays the system tray icon on a dedicated Win32 message thread.
func StartTray(cb TrayCallbacks) *Tray {
	t := &Tray{cb: cb}
	tStr, _ := syscall.UTF16PtrFromString("TaskbarCreated")
	r, _, _ := procRegisterWindowMsgW.Call(uintptr(unsafe.Pointer(tStr)))
	t.msgTaskbar = uint32(r)

	activeTray = t
	ready := make(chan struct{})

	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		hInst, _, _ := procGetModuleHandleW.Call(0)
		clsName, _ := syscall.UTF16PtrFromString(trayHiddenClassName)

		wc := wndClassExW{
			CbSize:        uint32(unsafe.Sizeof(wndClassExW{})),
			LpfnWndProc:   syscall.NewCallback(trayWndProc),
			HInstance:     hInst,
			LpszClassName: clsName,
		}
		procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

		winTitle, _ := syscall.UTF16PtrFromString("GoiHocSinhTrayHost")
		hwnd, _, _ := procCreateWindowExW.Call(
			0,
			uintptr(unsafe.Pointer(clsName)),
			uintptr(unsafe.Pointer(winTitle)),
			0,
			0, 0, 0, 0,
			0, 0, hInst, 0,
		)
		t.hwnd = hwnd
		t.hIcon = loadTrayIcon(hInst)
		t.addIcon()
		registerHotkeys(hwnd)
		close(ready)

		var m msg
		for {
			ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
			if int32(ret) <= 0 {
				break
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
			procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
		}
	}()

	<-ready
	return t
}

func loadTrayIcon(hInst uintptr) uintptr {
	// 1. Try embedded PNG icon via CreateIconFromResourceEx (supported natively on Windows Vista/7/10/11)
	if len(embeddedTrayPNG) > 0 {
		h, _, _ := procCreateIconFromResEx.Call(
			uintptr(unsafe.Pointer(&embeddedTrayPNG[0])),
			uintptr(len(embeddedTrayPNG)),
			1,
			0x00030000,
			32,
			32,
			0,
		)
		if h != 0 {
			return h
		}
	}
	// 2. Try PE icon resource ID 1
	h, _, _ := procLoadImageW.Call(hInst, 1, imageIcon, 32, 32, 0)
	if h != 0 {
		return h
	}
	// 3. Fallback default application icon
	h, _, _ = procLoadIconW.Call(0, idiApplication)
	return h
}

func copyUTF16(dst []uint16, text string) {
	u, err := syscall.UTF16FromString(text)
	if err != nil {
		return
	}
	n := len(u)
	if n >= len(dst) {
		n = len(dst) - 1
	}
	copy(dst[:n], u[:n])
	dst[n] = 0
}

func (t *Tray) addIcon() {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.hwnd == 0 {
		return
	}
	t.nid = notifyIconDataW{
		CbSize:           uint32(unsafe.Sizeof(notifyIconDataW{})),
		HWnd:             t.hwnd,
		UID:              1,
		UFlags:           nifMessage | nifIcon | nifTip,
		UCallbackMessage: wmTrayCallback,
		HIcon:            t.hIcon,
	}
	copyUTF16(t.nid.SzTip[:], "Gọi Học Sinh – Nhấp để mở nhanh")
	procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&t.nid)))
}

// NotifyMinimizedOnce shows a one-time helpful Windows tray notification when minimized to background.
func (t *Tray) NotifyMinimizedOnce() {
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.balloonShown || t.hwnd == 0 {
		t.mu.Unlock()
		return
	}
	t.balloonShown = true
	nid := t.nid
	nid.UFlags = nifInfo
	nid.DwInfoFlags = niifInfo
	copyUTF16(nid.SzInfoTitle[:], "Gọi Học Sinh đang chạy ngầm")
	copyUTF16(nid.SzInfo[:], "Nhấp vào biểu tượng ở khay hệ thống để mở lại ngay, hoặc chuột phải chọn Thoát.")
	t.mu.Unlock()

	procShellNotifyIconW.Call(nimModify, uintptr(unsafe.Pointer(&nid)))
}

// Stop removes the tray icon and closes the hidden message window.
func (t *Tray) Stop() {
	if t == nil {
		return
	}
	t.mu.Lock()
	hwnd := t.hwnd
	if hwnd != 0 {
		unregisterHotkeys(hwnd)
		procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
		t.hwnd = 0
	}
	t.mu.Unlock()
	if hwnd != 0 {
		procPostMessageW.Call(hwnd, wmDestroy, 0, 0)
	}
}

func (t *Tray) showContextMenu() {
	menu, _, _ := procCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	defer procDestroyMenu.Call(menu)

	lblOpen, _ := syscall.UTF16PtrFromString("Mở bảng điều khiển (Ctrl+Alt+H)")
	lblRandom, _ := syscall.UTF16PtrFromString("Gọi ngẫu nhiên ngay (Ctrl+Alt+R)")
	lblTV, _ := syscall.UTF16PtrFromString("Bật / Tắt màn hình TV (Ctrl+Alt+T)")
	lblUpdate, _ := syscall.UTF16PtrFromString("Kiểm tra cập nhật")
	lblQuit, _ := syscall.UTF16PtrFromString("Thoát hoàn toàn")

	procAppendMenuW.Call(menu, mfString, menuCmdOpen, uintptr(unsafe.Pointer(lblOpen)))
	procAppendMenuW.Call(menu, mfString, menuCmdRandomNow, uintptr(unsafe.Pointer(lblRandom)))
	procAppendMenuW.Call(menu, mfString, menuCmdToggleTV, uintptr(unsafe.Pointer(lblTV)))
	procAppendMenuW.Call(menu, mfSeparator, 0, 0)
	procAppendMenuW.Call(menu, mfString, menuCmdCheckUpdate, uintptr(unsafe.Pointer(lblUpdate)))
	procAppendMenuW.Call(menu, mfSeparator, 0, 0)
	procAppendMenuW.Call(menu, mfString, menuCmdQuit, uintptr(unsafe.Pointer(lblQuit)))

	var pt point
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	procSetForegroundWindow.Call(t.hwnd)

	cmd, _, _ := procTrackPopupMenu.Call(
		menu,
		tpmRightButton|tpmBottomAlign|tpmReturnCmd,
		uintptr(pt.X),
		uintptr(pt.Y),
		0,
		t.hwnd,
		0,
	)

	switch cmd {
	case menuCmdOpen:
		if t.cb.OnOpen != nil {
			go t.cb.OnOpen()
		}
	case menuCmdRandomNow:
		if t.cb.OnHotkey != nil {
			go t.cb.OnHotkey(1)
		}
	case menuCmdToggleTV:
		if t.cb.OnHotkey != nil {
			go t.cb.OnHotkey(2)
		}
	case menuCmdCheckUpdate:
		if t.cb.OnOpen != nil {
			go t.cb.OnOpen()
		}
		if t.cb.OnCheckUpdate != nil {
			go t.cb.OnCheckUpdate()
		}
	case menuCmdQuit:
		if t.cb.OnQuit != nil {
			go t.cb.OnQuit()
		}
	}
}

func trayWndProc(hwnd uintptr, uMsg uint32, wParam, lParam uintptr) uintptr {
	t := activeTray
	if t != nil {
		if uMsg == msgShowExisting {
			if t.cb.OnOpen != nil {
				go t.cb.OnOpen()
			}
			return 0
		}
		if uMsg == msgQuitExisting {
			if t.cb.OnQuit != nil {
				go t.cb.OnQuit()
			}
			return 0
		}
		if uMsg == 0x0312 { // WM_HOTKEY
			if t.cb.OnHotkey != nil {
				go t.cb.OnHotkey(int(wParam))
			}
			return 0
		}
		if t.msgTaskbar != 0 && uMsg == t.msgTaskbar {
			t.addIcon()
			return 0
		}
		if uMsg == wmTrayCallback {
			switch uint32(lParam) {
			case wmLButtonUp, wmLButtonDblClk:
				if t.cb.OnOpen != nil {
					go t.cb.OnOpen()
				}
				return 0
			case wmRButtonUp, wmContextMenu:
				t.showContextMenu()
				return 0
			}
		}
	}

	if uMsg == wmDestroy {
		procPostQuitMessage.Call(0)
		return 0
	}

	ret, _, _ := procDefWindowProcW.Call(hwnd, uintptr(uMsg), wParam, lParam)
	return ret
}
