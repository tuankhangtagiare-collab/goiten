package main

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"goi-hoc-sinh/internal/excel"
	"goi-hoc-sinh/internal/games"
	"goi-hoc-sinh/internal/history"
	"goi-hoc-sinh/internal/models"
	"goi-hoc-sinh/internal/projector"
	"goi-hoc-sinh/internal/selection"
	"goi-hoc-sinh/internal/storage"
	"goi-hoc-sinh/internal/students"
	"goi-hoc-sinh/internal/updater"
	"goi-hoc-sinh/internal/winintegration"
)

// App holds all backend services exposed to the frontend via Wails bindings.
type App struct {
	ctx        context.Context
	store      *storage.Store
	students   *students.Manager
	selection  *selection.Engine
	history    *history.Manager
	tray       *winintegration.Tray
	fullscreen bool
	alwaysTop  bool
	miniMode   bool
	onProjector bool
	forceQuit  atomic.Bool

	hub          *projector.Hub
	projMu       sync.Mutex
	projCmd      *exec.Cmd
	projRunning  bool
	projBlackout bool
}

// NewApp initializes storage and all domain managers.
func NewApp() (*App, error) {
	store, err := storage.NewStore()
	if err != nil {
		return nil, err
	}
	return &App{
		store:     store,
		students:  students.NewManager(store),
		selection: selection.NewEngine(store),
		history:   history.NewManager(store),
		hub:       projector.New(),
	}, nil
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	// Synchronize LaunchAtStartup setting with actual Windows Registry state
	regEnabled := winintegration.IsStartupEnabled()
	_ = a.store.Write(func(data *models.AppData) error {
		data.Settings.LaunchAtStartup = regEnabled
		return nil
	})

	// Start native Windows 10/11 System Tray icon
	a.tray = winintegration.StartTray(winintegration.TrayCallbacks{
		OnOpen: func() {
			a.ShowMainWindow()
		},
		OnCheckUpdate: func() {
			if a.ctx != nil {
				runtime.EventsEmit(a.ctx, "app:trigger-update-check")
			}
		},
		OnQuit: func() {
			a.QuitApp()
		},
		OnHotkey: a.onHotkey,
	})
}

func (a *App) beforeClose(ctx context.Context) (prevent bool) {
	_ = a.store.Flush()
	if a.forceQuit.Load() {
		if a.tray != nil {
			a.tray.Stop()
		}
		return false
	}

	s := a.GetSettings()
	if s.MinimizeToTray {
		runtime.WindowHide(ctx)
		if a.tray != nil {
			a.tray.NotifyMinimizedOnce()
		}
		return true
	}

	if a.tray != nil {
		a.tray.Stop()
	}
	return false
}

func (a *App) shutdown(ctx context.Context) {
	_ = a.store.Flush()
	a.StopProjector()
	a.hub.Close()
	if a.tray != nil {
		a.tray.Stop()
	}
}

// ShowMainWindow restores and focuses the application window from the System Tray.
func (a *App) ShowMainWindow() {
	if a.ctx == nil {
		return
	}
	runtime.WindowUnminimise(a.ctx)
	runtime.WindowShow(a.ctx)
	runtime.WindowSetAlwaysOnTop(a.ctx, true)
	go func() {
		time.Sleep(80 * time.Millisecond)
		if a.ctx != nil {
			runtime.WindowSetAlwaysOnTop(a.ctx, false)
		}
	}()
}

// HideToTray minimizes the application quietly into the Windows System Tray.
func (a *App) HideToTray() {
	if a.ctx == nil {
		return
	}
	_ = a.store.Flush()
	runtime.WindowHide(a.ctx)
	if a.tray != nil {
		a.tray.NotifyMinimizedOnce()
	}
}

// QuitApp flushes all data to disk, removes the tray icon, and terminates the process completely.
func (a *App) QuitApp() {
	a.forceQuit.Store(true)
	_ = a.store.Flush()
	if a.tray != nil {
		a.tray.Stop()
	}
	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
}

// GetBootstrap returns all startup state in one lightweight IPC roundtrip.
func (a *App) GetBootstrap() models.BootstrapData {
	var out models.BootstrapData
	out.AppVersion = models.AppVersion
	out.Games = games.Catalog()
	a.store.Read(func(data *models.AppData) {
		out.Classes = make([]models.ClassList, len(data.Classes))
		copy(out.Classes, data.Classes)
		out.HistoryCount = len(data.History)
		limit := 12
		if len(data.History) < limit {
			limit = len(data.History)
		}
		out.RecentHistory = make([]models.HistoryEntry, limit)
		copy(out.RecentHistory, data.History[:limit])
		out.Settings = data.Settings
	})
	return out
}

