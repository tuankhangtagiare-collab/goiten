//go:build windows

package main

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
	"golang.org/x/sys/windows/registry"

	"goi-hoc-sinh/internal/models"
)

// Embedded compressed binaries populated by scripts/build.ps1 prior to building installer
//
//go:embed payload/GoiHocSinh.exe.gz
var appExeGz []byte

//go:embed payload/Uninstall.exe.gz
var uninstExeGz []byte

//go:embed payload/appicon.ico
var appIconIco []byte

var (
	user32I             = syscall.NewLazyDLL("user32.dll")
	gdi32I              = syscall.NewLazyDLL("gdi32.dll")
	kernel32I           = syscall.NewLazyDLL("kernel32.dll")
	procRegClassExW     = user32I.NewProc("RegisterClassExW")
	procCreateWinExW    = user32I.NewProc("CreateWindowExW")
	procDefWinProcW     = user32I.NewProc("DefWindowProcW")
	procShowWindow      = user32I.NewProc("ShowWindow")
	procUpdateWindow    = user32I.NewProc("UpdateWindow")
	procGetMsgW         = user32I.NewProc("GetMessageW")
	procTransMsg        = user32I.NewProc("TranslateMessage")
	procDispMsgW        = user32I.NewProc("DispatchMessageW")
	procPostQuit        = user32I.NewProc("PostQuitMessage")
	procDestroyWin      = user32I.NewProc("DestroyWindow")
	procSendMsgW        = user32I.NewProc("SendMessageW")
	procSetWindowTextW  = user32I.NewProc("SetWindowTextW")
	procEnableWindow    = user32I.NewProc("EnableWindow")
	procGetSysMetrics   = user32I.NewProc("GetSystemMetrics")
	procMessageBoxW     = user32I.NewProc("MessageBoxW")
	procLoadCursorW     = user32I.NewProc("LoadCursorW")
	procLoadIconW       = user32I.NewProc("LoadIconW")
	procCreateFontW     = gdi32I.NewProc("CreateFontW")
	procCreateSolidBr   = gdi32I.NewProc("CreateSolidBrush")
	procGetModHandleW   = kernel32I.NewProc("GetModuleHandleW")
	procFindWinW        = user32I.NewProc("FindWindowW")
	procPostMsgW        = user32I.NewProc("PostMessageW")
	procRegWinMsgW      = user32I.NewProc("RegisterWindowMessageW")
)

const (
	wsOverlapped  = 0x00000000
	wsCaption     = 0x00C00000
	wsSysMenu     = 0x00080000
	wsMinimizeBox = 0x00020000
	wsVisible     = 0x10000000
	wsChild       = 0x40000000
	wsTabStop     = 0x00010000

	bsPushButton   = 0x00000000
	bsDefPushBtn   = 0x00000001
	bsAutoCheckBox = 0x00000003

	wmCreate       = 0x0001
	wmDestroy      = 0x0002
	wmCommand      = 0x0111
	wmCtlColorStat = 0x0138
	wmCtlColorBtn  = 0x0135
	wmSetFont      = 0x0030

	bmGetCheck = 0x00F0
	bmSetCheck = 0x00F1
	bstChecked = 1

	swShow      = 5
	idcArrow    = 32512
	smCxScreen  = 0
	smCyScreen  = 1

	idChkDesktop = 201
	idChkStartM  = 202
	idChkStartup = 203
	idChkLaunch  = 204
	idBtnInstall = 205
	idBtnCancel  = 206
)

type wndClassEx struct {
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

type winMsg struct {
	HWnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	PtX     int32
	PtY     int32
}

var (
	hwndMain       uintptr
	hwndChkDesktop uintptr
	hwndChkStartM  uintptr
	hwndChkStartup uintptr
	hwndChkLaunch  uintptr
	hwndStatus     uintptr
	hwndBtnInstall uintptr
	hwndBtnCancel  uintptr
	hWhiteBrush    uintptr
	hFontTitle     uintptr
	hFontSub       uintptr
	hFontNormal    uintptr
)

func u16(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(s)
	return p
}

func makeFont(height int32, weight int32) uintptr {
	face := u16("Segoe UI")
	f, _, _ := procCreateFontW.Call(
		uintptr(uint32(height)),
		0, 0, 0,
		uintptr(weight),
		0, 0, 0,
		1, 0, 0, 5, 0,
		uintptr(unsafe.Pointer(face)),
	)
	return f
}

func setFont(hwnd, hfont uintptr) {
	procSendMsgW.Call(hwnd, wmSetFont, hfont, 1)
}

func isChecked(hwnd uintptr) bool {
	r, _, _ := procSendMsgW.Call(hwnd, bmGetCheck, 0, 0)
	return r == bstChecked
}

func defaultInstallDir() string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		home, _ := os.UserHomeDir()
		local = filepath.Join(home, "AppData", "Local")
	}
	return filepath.Join(local, "Programs", "GoiHocSinh")
}

