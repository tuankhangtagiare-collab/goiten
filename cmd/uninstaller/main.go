//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows/registry"
)

var (
	user32U        = syscall.NewLazyDLL("user32.dll")
	procMsgBoxW    = user32U.NewProc("MessageBoxW")
	procFindWinW   = user32U.NewProc("FindWindowW")
	procPostMsgW   = user32U.NewProc("PostMessageW")
	procRegWinMsgW = user32U.NewProc("RegisterWindowMessageW")
)

const (
	mbYesNo        = 0x00000004
	mbIconQuestion = 0x00000020
	mbIconInfo     = 0x00000040
	idYes          = 6
	idNo           = 7
)

func msgBox(title, body string, flags uintptr) int {
	tPtr, _ := syscall.UTF16PtrFromString(title)
	bPtr, _ := syscall.UTF16PtrFromString(body)
	ret, _, _ := procMsgBoxW.Call(0, uintptr(unsafe.Pointer(bPtr)), uintptr(unsafe.Pointer(tPtr)), flags)
	return int(ret)
}

func stopRunningApp() {
	quitStr, _ := syscall.UTF16PtrFromString("WM_GOIHOCSINH_QUIT_APP")
	quitMsg, _, _ := procRegWinMsgW.Call(uintptr(unsafe.Pointer(quitStr)))
	clsPtr, _ := syscall.UTF16PtrFromString("GoiHocSinhTrayHiddenWindowClass")
	hwnd, _, _ := procFindWinW.Call(uintptr(unsafe.Pointer(clsPtr)), 0)
	if hwnd != 0 && quitMsg != 0 {
		procPostMsgW.Call(hwnd, quitMsg, 0, 0)
		time.Sleep(500 * time.Millisecond)
	}
	_ = exec.Command("taskkill.exe", "/F", "/IM", "GoiHocSinh.exe").Run()
	time.Sleep(250 * time.Millisecond)
}

func main() {
	silent := false
	for _, a := range os.Args[1:] {
		s := strings.ToLower(strings.TrimSpace(a))
		if s == "--silent" || s == "/s" || s == "/quiet" {
			silent = true
		}
	}

	keepData := true
	if !silent {
		ans := msgBox(
			"Gỡ cài đặt Gọi Học Sinh",
			"Bạn có chắc chắn muốn gỡ cài đặt ứng dụng Gọi Học Sinh khỏi máy tính không?",
			mbYesNo|mbIconQuestion,
		)
		if ans != idYes {
			return
		}

		dataAns := msgBox(
			"Bảo vệ dữ liệu lớp học",
			"Bạn có muốn GIỮ LẠI danh sách lớp học và lịch sử gọi đã lưu trên máy không?\n\n• Chọn Yes: Giữ lại dữ liệu an toàn (Khuyên dùng)\n• Chọn No: Xóa sạch toàn bộ dữ liệu",
			mbYesNo|mbIconQuestion,
		)
		if dataAns == idNo {
			keepData = false
		}
	}

	// 1. Stop any running background tray instance
	stopRunningApp()

	// 2. Remove Startup Run Registry key
	if rk, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Run`, registry.SET_VALUE); err == nil {
		_ = rk.DeleteValue("GoiHocSinh")
		_ = rk.Close()
	}

	// 3. Remove Windows Control Panel / Settings Installed Apps Uninstall entry
	_ = registry.DeleteKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Uninstall\GoiHocSinh`)

	// 4. Remove Desktop & Start Menu Shortcuts
	if home, err := os.UserHomeDir(); err == nil {
		_ = os.Remove(filepath.Join(home, "Desktop", "Gọi Học Sinh.lnk"))
	}
	if appData := os.Getenv("APPDATA"); appData != "" {
		_ = os.Remove(filepath.Join(appData, `Microsoft\Windows\Start Menu\Programs`, "Gọi Học Sinh.lnk"))
	}

	// 5. Optionally delete user data directory if user explicitly chose No
	if !keepData {
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			_ = os.RemoveAll(filepath.Join(cfgDir, "GoiHocSinh"))
		}
	}

	exePath, err := os.Executable()
	installDir := ""
	if err == nil {
		installDir = filepath.Dir(exePath)
	}

	if !silent {
		msgBox(
			"Gỡ cài đặt hoàn tất",
			"Đã gỡ cài đặt Gọi Học Sinh thành công khỏi máy tính của bạn.",
			mbIconInfo,
		)
	}

	// 6. Schedule self-cleanup of install folder after process exits
	if installDir != "" && strings.Contains(strings.ToLower(installDir), "goihocsinh") {
		cleanupCmd := fmt.Sprintf(`ping 127.0.0.1 -n 2 > nul & rmdir /S /Q "%s"`, installDir)
		_ = exec.Command("cmd.exe", "/C", cleanupCmd).Start()
	}
}