// CompleteFirstRunSetup applies initial onboarding preferences on first launch.
func (a *App) CompleteFirstRunSetup(launchAtStartup, minimizeToTray, soundEnabled bool) (models.Settings, error) {
	if err := winintegration.SetStartupEnabled(launchAtStartup, true); err != nil {
		return a.GetSettings(), err
	}
	var updated models.Settings
	err := a.store.Write(func(data *models.AppData) error {
		data.Settings.LaunchAtStartup = launchAtStartup
		data.Settings.MinimizeToTray = minimizeToTray
		data.Settings.StartMinimized = true
		data.Settings.SoundEnabled = soundEnabled
		data.Settings.FirstRunCompleted = true
		updated = data.Settings
		return nil
	})
	return updated, err
}

// --- Auto-Update System ---

func (a *App) CheckForUpdate(manual bool) (*models.UpdateInfo, error) {
	s := a.GetSettings()
	return updater.Check(s.UpdateManifestURL, s.SkippedVersion, manual)
}

func (a *App) SkipUpdateVersion(version string) error {
	return a.store.Write(func(data *models.AppData) error {
		data.Settings.SkippedVersion = strings.TrimPrefix(strings.TrimSpace(version), "v")
		return nil
	})
}

func (a *App) ApplyUpdate(downloadURL string) error {
	u := strings.TrimSpace(downloadURL)
	if u == "" {
		return errors.New("không tìm thấy đường dẫn tải bản cập nhật")
	}
	lower := strings.ToLower(u)
	isDirectExe := strings.HasSuffix(lower, ".exe") || (!strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://"))
	if isDirectExe {
		_, err := updater.DownloadAndLaunchInstaller(u, func(pct int) {
			if a.ctx != nil {
				runtime.EventsEmit(a.ctx, "update:progress", pct)
			}
		})
		if err != nil {
			return err
		}
		go func() {
			time.Sleep(450 * time.Millisecond)
			a.QuitApp()
		}()
		return nil
	}

	// Open release download page in default browser
	if a.ctx != nil {
		runtime.BrowserOpenURL(a.ctx, u)
	}
	return nil
}

// --- Full Backup & Restore ---

func (a *App) ExportFullBackup() (string, error) {
	defaultName := fmt.Sprintf("SaoLuu_GoiHocSinh_%s.json", time.Now().Format("2006-01-02"))
	destPath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Sao lưu toàn bộ dữ liệu Gọi Học Sinh",
		DefaultFilename: defaultName,
		Filters: []runtime.FileFilter{
			{DisplayName: "Tệp sao lưu JSON (*.json)", Pattern: "*.json"},
		},
	})
	if err != nil || destPath == "" {
		return "", err
	}
	if err := a.store.ExportBackup(destPath); err != nil {
		return "", err
	}
	return destPath, nil
}

func (a *App) ImportFullBackup() (bool, error) {
	srcPath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Khôi phục dữ liệu từ tệp sao lưu",
		Filters: []runtime.FileFilter{
			{DisplayName: "Tệp sao lưu JSON (*.json)", Pattern: "*.json"},
		},
	})
	if err != nil || srcPath == "" {
		return false, err
	}
	if err := a.store.ImportBackup(srcPath); err != nil {
		return false, err
	}
	return true, nil
}

// --- Class & Student Management ---

func (a *App) ListClasses() []models.ClassList {
	return a.students.ListClasses()
}

func (a *App) GetClass(classID string) (*models.ClassList, error) {
	return a.students.GetClass(classID)
}

func (a *App) CreateClass(name string, names []string) (*models.ClassList, error) {
	return a.students.CreateClass(name, names)
}

func (a *App) RenameClass(classID, newName string) (*models.ClassList, error) {
	return a.students.RenameClass(classID, newName)
}

func (a *App) DeleteClass(classID string) error {
	return a.students.DeleteClass(classID)
}

func (a *App) DuplicateClass(classID, newName string) (*models.ClassList, error) {
	return a.students.DuplicateClass(classID, newName)
}