func gunzipToFile(gzBytes []byte, destPath string) error {
	zr, err := gzip.NewReader(bytes.NewReader(gzBytes))
	if err != nil {
		return err
	}
	defer func() { _ = zr.Close() }()

	f, err := os.OpenFile(destPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(f, zr); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}

func createShortcut(lnkPath, targetExe, workDir, iconPath, desc string) error {
	_ = ole.CoInitializeEx(0, ole.COINIT_APARTMENTTHREADED)
	defer ole.CoUninitialize()

	unknown, err := oleutil.CreateObject("WScript.Shell")
	if err != nil {
		return err
	}
	defer unknown.Release()

	wshell, err := unknown.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return err
	}
	defer wshell.Release()

	cs, err := oleutil.CallMethod(wshell, "CreateShortcut", lnkPath)
	if err != nil {
		return err
	}
	idispatch := cs.ToIDispatch()
	defer idispatch.Release()

	_, _ = oleutil.PutProperty(idispatch, "TargetPath", targetExe)
	_, _ = oleutil.PutProperty(idispatch, "WorkingDirectory", workDir)
	_, _ = oleutil.PutProperty(idispatch, "IconLocation", iconPath)
	_, _ = oleutil.PutProperty(idispatch, "Description", desc)
	_, err = oleutil.CallMethod(idispatch, "Save")
	return err
}

func closeRunningInstance() {
	quitStr := u16("WM_GOIHOCSINH_QUIT_APP")
	quitMsg, _, _ := procRegWinMsgW.Call(uintptr(unsafe.Pointer(quitStr)))
	clsPtr := u16("GoiHocSinhTrayHiddenWindowClass")
	hwnd, _, _ := procFindWinW.Call(uintptr(unsafe.Pointer(clsPtr)), 0)
	if hwnd != 0 && quitMsg != 0 {
		procPostMsgW.Call(hwnd, quitMsg, 0, 0)
		time.Sleep(550 * time.Millisecond)
	}
	_ = exec.Command("taskkill.exe", "/F", "/IM", "GoiHocSinh.exe").Run()
	time.Sleep(250 * time.Millisecond)
}

func performInstall(optDesktop, optStartMenu, optStartup, optLaunch bool, setStatus func(string)) error {
	installDir := defaultInstallDir()
	setStatus("Đang đóng phiên bản cũ (nếu đang chạy)...")
	closeRunningInstance()

	setStatus("Đang giải nén tệp cài đặt vào máy tính...")
	if err := os.MkdirAll(installDir, 0o755); err != nil {
		return fmt.Errorf("không thể tạo thư mục cài đặt: %w", err)
	}

	appExePath := filepath.Join(installDir, "GoiHocSinh.exe")
	uninstPath := filepath.Join(installDir, "Uninstall.exe")
	iconPath := filepath.Join(installDir, "appicon.ico")

	if err := gunzipToFile(appExeGz, appExePath); err != nil {
		return fmt.Errorf("lỗi ghi GoiHocSinh.exe: %w", err)
	}
	if err := gunzipToFile(uninstExeGz, uninstPath); err != nil {
		return fmt.Errorf("lỗi ghi Uninstall.exe: %w", err)
	}
	if err := os.WriteFile(iconPath, appIconIco, 0o644); err != nil {
		return fmt.Errorf("lỗi ghi biểu tượng: %w", err)
	}

	// Register in Windows 10 & Windows 11 Installed Apps / Control Panel (Programs and Features)
	setStatus("Đang đăng ký vào Windows Control Panel & Installed Apps...")
	uk, _, err := registry.CreateKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Uninstall\GoiHocSinh`, registry.ALL_ACCESS)
	if err == nil {
		sizeKB := uint32(14500)
		if st, sErr := os.Stat(appExePath); sErr == nil {
			sizeKB = uint32(st.Size() / 1024)
		}
		_ = uk.SetStringValue("DisplayName", "Gọi Học Sinh")
		_ = uk.SetStringValue("DisplayVersion", models.AppVersion)
		_ = uk.SetStringValue("Publisher", "Khang")
		_ = uk.SetStringValue("DisplayIcon", appExePath+",0")
		_ = uk.SetStringValue("InstallLocation", installDir)
		_ = uk.SetStringValue("UninstallString", fmt.Sprintf(`"%s"`, uninstPath))
		_ = uk.SetStringValue("QuietUninstallString", fmt.Sprintf(`"%s" --silent`, uninstPath))
		_ = uk.SetStringValue("InstallDate", time.Now().Format("20060102"))
		_ = uk.SetDWordValue("NoModify", 1)
		_ = uk.SetDWordValue("NoRepair", 1)
		_ = uk.SetDWordValue("EstimatedSize", sizeKB)
		_ = uk.Close()
	}

	// Configure Windows 10 / 11 Startup Registry
	if rk, _, err := registry.CreateKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Run`, registry.SET_VALUE); err == nil {
		if optStartup {
			_ = rk.SetStringValue("GoiHocSinh", fmt.Sprintf(`"%s" --autostart`, appExePath))
		} else {
			_ = rk.DeleteValue("GoiHocSinh")
		}
		_ = rk.Close()
	}

	// Create Desktop & Start Menu Shortcuts
	setStatus("Đang tạo lối tắt ứng dụng...")
	if optDesktop {
		if home, err := os.UserHomeDir(); err == nil {
			lnk := filepath.Join(home, "Desktop", "Gọi Học Sinh.lnk")
			_ = createShortcut(lnk, appExePath, installDir, appExePath+",0", "Gọi Học Sinh – Classroom Random Picker")
		}
	}
	if optStartMenu {
		if appData := os.Getenv("APPDATA"); appData != "" {
			dir := filepath.Join(appData, `Microsoft\Windows\Start Menu\Programs`)
			_ = os.MkdirAll(dir, 0o755)
			lnk := filepath.Join(dir, "Gọi Học Sinh.lnk")
			_ = createShortcut(lnk, appExePath, installDir, appExePath+",0", "Gọi Học Sinh – Classroom Random Picker")
		}
	}

	setStatus("Cài đặt hoàn tất!")
	if optLaunch {
		_ = exec.Command(appExePath).Start()
	}
	return nil
}

