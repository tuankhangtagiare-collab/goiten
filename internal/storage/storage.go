package storage

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"goi-hoc-sinh/internal/models"
)

// Store manages thread-safe, crash-resilient atomic local JSON persistence with rolling backups.
type Store struct {
	mu        sync.RWMutex
	filePath  string
	backupDir string
	dataDir   string
	data      models.AppData
}

// NewStore initializes or loads the local application database.
func NewStore() (*Store, error) {
	configDir, err := os.UserConfigDir()
	if err != nil || configDir == "" {
		home, homeErr := os.UserHomeDir()
		if homeErr != nil {
			configDir = "."
		} else {
			configDir = home
		}
	}

	dataDir := filepath.Join(configDir, "GoiHocSinh")
	backupDir := filepath.Join(dataDir, "backups")
	if err := os.MkdirAll(backupDir, 0o755); err != nil {
		return nil, fmt.Errorf("không thể tạo thư mục dữ liệu: %w", err)
	}

	s := &Store{
		dataDir:   dataDir,
		backupDir: backupDir,
		filePath:  filepath.Join(dataDir, "data.json"),
		data:      newEmptyData(),
	}

	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func newEmptyData() models.AppData {
	return models.AppData{
		Version:  4,
		Classes:  []models.ClassList{},
		History:  []models.HistoryEntry{},
		Settings: models.DefaultSettings(),
		Session: models.SessionState{
			UsedByKey: map[string][]string{},
		},
	}
}

// DataDir returns the directory where local data is stored.
func (s *Store) DataDir() string {
	return s.dataDir
}

// BackupDir returns the automatic rolling backup directory.
func (s *Store) BackupDir() string {
	return s.backupDir
}

// FilePath returns the full path to data.json.
func (s *Store) FilePath() string {
	return s.filePath
}

func normalizeAppData(parsed *models.AppData) {
	if parsed.Version < 2 {
		// Seamless migration from v1: preserve all classes/history and enable tray defaults
		parsed.Settings.MinimizeToTray = true
		parsed.Settings.StartMinimized = true
		parsed.Version = 2
	}
	if parsed.Version < 3 {
		parsed.Settings.AutoProject = true
		parsed.Version = 3
	}
	if parsed.Version < 4 {
		parsed.Settings.ProjectorMonitor = -1
		if parsed.Settings.TVScale <= 0 {
			parsed.Settings.TVScale = 100
		}
		parsed.Version = 4
	}
	if parsed.Version < 5 {
		if parsed.Settings.AutoHideTVSec == 0 {
			parsed.Settings.AutoHideTVSec = 3
		}
		parsed.Version = 5
	}
	if parsed.Settings.TVScale < 70 || parsed.Settings.TVScale > 160 {
		parsed.Settings.TVScale = 100
	}
	if parsed.Settings.AutoHideTVSec < 0 || parsed.Settings.AutoHideTVSec > 120 {
		parsed.Settings.AutoHideTVSec = 0
	}
	if parsed.Classes == nil {
		parsed.Classes = []models.ClassList{}
	}
	// Deduplicate class IDs and student IDs defensively so classes can never collide
	seenClasses := make(map[string]bool, len(parsed.Classes))
	for i := range parsed.Classes {
		if parsed.Classes[i].ID == "" || seenClasses[parsed.Classes[i].ID] {
			parsed.Classes[i].ID = NewID("cls")
		}
		seenClasses[parsed.Classes[i].ID] = true
		if parsed.Classes[i].Students == nil {
			parsed.Classes[i].Students = []models.Student{}
		}
		seenStu := make(map[string]bool, len(parsed.Classes[i].Students))
		for j := range parsed.Classes[i].Students {
			if parsed.Classes[i].Students[j].ID == "" || seenStu[parsed.Classes[i].Students[j].ID] {
				parsed.Classes[i].Students[j].ID = NewID("stu")
			}
			seenStu[parsed.Classes[i].Students[j].ID] = true
		}
	}
	if parsed.History == nil {
		parsed.History = []models.HistoryEntry{}
	}
	if parsed.Session.UsedByKey == nil {
		parsed.Session.UsedByKey = map[string][]string{}
	}
	if parsed.Settings.AnimationDuration <= 0 {
		def := models.DefaultSettings()
		def.FirstRunCompleted = parsed.Settings.FirstRunCompleted
		parsed.Settings = def
	}
	if parsed.Settings.DefaultGame == "" {
		parsed.Settings.DefaultGame = "ufo"
	}
	if parsed.Settings.DefaultMode == "" {
		parsed.Settings.DefaultMode = "no_repeat"
	}
	if parsed.Settings.UpdateManifestURL == "" || strings.Contains(parsed.Settings.UpdateManifestURL, "khang/goi-hoc-sinh") {
		parsed.Settings.UpdateManifestURL = models.DefaultUpdateManifestURL
	}
}

func (s *Store) tryParseFile(path string) (*models.AppData, []byte, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil, raw, errors.New("empty file")
	}
	var parsed models.AppData
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, raw, err
	}
	normalizeAppData(&parsed)
	return &parsed, raw, nil
}

