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
		// If operating on 1 monitor (Duplicate mode) while PowerPoint is active, bring window forward so students see it!
		if len(winintegration.ListMonitors()) < 2 {
			a.ShowMainWindow()
		}
		runtime.EventsEmit(a.ctx, "app:hotkey-pick")
	case 2: // Ctrl+Alt+T  -> toggle TV window
		runtime.EventsEmit(a.ctx, "app:hotkey-projector")
	case 3: // Ctrl+Alt+H  -> show control window
		a.ShowMainWindow()
	case 4: // Ctrl+Alt+B  -> black screen on TV
		a.hub.Publish("blackout", "{}")
	}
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
	if len(winintegration.ListMonitors()) < 2 {
		a.projMu.Unlock()
		return false, errors.New("Chưa phát hiện màn hình thứ 2 (TV / máy chiếu). Hãy cắm HDMI và chọn chế độ Extend – Mở rộng (phím Windows + P).")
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
	cmd := exec.Command(exe, fmt.Sprintf("--projector=%d", port))
	if err := cmd.Start(); err != nil {
		a.projMu.Unlock()
		return false, fmt.Errorf("không thể mở cửa sổ TV: %w", err)
	}
	a.projCmd = cmd
	a.projRunning = true
	a.projMu.Unlock()

	go func() {
		_ = cmd.Wait()
		a.projMu.Lock()
		if a.projCmd == cmd {
			a.projCmd = nil
			a.projRunning = false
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