func installerWndProc(hwnd uintptr, uMsg uint32, wParam, lParam uintptr) uintptr {
	switch uMsg {
	case wmCreate:
		hInst, _, _ := procGetModHandleW.Call(0)
		clsStatic := u16("STATIC")
		clsButton := u16("BUTTON")

		lblTitle, _, _ := procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsStatic)),
			uintptr(unsafe.Pointer(u16("Cài đặt Gọi Học Sinh v"+models.AppVersion))),
			wsChild|wsVisible, 28, 22, 460, 32, hwnd, 0, hInst, 0)
		setFont(lblTitle, hFontTitle)

		lblSub, _, _ := procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsStatic)),
			uintptr(unsafe.Pointer(u16("Ứng dụng gọi học sinh ngẫu nhiên & 10 trò chơi tương tác cho Windows 10 / 11.\nThư mục cài đặt: "+defaultInstallDir()))),
			wsChild|wsVisible, 28, 58, 465, 42, hwnd, 0, hInst, 0)
		setFont(lblSub, hFontSub)

		hwndChkDesktop, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Tạo biểu tượng Gọi Học Sinh ngoài màn hình Desktop"))),
			wsChild|wsVisible|wsTabStop|bsAutoCheckBox, 32, 116, 440, 26, hwnd, idChkDesktop, hInst, 0)
		setFont(hwndChkDesktop, hFontNormal)
		procSendMsgW.Call(hwndChkDesktop, bmSetCheck, bstChecked, 0)

		hwndChkStartM, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Tạo lối tắt trong Start Menu"))),
			wsChild|wsVisible|wsTabStop|bsAutoCheckBox, 32, 148, 440, 26, hwnd, idChkStartM, hInst, 0)
		setFont(hwndChkStartM, hFontNormal)
		procSendMsgW.Call(hwndChkStartM, bmSetCheck, bstChecked, 0)

		hwndChkStartup, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Khởi động ngầm cùng Windows (xuất hiện ở khay hệ thống)"))),
			wsChild|wsVisible|wsTabStop|bsAutoCheckBox, 32, 180, 450, 26, hwnd, idChkStartup, hInst, 0)
		setFont(hwndChkStartup, hFontNormal)
		procSendMsgW.Call(hwndChkStartup, bmSetCheck, bstChecked, 0)

		hwndChkLaunch, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Mở Gọi Học Sinh ngay sau khi cài đặt xong"))),
			wsChild|wsVisible|wsTabStop|bsAutoCheckBox, 32, 212, 440, 26, hwnd, idChkLaunch, hInst, 0)
		setFont(hwndChkLaunch, hFontNormal)
		procSendMsgW.Call(hwndChkLaunch, bmSetCheck, bstChecked, 0)

		hwndStatus, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsStatic)),
			uintptr(unsafe.Pointer(u16("Sẵn sàng cài đặt. Credit by Khang"))),
			wsChild|wsVisible, 28, 256, 460, 24, hwnd, 0, hInst, 0)
		setFont(hwndStatus, hFontSub)

		hwndBtnInstall, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Cài đặt ngay"))),
			wsChild|wsVisible|wsTabStop|bsDefPushBtn, 254, 294, 132, 36, hwnd, idBtnInstall, hInst, 0)
		setFont(hwndBtnInstall, hFontNormal)

		hwndBtnCancel, _, _ = procCreateWinExW.Call(0, uintptr(unsafe.Pointer(clsButton)),
			uintptr(unsafe.Pointer(u16("Hủy"))),
			wsChild|wsVisible|wsTabStop|bsPushButton, 396, 294, 92, 36, hwnd, idBtnCancel, hInst, 0)
		setFont(hwndBtnCancel, hFontNormal)
		return 0

	case wmCtlColorStat, wmCtlColorBtn:
		return hWhiteBrush

	case wmCommand:
		id := int(wParam & 0xFFFF)
		if id == idBtnCancel {
			procDestroyWin.Call(hwnd)
			return 0
		}
		if id == idBtnInstall {
			procEnableWindow.Call(hwndBtnInstall, 0)
			procEnableWindow.Call(hwndBtnCancel, 0)

			optD := isChecked(hwndChkDesktop)
			optS := isChecked(hwndChkStartM)
			optU := isChecked(hwndChkStartup)
			optL := isChecked(hwndChkLaunch)

			setStatus := func(msg string) {
				procSetWindowTextW.Call(hwndStatus, uintptr(unsafe.Pointer(u16(msg))))
			}

			if err := performInstall(optD, optS, optU, optL, setStatus); err != nil {
				procMessageBoxW.Call(hwnd, uintptr(unsafe.Pointer(u16(err.Error()))), uintptr(unsafe.Pointer(u16("Lỗi cài đặt"))), 0x10)
				procEnableWindow.Call(hwndBtnInstall, 1)
				procEnableWindow.Call(hwndBtnCancel, 1)
				return 0
			}

			procMessageBoxW.Call(
				hwnd,
				uintptr(unsafe.Pointer(u16("Đã cài đặt Gọi Học Sinh v"+models.AppVersion+" thành công!\n\nBạn có thể mở nhanh từ Desktop, khay hệ thống (System Tray) hoặc gỡ cài đặt bất kỳ lúc nào trong Windows Settings > Installed Apps."))),
				uintptr(unsafe.Pointer(u16("Cài đặt thành công"))),
				0x40,
			)
			procDestroyWin.Call(hwnd)
			return 0
		}

	case wmDestroy:
		procPostQuit.Call(0)
		return 0
	}

	r, _, _ := procDefWinProcW.Call(hwnd, uintptr(uMsg), wParam, lParam)
	return r
}

