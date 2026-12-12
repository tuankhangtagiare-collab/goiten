//go:build windows

package winintegration

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
)

// CreateShortcutsAndTryPinTaskbar creates OneDrive-aware Desktop & Start Menu shortcuts
// and attempts to pin the shortcut to the Windows Taskbar where permitted by the OS shell.
func CreateShortcutsAndTryPinTaskbar(targetExe string, createDesktop bool, createStartMenu bool, tryPinTaskbar bool) (desktopLnk string, err error) {
	if targetExe == "" {
		targetExe, err = os.Executable()
		if err != nil {
			return "", err
		}
	}
	targetExe, _ = filepath.Abs(targetExe)
	workDir := filepath.Dir(targetExe)

	_ = ole.CoInitializeEx(0, ole.COINIT_APARTMENTTHREADED)
	defer ole.CoUninitialize()

	unknown, err := oleutil.CreateObject("WScript.Shell")
	if err != nil {
		return "", err
	}
	defer unknown.Release()

	wshell, err := unknown.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return "", err
	}
	defer wshell.Release()

	// Resolve real Windows Desktop & Start Menu folders (handles OneDrive Desktop redirection on Win 10/11!)
	desktopDir := resolveSpecialFolder(wshell, "Desktop")
	if desktopDir == "" {
		if home, hErr := os.UserHomeDir(); hErr == nil {
			desktopDir = filepath.Join(home, "Desktop")
		}
	}
	programsDir := resolveSpecialFolder(wshell, "Programs")
	if programsDir == "" {
		if appData := os.Getenv("APPDATA"); appData != "" {
			programsDir = filepath.Join(appData, `Microsoft\Windows\Start Menu\Programs`)
		}
	}

	var primaryLnk string

	if createDesktop && desktopDir != "" {
		_ = os.MkdirAll(desktopDir, 0o755)
		desktopLnk = filepath.Join(desktopDir, "Gọi Học Sinh.lnk")
		if sErr := writeLnk(wshell, desktopLnk, targetExe, workDir); sErr == nil {
			primaryLnk = desktopLnk
		}
	}

	if createStartMenu && programsDir != "" {
		_ = os.MkdirAll(programsDir, 0o755)
		startLnk := filepath.Join(programsDir, "Gọi Học Sinh.lnk")
		if sErr := writeLnk(wshell, startLnk, targetExe, workDir); sErr == nil && primaryLnk == "" {
			primaryLnk = startLnk
		}
	}

	if tryPinTaskbar && primaryLnk != "" {
		tryShellPinToTaskbar(primaryLnk, targetExe, workDir, wshell)
	}

	return desktopLnk, nil
}

// RemoveAllShortcuts deletes Desktop, Start Menu, and Quick Launch Taskbar shortcuts (OneDrive-aware).
func RemoveAllShortcuts() {
	_ = ole.CoInitializeEx(0, ole.COINIT_APARTMENTTHREADED)
	defer ole.CoUninitialize()

	var dirs []string
	if unknown, err := oleutil.CreateObject("WScript.Shell"); err == nil {
		if wshell, qErr := unknown.QueryInterface(ole.IID_IDispatch); qErr == nil {
			if d := resolveSpecialFolder(wshell, "Desktop"); d != "" {
				dirs = append(dirs, d)
			}
			if p := resolveSpecialFolder(wshell, "Programs"); p != "" {
				dirs = append(dirs, p)
			}
			wshell.Release()
		}
		unknown.Release()
	}

	if home, err := os.UserHomeDir(); err == nil {
		dirs = append(dirs, filepath.Join(home, "Desktop"))
	}
	if appData := os.Getenv("APPDATA"); appData != "" {
		dirs = append(dirs,
			filepath.Join(appData, `Microsoft\Windows\Start Menu\Programs`),
			filepath.Join(appData, `Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar`),
		)
	}

	for _, dir := range dirs {
		_ = os.Remove(filepath.Join(dir, "Gọi Học Sinh.lnk"))
	}
}

func resolveSpecialFolder(wshell *ole.IDispatch, name string) string {
	res, err := oleutil.CallMethod(wshell, "SpecialFolders", name)
	if err != nil {
		return ""
	}
	defer res.Clear()
	return strings.TrimSpace(res.ToString())
}

func writeLnk(wshell *ole.IDispatch, lnkPath, targetExe, workDir string) error {
	cs, err := oleutil.CallMethod(wshell, "CreateShortcut", lnkPath)
	if err != nil {
		return err
	}
	disp := cs.ToIDispatch()
	defer disp.Release()

	_, _ = oleutil.PutProperty(disp, "TargetPath", targetExe)
	_, _ = oleutil.PutProperty(disp, "WorkingDirectory", workDir)
	_, _ = oleutil.PutProperty(disp, "IconLocation", targetExe+",0")
	_, _ = oleutil.PutProperty(disp, "Description", "Gọi Học Sinh – Ứng dụng gọi học sinh & trò chơi lớp học")
	_, err = oleutil.CallMethod(disp, "Save")
	return err
}

func tryShellPinToTaskbar(lnkPath, targetExe, workDir string, wshell *ole.IDispatch) {
	// 1. Copy shortcut into User Pinned\TaskBar folder if present
	if appData := os.Getenv("APPDATA"); appData != "" {
		pinDir := filepath.Join(appData, `Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar`)
		if _, err := os.Stat(pinDir); err == nil {
			_ = writeLnk(wshell, filepath.Join(pinDir, "Gọi Học Sinh.lnk"), targetExe, workDir)
		}
	}

	// 2. Invoke Shell.Application "Pin to taskbar" / "Ghim vào thanh tác vụ" verb when available
	shObj, err := oleutil.CreateObject("Shell.Application")
	if err != nil {
		return
	}
	defer shObj.Release()
	sh, err := shObj.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return
	}
	defer sh.Release()

	dir := filepath.Dir(lnkPath)
	base := filepath.Base(lnkPath)
	nsVar, err := oleutil.CallMethod(sh, "Namespace", dir)
	if err != nil || nsVar.VT == ole.VT_EMPTY || nsVar.VT == ole.VT_NULL {
		return
	}
	ns := nsVar.ToIDispatch()
	if ns == nil {
		return
	}
	defer ns.Release()

	itemVar, err := oleutil.CallMethod(ns, "ParseName", base)
	if err != nil || itemVar.VT == ole.VT_EMPTY || itemVar.VT == ole.VT_NULL {
		return
	}
	item := itemVar.ToIDispatch()
	if item == nil {
		return
	}
	defer item.Release()

	verbsVar, err := oleutil.CallMethod(item, "Verbs")
	if err != nil {
		return
	}
	verbs := verbsVar.ToIDispatch()
	if verbs == nil {
		return
	}
	defer verbs.Release()

	cntVar, err := oleutil.GetProperty(verbs, "Count")
	if err != nil {
		return
	}
	count := int(cntVar.Val)
	for i := 0; i < count; i++ {
		vVar, vErr := oleutil.CallMethod(verbs, "Item", i)
		if vErr != nil {
			continue
		}
		v := vVar.ToIDispatch()
		if v == nil {
			continue
		}
		nameVar, nErr := oleutil.GetProperty(v, "Name")
		if nErr == nil {
			clean := strings.ToLower(strings.ReplaceAll(nameVar.ToString(), "&", ""))
			if strings.Contains(clean, "pin to taskbar") || strings.Contains(clean, "ghim vào thanh tác vụ") || strings.Contains(clean, "taskbar") {
				_, _ = oleutil.CallMethod(v, "DoIt")
				v.Release()
				break
			}
		}
		v.Release()
	}
}
