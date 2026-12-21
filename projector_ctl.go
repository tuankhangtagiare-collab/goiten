package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"goi-hoc-sinh/internal/winintegration"
)

// onHotkey handles the system-wide shortcuts (work even when PowerPoint is in slideshow mode).
func (a *App) onHotkey(id int) {
	if a.ctx == nil {
		return
	}
	switch id {
	case 1: // Ctrl+Alt+R  -> random
		// Ensure the control window is unminimized/visible so WebView2 never throttles animation
		if len(winintegration.ListMonitors()) < 2 {
			a.ShowMainWindow()
		} else {
			runtime.WindowUnminimise(a.ctx)
			runtime.WindowShow(a.ctx)
		}
		runtime.EventsEmit(a.ctx, "app:hotkey-pick")
	case 2: // Ctrl+Alt+T  -> toggle TV window
		runtime.EventsEmit(a.ctx, "app:hotkey-projector")
	case 3: // Ctrl+Alt+H  -> show control window
		a.ShowMainWindow()
	case 4: // Ctrl+Alt+B  -> black screen on TV
		a.ToggleProjectorBlackout()
	case 5: // Ctrl+Alt+X  -> hide winner overlay on TV & teacher window
		a.hub.Publish("hide", "{}")
		runtime.EventsEmit(a.ctx, "app:hotkey-hide")
	}
}

// ToggleProjectorBlackout toggles the TV blackout curtain and notifies the control UI.
func (a *App) ToggleProjectorBlackout() bool {
	a.projMu.Lock()
	a.projBlackout = !a.projBlackout
	b := a.projBlackout
	a.projMu.Unlock()
	a.hub.Publish("blackout", fmt.Sprintf(`{"black":%v}`, b))
	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "projector:blackout", b)
	}
	return b
}

// IsProjectorBlackout reports whether the TV window is currently blacked out.
func (a *App) IsProjectorBlackout() bool {
	a.projMu.Lock()
	defer a.projMu.Unlock()
	return a.projBlackout
}

// IsProjectorActive reports whether the TV window process is running.
func (a *App) IsProjectorActive() bool {
	a.projMu.Lock()
	defer a.projMu.Unlock()
	return a.projRunning
}

// StartProjector opens the dedicated TV / projector window on the second monitor.
// The teacher's control window is left untouched (position, size and focus).
func (a *App) StartProjector() (bool, error) {
	a.projMu.Lock()
	if a.projRunning {
		a.projMu.Unlock()
		return true, nil
	}
	monitors := winintegration.ListMonitors()
	s := a.GetSettings()
	targetMon := s.ProjectorMonitor
	if len(monitors) < 2 && targetMon < 0 {
		a.projMu.Unlock()
		return false, errors.New("Chưa phát hiện màn hình thứ 2 (TV / máy chiếu). Hãy cắm HDMI và chọn chế độ Extend – Mở rộng (phím Windows + P).")
	}
	if targetMon >= len(monitors) {
		targetMon = -1
	}
	port, err := a.hub.Start()
	if err != nil {
		a.projMu.Unlock()
		return false, err
	}
	exe, err := os.Executable()
	if err != nil {
		a.projMu.Unlock()
		return false, err
	}

	wasForeground := winintegration.IsMainForeground()
	cmd := exec.Command(exe, fmt.Sprintf("--projector=%d", port), fmt.Sprintf("--monitor=%d", targetMon))
	if err := cmd.Start(); err != nil {
		a.projMu.Unlock()
		return false, fmt.Errorf("không thể mở cửa sổ TV: %w", err)
	}
	a.projCmd = cmd
	a.projRunning = true
	a.projBlackout = false
	a.projMu.Unlock()

	go func() {
		_ = cmd.Wait()
		a.projMu.Lock()
		if a.projCmd == cmd {
			a.projCmd = nil
			a.projRunning = false
			a.projBlackout = false
		}
		a.projMu.Unlock()
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "projector:closed")
		}
	}()

	// Wait until the TV window is connected so the very first animation is in sync.
	a.hub.WaitForClient(5 * time.Second)
	if wasForeground {
		time.Sleep(250 * time.Millisecond)
		winintegration.FocusOwnWindow()
	}
	return true, nil
}

// StopProjector closes the TV window.
func (a *App) StopProjector() {
	a.hub.Publish("quit", "{}")
	time.Sleep(220 * time.Millisecond)
	a.projMu.Lock()
	cmd := a.projCmd
	a.projMu.Unlock()
	if cmd != nil && cmd.Process != nil {
		_ = cmd.Process.Kill()
	}
}

// ProjectorPublish forwards a display event (scene / play / hide / timer) to the TV window.
func (a *App) ProjectorPublish(kind, payload string) {
	if !a.IsProjectorActive() {
		return
	}
	a.hub.Publish(kind, payload)
}