func (a *App) AddStudents(classID string, names []string) (*models.ClassList, error) {
	return a.students.AddStudents(classID, names)
}

func (a *App) UpdateStudent(classID, studentID, newName string) (*models.ClassList, error) {
	return a.students.UpdateStudent(classID, studentID, newName)
}

func (a *App) DeleteStudent(classID, studentID string) (*models.ClassList, error) {
	return a.students.DeleteStudent(classID, studentID)
}

func (a *App) SortStudents(classID, order string) (*models.ClassList, error) {
	return a.students.SortStudents(classID, order)
}

func (a *App) ToggleStudentAbsent(classID, studentID string) (*models.ClassList, error) {
	return a.students.ToggleStudentAbsent(classID, studentID)
}

func (a *App) ClearClassAbsences(classID string) (*models.ClassList, error) {
	return a.students.ClearClassAbsences(classID)
}

func (a *App) AddStudentStars(classID, studentID string, delta int) (*models.ClassList, error) {
	return a.students.AddStudentStars(classID, studentID, delta)
}

func (a *App) ResetClassStars(classID string) (*models.ClassList, error) {
	return a.students.ResetClassStars(classID)
}

func (a *App) SaveQuizQuestions(questions []string) ([]string, error) {
	cleaned := make([]string, 0, len(questions))
	for _, q := range questions {
		t := strings.TrimSpace(q)
		if t != "" {
			cleaned = append(cleaned, t)
		}
	}
	err := a.store.Write(func(data *models.AppData) error {
		data.Settings.QuizQuestions = cleaned
		return nil
	})
	return cleaned, err
}

// --- Excel & CSV Import/Export ---

func (a *App) SelectAndPreviewExcel() (*models.ExcelPreview, error) {
	filePath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Chọn tệp Excel hoặc CSV chứa danh sách học sinh",
		Filters: []runtime.FileFilter{
			{DisplayName: "Excel & CSV (*.xlsx;*.csv)", Pattern: "*.xlsx;*.csv"},
			{DisplayName: "Excel Workbook (*.xlsx)", Pattern: "*.xlsx"},
			{DisplayName: "CSV (*.csv)", Pattern: "*.csv"},
		},
	})
	if err != nil {
		return nil, err
	}
	if filePath == "" {
		return nil, nil
	}
	return excel.ParseFile(filePath)
}

func (a *App) ConfirmImportExcel(filePath, className string, columnIndex int, skipHeader bool) (*models.ClassList, error) {
	if strings.TrimSpace(className) == "" {
		return nil, errors.New("vui lòng nhập tên danh sách lớp")
	}
	names, err := excel.ExtractNames(filePath, columnIndex, skipHeader)
	if err != nil {
		return nil, err
	}
	return a.students.CreateClass(className, names)
}

func (a *App) ExportClassExcel(classID string) (string, error) {
	cls, err := a.students.GetClass(classID)
	if err != nil {
		return "", err
	}
	safeName := strings.NewReplacer("/", "_", "\\", "_", ":", "_", "*", "_", "?", "_", "\"", "_", "<", "_", ">", "_", "|", "_").Replace(cls.Name)
	destPath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           fmt.Sprintf("Xuất danh sách %s", cls.Name),
		DefaultFilename: safeName + ".xlsx",
		Filters: []runtime.FileFilter{
			{DisplayName: "Excel Workbook (*.xlsx)", Pattern: "*.xlsx"},
			{DisplayName: "CSV (*.csv)", Pattern: "*.csv"},
		},
	})
	if err != nil {
		return "", err
	}
	if destPath == "" {
		return "", nil
	}
	if err := excel.ExportClass(cls, destPath); err != nil {
		return "", err
	}
	return destPath, nil
}

func (a *App) ExportSampleExcel() (string, error) {
	destPath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Lưu tệp Excel mẫu danh sách học sinh",
		DefaultFilename: "Mau_Danh_Sach_Hoc_Sinh.xlsx",
		Filters: []runtime.FileFilter{
			{DisplayName: "Excel Workbook (*.xlsx)", Pattern: "*.xlsx"},
		},
	})
	if err != nil {
		return "", err
	}
	if destPath == "" {
		return "", nil
	}
	if err := excel.ExportSampleExcel(destPath); err != nil {
		return "", err
	}
	return destPath, nil
}

// --- Selection Engine ---

