package updater

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"goi-hoc-sinh/internal/models"
)

// remoteManifest supports both simple version.json files and GitHub Releases API responses.
type remoteManifest struct {
	// Simple version.json format
	Version      string `json:"version"`
	ReleaseNotes string `json:"notes"`
	DownloadURL  string `json:"downloadUrl"`
	PublishedAt  string `json:"publishedAt"`

	// GitHub Releases API format
	TagName string `json:"tag_name"`
	Body    string `json:"body"`
	HTMLURL string `json:"html_url"`
	Assets  []struct {
		Name               string `json:"name"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

// Check queries a remote HTTPS manifest or local JSON manifest file for updates.
// Fails fast and quietly when offline so offline classroom PCs are never interrupted.
func Check(manifestURL, skippedVersion string, manual bool) (*models.UpdateInfo, error) {
	info := &models.UpdateInfo{
		CurrentVersion: models.AppVersion,
		LatestVersion:  models.AppVersion,
		HasUpdate:      false,
	}

	target := strings.TrimSpace(manifestURL)
	if target == "" {
		target = models.DefaultUpdateManifestURL
	}

	var raw []byte
	var err error

	if strings.HasPrefix(strings.ToLower(target), "http://") || strings.HasPrefix(strings.ToLower(target), "https://") {
		client := &http.Client{Timeout: 3500 * time.Millisecond}
		req, reqErr := http.NewRequest(http.MethodGet, target, nil)
		if reqErr != nil {
			return info, reqErr
		}
		req.Header.Set("User-Agent", "GoiHocSinh-Updater/"+models.AppVersion)
		req.Header.Set("Accept", "application/json")

		resp, httpErr := client.Do(req)
		if httpErr != nil {
			if manual {
				return info, errors.New("không thể kết nối máy chủ cập nhật (kiểm tra kết nối mạng)")
			}
			return info, nil
		}
		defer func() { _ = resp.Body.Close() }()

		if resp.StatusCode != http.StatusOK {
			if manual {
				return info, fmt.Errorf("chưa có bản phát hành mới trên máy chủ (HTTP %d)", resp.StatusCode)
			}
			return info, nil
		}
		raw, err = io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if err != nil {
			return info, nil
		}
	} else {
		// Local file path support (for LAN deployment or publisher testing)
		raw, err = os.ReadFile(target)
		if err != nil {
			if manual {
				return info, fmt.Errorf("không đọc được tệp cấu hình cập nhật: %w", err)
			}
			return info, nil
		}
	}

	var m remoteManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		if manual {
			return info, errors.New("dữ liệu phiên bản không đúng định dạng JSON")
		}
		return info, nil
	}

	latest := strings.TrimPrefix(strings.TrimSpace(m.Version), "v")
	if latest == "" {
		latest = strings.TrimPrefix(strings.TrimSpace(m.TagName), "v")
	}
	if latest == "" {
		return info, nil
	}

	notes := strings.TrimSpace(m.ReleaseNotes)
	if notes == "" {
		notes = strings.TrimSpace(m.Body)
	}

	dlURL := strings.TrimSpace(m.DownloadURL)
	if dlURL == "" {
		for _, a := range m.Assets {
			lower := strings.ToLower(a.Name)
			if strings.HasSuffix(lower, ".exe") {
				dlURL = a.BrowserDownloadURL
				break
			}
		}
		if dlURL == "" {
			dlURL = m.HTMLURL
		}
	}

	isNewer := CompareSemver(latest, models.AppVersion) > 0
	isSkipped := !manual && skippedVersion != "" && strings.TrimPrefix(skippedVersion, "v") == latest

	info.LatestVersion = latest
	info.ReleaseNotes = notes
	info.DownloadURL = dlURL
	info.PublishedAt = m.PublishedAt
	info.Skipped = isSkipped
	info.HasUpdate = isNewer && !isSkipped

	return info, nil
}

// DownloadAndLaunchInstaller downloads a direct .exe update package to %TEMP% and launches it.
func DownloadAndLaunchInstaller(downloadURL string, onProgress func(percent int)) (string, error) {
	u := strings.TrimSpace(downloadURL)
	if u == "" {
		return "", errors.New("đường dẫn tải bản cập nhật trống")
	}

	destPath := filepath.Join(os.TempDir(), "GoiHocSinh-Update-Setup.exe")

	if strings.HasPrefix(strings.ToLower(u), "http://") || strings.HasPrefix(strings.ToLower(u), "https://") {
		client := &http.Client{Timeout: 5 * time.Minute}
		resp, err := client.Get(u)
		if err != nil {
			return "", fmt.Errorf("lỗi tải bản cập nhật: %w", err)
		}
		defer func() { _ = resp.Body.Close() }()
		if resp.StatusCode != http.StatusOK {
			return "", fmt.Errorf("máy chủ trả về mã lỗi HTTP %d", resp.StatusCode)
		}

		out, err := os.Create(destPath)
		if err != nil {
			return "", fmt.Errorf("không thể tạo tệp cài đặt tạm: %w", err)
		}

		total := resp.ContentLength
		buf := make([]byte, 32*1024)
		var downloaded int64
		lastPct := -1
		for {
			n, readErr := resp.Body.Read(buf)
			if n > 0 {
				if _, wErr := out.Write(buf[:n]); wErr != nil {
					_ = out.Close()
					return "", wErr
				}
				downloaded += int64(n)
				if total > 0 && onProgress != nil {
					pct := int((downloaded * 100) / total)
					if pct != lastPct {
						lastPct = pct
						onProgress(pct)
					}
				}
			}
			if readErr == io.EOF {
				break
			}
			if readErr != nil {
				_ = out.Close()
				return "", readErr
			}
		}
		if err := out.Sync(); err != nil {
			_ = out.Close()
			return "", err
		}
		_ = out.Close()
	} else {
		// Local file copy (LAN share / local test installer)
		raw, err := os.ReadFile(u)
		if err != nil {
			return "", err
		}
		if err := os.WriteFile(destPath, raw, 0o755); err != nil {
			return "", err
		}
		if onProgress != nil {
			onProgress(100)
		}
	}

	// Verify Windows PE header ("MZ") so we never execute an HTML error page
	head, err := os.ReadFile(destPath)
	if err != nil || len(head) < 64 || head[0] != 'M' || head[1] != 'Z' {
		_ = os.Remove(destPath)
		return "", errors.New("tệp tải về không phải bộ cài đặt Windows (.exe) hợp lệ")
	}

	cmd := exec.Command("cmd.exe", "/C", "start", "", destPath)
	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("không thể khởi chạy trình cập nhật: %w", err)
	}
	return destPath, nil
}

// CompareSemver returns 1 if a > b, -1 if a < b, 0 if equal.
func CompareSemver(a, b string) int {
	pa := parseVerParts(a)
	pb := parseVerParts(b)
	for i := 0; i < 3; i++ {
		if pa[i] > pb[i] {
			return 1
		}
		if pa[i] < pb[i] {
			return -1
		}
	}
	return 0
}

func parseVerParts(v string) [3]int {
	var out [3]int
	clean := strings.TrimPrefix(strings.TrimSpace(v), "v")
	if idx := strings.IndexAny(clean, "-+"); idx >= 0 {
		clean = clean[:idx]
	}
	parts := strings.Split(clean, ".")
	for i := 0; i < len(parts) && i < 3; i++ {
		n, _ := strconv.Atoi(parts[i])
		out[i] = n
	}
	return out
}