func main() {
	for _, a := range os.Args[1:] {
		s := strings.ToLower(strings.TrimSpace(a))
		if s == "--silent" || s == "/s" {
			_ = performInstall(true, true, true, true, func(string) {})
			return
		}
	}

	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	hInst, _, _ := procGetModHandleW.Call(0)
	hWhiteBrush, _, _ = procCreateSolidBr.Call(0x00FFFFFF)
	hFontTitle = makeFont(-21, 700)
	hFontSub = makeFont(-13, 400)
	hFontNormal = makeFont(-14, 600)

	cursor, _, _ := procLoadCursorW.Call(0, idcArrow)
	icon, _, _ := procLoadIconW.Call(hInst, 1)
	if icon == 0 {
		icon, _, _ = procLoadIconW.Call(0, 32512)
	}

	clsName := u16("GoiHocSinhInstallerWizardClass")
	wc := wndClassEx{
		CbSize:        uint32(unsafe.Sizeof(wndClassEx{})),
		LpfnWndProc:   syscall.NewCallback(installerWndProc),
		HInstance:     hInst,
		HIcon:         icon,
		HCursor:       cursor,
		HbrBackground: hWhiteBrush,
		LpszClassName: clsName,
		HIconSm:       icon,
	}
	procRegClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	winW, winH := int32(530), int32(385)
	scrW, _, _ := procGetSysMetrics.Call(smCxScreen)
	scrH, _, _ := procGetSysMetrics.Call(smCyScreen)
	posX := (int32(scrW) - winW) / 2
	posY := (int32(scrH) - winH) / 2

	hwndMain, _, _ = procCreateWinExW.Call(
		0,
		uintptr(unsafe.Pointer(clsName)),
		uintptr(unsafe.Pointer(u16("Trình cài đặt Gọi Học Sinh v"+models.AppVersion))),
		wsOverlapped|wsCaption|wsSysMenu|wsMinimizeBox,
		uintptr(posX), uintptr(posY), uintptr(winW), uintptr(winH),
		0, 0, hInst, 0,
	)

	procShowWindow.Call(hwndMain, swShow)
	procUpdateWindow.Call(hwndMain)

	var m winMsg
	for {
		ret, _, _ := procGetMsgW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		procTransMsg.Call(uintptr(unsafe.Pointer(&m)))
		procDispMsgW.Call(uintptr(unsafe.Pointer(&m)))
	}
}
