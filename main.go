package main

import (
	"embed"
	"log"
	"os"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"

	"goi-hoc-sinh/internal/winintegration"
)

//go:embed all:frontend
var assets embed.FS

func main() {
	startHidden := false
	projPort := 0
	projMon := -1
	for _, arg := range os.Args[1:] {
		a := strings.ToLower(strings.TrimSpace(arg))
		if strings.HasPrefix(a, "--projector=") {
			projPort, _ = strconv.Atoi(strings.TrimPrefix(a, "--projector="))
		} else if strings.HasPrefix(a, "--monitor=") {
			if m, err := strconv.Atoi(strings.TrimPrefix(a, "--monitor=")); err == nil {
				projMon = m
			}
		}
	}
	if projPort > 0 {
		// TV / projector display window: separate process, no tray, no data store, no single-instance lock
		if err := runProjector(projPort, projMon); err != nil {
			log.Printf("projector: %v", err)
		}
		return
	}

	for _, arg := range os.Args[1:] {
		a := strings.ToLower(strings.TrimSpace(arg))
		if a == "--quit-running" {
			winintegration.SignalExistingInstance(true)
			return
		}
		if a == "--autostart" || a == "--minimized" || a == "--hidden" {
			startHidden = true
		}
	}

	// Ensure only a single instance runs so data.json is never contended
	// and clicking the desktop shortcut wakes the background tray window.
	if !winintegration.AcquireSingleInstance() {
		return
	}

	app, err := NewApp()
	if err != nil {
		log.Fatalf("không thể khởi tạo ứng dụng: %v", err)
	}

	err = wails.Run(&options.App{
		Title:            "Gọi Học Sinh – Classroom Random Picker",
		Width:            1280,
		Height:           820,
		MinWidth:         960,
		MinHeight:        640,
		StartHidden:      startHidden,
		BackgroundColour: &options.RGBA{R: 248, G: 250, B: 252, A: 1},
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup:     app.startup,
		OnBeforeClose: app.beforeClose,
		OnShutdown:    app.shutdown,
		Bind: []interface{}{
			app,
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			DisableWindowIcon:    false,
		},
	})

	if err != nil {
		log.Fatalf("lỗi chạy ứng dụng Wails: %v", err)
	}
}