func (a *App) Pick(req models.PickRequest) (*models.PickResult, error) {
	return a.selection.Pick(req)
}

func (a *App) SkipLastPick(sessionKey, targetID, historyID string) error {
	return a.selection.SkipLastPick(sessionKey, targetID, historyID)
}

func (a *App) GetSessionStatus(targetType, classID string, rangeMin, rangeMax int) (models.SessionStatus, error) {
	return a.selection.GetSessionStatus(targetType, classID, rangeMin, rangeMax)
}

func (a *App) ResetSession(sessionKey string) error {
	return a.selection.ResetSession(sessionKey)
}

func (a *App) ResetAllSessions() error {
	return a.selection.ResetSession("")
}

func (a *App) MakeRandomGroups(req models.PickRequest, groupCount int) ([][]models.PickCandidate, error) {
	return a.selection.MakeRandomGroups(req, groupCount)
}

func (a *App) PickMultiple(req models.PickRequest, count int) (*models.MultiPickResult, error) {
	return a.selection.PickMultiple(req, count)
}

// --- Games Catalog ---

func (a *App) ListGames() []models.GameInfo {
	return games.Catalog()
}

// --- History ---

func (a *App) ListHistory(classID string) []models.HistoryEntry {
	return a.history.List(classID)
}

func (a *App) DeleteHistoryEntry(entryID string) error {
	return a.history.DeleteEntry(entryID)
}

func (a *App) ClearHistory(classID string) error {
	return a.history.Clear(classID)
}

func (a *App) GetHistoryStats(classID string) models.ClassStats {
	return a.history.Stats(classID)
}

// --- Settings & Window Controls ---

func (a *App) GetSettings() models.Settings {
	var s models.Settings
	a.store.Read(func(data *models.AppData) {
		s = data.Settings
	})
	return s
}

func (a *App) SaveSettings(settings models.Settings) (models.Settings, error) {
	if settings.Volume < 0 {
		settings.Volume = 0
	}
	if settings.Volume > 1 {
		settings.Volume = 1
	}
	if settings.AnimationDuration < 1.5 {
		settings.AnimationDuration = 1.5
	}
	if settings.AnimationDuration > 10 {
		settings.AnimationDuration = 10
	}
	if settings.DefaultMode != "allow_repeat" {
		settings.DefaultMode = "no_repeat"
	}
	if settings.DefaultGame == "" {
		settings.DefaultGame = "ufo"
	}
	if strings.TrimSpace(settings.UpdateManifestURL) == "" {
		settings.UpdateManifestURL = models.DefaultUpdateManifestURL
	}

	if settings.TVScale < 70 || settings.TVScale > 160 {
		settings.TVScale = 100
	}
	if settings.AutoHideTVSec < 0 || settings.AutoHideTVSec > 120 {
		settings.AutoHideTVSec = 0
	}
	if settings.ProjectorMonitor < -1 {
		settings.ProjectorMonitor = -1
	}

	if err := winintegration.SetStartupEnabled(settings.LaunchAtStartup, settings.StartMinimized); err != nil {
		return a.GetSettings(), err
	}

	err := a.store.Write(func(data *models.AppData) error {
		// Preserve FirstRunCompleted if caller didn't explicitly clear it
		if data.Settings.FirstRunCompleted {
			settings.FirstRunCompleted = true
		}
		if settings.QuizQuestions == nil {
			settings.QuizQuestions = data.Settings.QuizQuestions
		}
		data.Settings = settings
		return nil
	})
	return settings, err
}

func (a *App) ToggleFullscreen() bool {
	if a.fullscreen {
		runtime.WindowUnfullscreen(a.ctx)
		a.fullscreen = false
	} else {
		runtime.WindowFullscreen(a.ctx)
		a.fullscreen = true
	}
	return a.fullscreen
}

func (a *App) IsFullscreen() bool {
	return a.fullscreen
}

func (a *App) GetDataInfo() map[string]string {
	return map[string]string{
		"version":   models.AppVersion,
		"dataDir":   a.store.DataDir(),
		"backupDir": a.store.BackupDir(),
		"filePath":  a.store.FilePath(),
	}
}

// --- Teacher PowerPoint / Dual-Monitor Projector / Taskbar Pin Helpers ---

func (a *App) ListMonitors() []winintegration.MonitorInfo {
	return winintegration.ListMonitors()
}

