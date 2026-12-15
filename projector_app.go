package main

import (
	"context"
	"os"
	"path/filepath"
	"time"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"

	"goi-hoc-sinh/internal/winintegration"
)

const projectorWindowTitle = "GoiHocSinh-Projector"

// ProjectorApp is the tiny backend of the TV / projector window: no data store, display only.
type ProjectorApp struct {
	ctx        context.Context
	port       int
	monitorIdx int
}

func (p *ProjectorApp) startup(ctx context.Context) {
	p.ctx = ctx
	go p.place()
}

// place stretches the window over the TV monitor without stealing focus from the teacher.
func (p *ProjectorApp) place() {
	winintegration.AllowAnyForeground()
	for i := 0; i < 40; i++ {
		hwnd := winintegration.FindOwnWindowByTitle(projectorWindowTitle)
		if hwnd != 0 && winintegration.CoverProjectorMonitor(hwnd, p.monitorIdx) {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	runtime.WindowShow(p.ctx)
}

// GetLaunchMode lets the frontend know it is running as the TV window and where to listen.
func (p *ProjectorApp) GetLaunchMode() map[string]interface{} {
	return map[string]interface{}{"mode": "projector", "port": p.port}
}

// Quit closes the TV window.
func (p *ProjectorApp) Quit() {
	if p.ctx != nil {
		runtime.Quit(p.ctx)
	}
}

func runProjector(port int, monitorIdx int) error {
	pa := &ProjectorApp{port: port, monitorIdx: monitorIdx}
	return wails.Run(&options.App{
		Title:            projectorWindowTitle,
		Width:            1280,
		Height:           720,
		Frameless:        true,
		StartHidden:      true,
		BackgroundColour: &options.RGBA{R: 15, G: 23, B: 42, A: 255},
		AssetServer:      &assetserver.Options{Assets: assets},
		OnStartup:        pa.startup,
		Bind:             []interface{}{pa},
		Windows: &windows.Options{
			WebviewUserDataPath: filepath.Join(os.TempDir(), "GoiHocSinhProjector"),
		},
	})
}