func (s *Store) load() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	parsed, raw, err := s.tryParseFile(s.filePath)
	if err == nil {
		s.data = *parsed
		s.writeDailySnapshotLocked(raw)
		return s.saveLocked()
	}

	if os.IsNotExist(err) {
		// Check if an interrupted .bak or .tmp exists before creating fresh empty data
		for _, candidate := range s.recoveryCandidatesLocked() {
			if rec, _, recErr := s.tryParseFile(candidate); recErr == nil {
				s.data = *rec
				return s.saveLocked()
			}
		}
		s.data = newEmptyData()
		return s.saveLocked()
	}

	// Main file exists but failed JSON parse: preserve corrupt copy & recover from .bak or rolling snapshots!
	if len(raw) > 0 {
		corruptPath := fmt.Sprintf("%s.corrupt_%s.bak", s.filePath, time.Now().Format("20060102_150405"))
		_ = os.WriteFile(corruptPath, raw, 0o644)
	}
	for _, candidate := range s.recoveryCandidatesLocked() {
		if rec, _, recErr := s.tryParseFile(candidate); recErr == nil {
			s.data = *rec
			return s.saveLocked()
		}
	}

	s.data = newEmptyData()
	return s.saveLocked()
}

func (s *Store) recoveryCandidatesLocked() []string {
	candidates := []string{
		s.filePath + ".bak",
		s.filePath + ".tmp",
	}
	entries, err := os.ReadDir(s.backupDir)
	if err == nil {
		names := make([]string, 0, len(entries))
		for _, e := range entries {
			if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
				names = append(names, filepath.Join(s.backupDir, e.Name()))
			}
		}
		// Newest snapshot first
		sort.Sort(sort.Reverse(sort.StringSlice(names)))
		candidates = append(candidates, names...)
	}
	return candidates
}

func (s *Store) writeDailySnapshotLocked(raw []byte) {
	if len(raw) == 0 {
		return
	}
	snapName := fmt.Sprintf("snapshot_%s.json", time.Now().Format("2006-01-02"))
	snapPath := filepath.Join(s.backupDir, snapName)
	if _, err := os.Stat(snapPath); os.IsNotExist(err) {
		_ = os.WriteFile(snapPath, raw, 0o644)
		// Prune older snapshots beyond 7 days
		if entries, err := os.ReadDir(s.backupDir); err == nil && len(entries) > 7 {
			names := make([]string, 0, len(entries))
			for _, e := range entries {
				if !e.IsDir() && strings.HasPrefix(e.Name(), "snapshot_") {
					names = append(names, filepath.Join(s.backupDir, e.Name()))
				}
			}
			sort.Strings(names)
			for i := 0; i < len(names)-7; i++ {
				_ = os.Remove(names[i])
			}
		}
	}
}

// writeFileSynced writes data and forces an OS fsync to disk before closing.
func writeFileSynced(path string, payload []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	if _, err := f.Write(payload); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}

// saveLocked atomically persists data to disk using synced temp file + backup + rename.
func (s *Store) saveLocked() error {
	payload, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return fmt.Errorf("lỗi mã hóa dữ liệu JSON: %w", err)
	}

	tmpPath := s.filePath + ".tmp"
	if err := writeFileSynced(tmpPath, payload); err != nil {
		return fmt.Errorf("không thể ghi tệp tạm: %w", err)
	}

	// Keep an immediate .bak mirror of the last known good data.json
	if existing, err := os.ReadFile(s.filePath); err == nil && len(existing) > 2 {
		_ = os.WriteFile(s.filePath+".bak", existing, 0o644)
	}

	if err := os.Rename(tmpPath, s.filePath); err != nil {
		if writeErr := writeFileSynced(s.filePath, payload); writeErr != nil {
			_ = os.Remove(tmpPath)
			return fmt.Errorf("không thể lưu tệp dữ liệu: %w", writeErr)
		}
		_ = os.Remove(tmpPath)
	}
	return nil
}

// ExportBackup writes a verified full JSON backup to destPath.
func (s *Store) ExportBackup(destPath string) error {
	s.mu.RLock()
	payload, err := json.MarshalIndent(s.data, "", "  ")
	s.mu.RUnlock()
	if err != nil {
		return err
	}
	return writeFileSynced(destPath, payload)
}

// ImportBackup validates and restores a full JSON backup from srcPath, saving a safety snapshot first.
func (s *Store) ImportBackup(srcPath string) error {
	parsed, _, err := s.tryParseFile(srcPath)
	if err != nil {
		return fmt.Errorf("tệp sao lưu không hợp lệ hoặc bị hỏng: %w", err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	// Save pre-restore safety backup
	if prev, err := json.MarshalIndent(s.data, "", "  "); err == nil {
		prePath := filepath.Join(s.backupDir, fmt.Sprintf("pre_restore_%s.json", time.Now().Format("20060102_150405")))
		_ = os.WriteFile(prePath, prev, 0o644)
	}

	s.data = *parsed
	return s.saveLocked()
}

// Flush forces an immediate disk sync of the current in-memory state (used before shutdown).
func (s *Store) Flush() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.saveLocked()
}

// Read executes a read-only callback under the store read lock.
func (s *Store) Read(fn func(data *models.AppData)) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	fn(&s.data)
}

// Write executes a mutating callback under the write lock and persists changes atomically.
func (s *Store) Write(fn func(data *models.AppData) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := fn(&s.data); err != nil {
		return err
	}
	return s.saveLocked()
}

// NewID generates a cryptographically random unique identifier.
func NewID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}