// ToggleProjectorScreen moves the app onto the secondary TV/Projector display (with Always-On-Top over PowerPoint),
// or brings it back to the primary Laptop screen. If only 1 display is connected, toggles Always-On-Top over PowerPoint.
func (a *App) ToggleProjectorScreen() (map[string]interface{}, error) {
	monitors := winintegration.ListMonitors()
	if len(monitors) >= 2 {
		curIdx := winintegration.CurrentMonitorIndex()
		// Find first non-primary monitor (Classroom TV / Projector)
		projIdx := -1
		priIdx := 0
		for _, m := range monitors {
			if m.IsPrimary {
				priIdx = m.Index
			} else if projIdx == -1 {
				projIdx = m.Index
			}
		}
		if projIdx == -1 {
			projIdx = 1
		}

		if curIdx != projIdx {
			// Move onto Classroom TV / Projector & keep above PowerPoint slideshow
			info, err := winintegration.MoveToMonitor(projIdx, true, true)
			a.onProjector = true
			a.alwaysTop = true
			lbl := "TV / Máy chiếu"
			if info != nil {
				lbl = info.Label
			}
			return map[string]interface{}{
				"onProjector": true,
				"alwaysTop":   true,
				"monitorCount": len(monitors),
				"message":     "Đã đưa ứng dụng sang " + lbl + " (nổi trên PowerPoint để cả lớp cùng xem)!",
			}, err
		}

		// Move back to Teacher's primary Laptop screen
		info, err := winintegration.MoveToMonitor(priIdx, false, false)
		a.onProjector = false
		a.alwaysTop = false
		lbl := "Màn hình Laptop"
		if info != nil {
			lbl = info.Label
		}
		return map[string]interface{}{
			"onProjector": false,
			"alwaysTop":   false,
			"monitorCount": len(monitors),
			"message":     "Đã thu ứng dụng về lại " + lbl + ".",
		}, err
	}

	// Single display / Duplicate mode: toggle Always-On-Top so PowerPoint F5 doesn't cover the app
	a.alwaysTop = !a.alwaysTop
	a.onProjector = a.alwaysTop
	winintegration.SetWindowTopMost(a.alwaysTop)
	msg := "Đã tắt chế độ nổi trên PowerPoint."
	if a.alwaysTop {
		msg = "Đã bật Luôn nổi trên PowerPoint! Khi mở slide F5, bảng gọi vẫn hiển thị để học sinh theo dõi."
	}
	return map[string]interface{}{
		"onProjector":  a.onProjector,
		"alwaysTop":    a.alwaysTop,
		"monitorCount": len(monitors),
		"message":      msg,
	}, nil
}

// SetMiniOverlayMode switches between Full Game Window and a compact PowerPoint Floating Widget.
func (a *App) SetMiniOverlayMode(enabled bool, preferProjector bool) (bool, error) {
	if a.ctx == nil {
		return false, nil
	}
	if enabled {
		if a.fullscreen {
			runtime.WindowUnfullscreen(a.ctx)
			a.fullscreen = false
		}
		runtime.WindowSetMinSize(a.ctx, 350, 195)
		targetIdx := winintegration.CurrentMonitorIndex()
		monitors := winintegration.ListMonitors()
		if preferProjector && len(monitors) >= 2 {
			for _, m := range monitors {
				if !m.IsPrimary {
					targetIdx = m.Index
					break
				}
			}
		}
		_, err := winintegration.PlaceMiniWidget(targetIdx, 420, 236)
		a.miniMode = true
		a.alwaysTop = true
		return true, err
	}

	// Restore full window cleanly on the teacher's primary monitor (never lock TopMost or overflow)
	a.miniMode = false
	a.onProjector = false
	a.alwaysTop = false
	runtime.WindowSetMinSize(a.ctx, 960, 640)
	priIdx := 0
	for _, m := range winintegration.ListMonitors() {
		if m.IsPrimary {
			priIdx = m.Index
			break
		}
	}
	_, err := winintegration.MoveToMonitor(priIdx, false, false)
	return false, err
}

func (a *App) SetAlwaysOnTop(enabled bool) bool {
	a.alwaysTop = enabled
	winintegration.SetWindowTopMost(enabled)
	return a.alwaysTop
}

func (a *App) CreateDesktopAndTaskbarShortcuts() (string, error) {
	return winintegration.CreateShortcutsAndTryPinTaskbar("", true, true, true)
}
