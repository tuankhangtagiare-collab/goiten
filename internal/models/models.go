package models

// AppVersion is the current semantic version of Goi Hoc Sinh.
const AppVersion = "1.5.0"

// DefaultUpdateManifestURL points to version.json on the official GitHub repository.
const DefaultUpdateManifestURL = "https://raw.githubusercontent.com/tuankhangtagiare-collab/goiten/main/version.json"

// Student represents a single student in a class list.
type Student struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Stars  int    `json:"stars,omitempty"`
	Absent bool   `json:"absent,omitempty"`
}

// ClassList represents a saved classroom roster.
type ClassList struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Students  []Student `json:"students"`
	CreatedAt string    `json:"createdAt"`
	UpdatedAt string    `json:"updatedAt"`
}

// HistoryEntry records a single random selection event.
type HistoryEntry struct {
	ID          string `json:"id"`
	ClassID     string `json:"classId"`
	ClassName   string `json:"className"`
	TargetType  string `json:"targetType"`  // "name" or "number"
	TargetID    string `json:"targetId"`    // student ID or number string
	TargetLabel string `json:"targetLabel"` // student name or number string
	GameID      string `json:"gameId"`
	GameName    string `json:"gameName"`
	Mode        string `json:"mode"` // "no_repeat" or "allow_repeat"
	Timestamp   string `json:"timestamp"`
}

// Settings holds persistent user preferences.
type Settings struct {
	SoundEnabled      bool    `json:"soundEnabled"`
	EffectsEnabled    bool    `json:"effectsEnabled"`
	Volume            float64 `json:"volume"`            // 0.0 to 1.0
	AnimationDuration float64 `json:"animationDuration"` // seconds (e.g. 4.5)
	DefaultGame       string  `json:"defaultGame"`
	DefaultMode       string  `json:"defaultMode"`       // "no_repeat" or "allow_repeat"
	MinimizeToTray    bool    `json:"minimizeToTray"`    // hide to system tray on window [X]
	LaunchAtStartup   bool    `json:"launchAtStartup"`   // start automatically with Windows 10/11
	StartMinimized    bool    `json:"startMinimized"`    // start hidden in tray on Windows boot
	FirstRunCompleted bool    `json:"firstRunCompleted"` // false until initial setup wizard finishes
	SkippedVersion    string   `json:"skippedVersion"`    // version user chose to skip
	UpdateManifestURL string   `json:"updateManifestUrl"` // JSON manifest or GitHub release API URL
	QuizQuestions     []string `json:"quizQuestions,omitempty"`
	AutoProject       bool     `json:"autoProject"`       // tự động mở cửa sổ TV khi bấm Random
	AutoHideTVSec     int      `json:"autoHideTvSec"`     // 0 = giữ nguyên, >0 = tự thu kết quả trên TV sau N giây
	ProjectorMonitor  int      `json:"projectorMonitor"`  // -1 = tự chọn màn không phải chính, >=0 = chỉ định màn hình
	TVScale           int      `json:"tvScale,omitempty"` // 100 = mặc định, 80..150 (%)
}

// SessionState tracks picked items in no-repeat mode per session key.
type SessionState struct {
	UsedByKey map[string][]string `json:"usedByKey"`
}

// AppData is the root structure persisted locally as JSON.
type AppData struct {
	Version  int            `json:"version"`
	Classes  []ClassList    `json:"classes"`
	History  []HistoryEntry `json:"history"`
	Settings Settings       `json:"settings"`
	Session  SessionState   `json:"session"`
}

// PickCandidate is a unified selectable item (student or number).
type PickCandidate struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// PickRequest is sent from frontend to backend Selection Engine.
type PickRequest struct {
	TargetType string `json:"targetType"` // "name" or "number"
	ClassID    string `json:"classId"`    // used when TargetType == "name"
	RangeMin   int    `json:"rangeMin"`   // used when TargetType == "number"
	RangeMax   int    `json:"rangeMax"`   // used when TargetType == "number"
	Mode       string `json:"mode"`       // "no_repeat" or "allow_repeat"
	GameID     string `json:"gameId"`
}

// PickResult is returned by the backend Selection Engine.
type PickResult struct {
	Winner       PickCandidate   `json:"winner"`
	Candidates   []PickCandidate `json:"candidates"`
	TotalCount   int             `json:"totalCount"`
	UsedCount    int             `json:"usedCount"`
	Remaining    int             `json:"remaining"`
	Exhausted    bool            `json:"exhausted"`
	HistoryEntry *HistoryEntry   `json:"historyEntry,omitempty"`
	SessionKey   string          `json:"sessionKey"`
	QuizQuestion string          `json:"quizQuestion,omitempty"`
}

// MultiPickResult holds multiple simultaneously selected candidates for board exercises.
type MultiPickResult struct {
	Winners    []PickCandidate `json:"winners"`
	Questions  []string        `json:"questions,omitempty"`
	TotalCount int             `json:"totalCount"`
	UsedCount  int             `json:"usedCount"`
	Remaining  int             `json:"remaining"`
	Exhausted  bool            `json:"exhausted"`
	SessionKey string          `json:"sessionKey"`
}

// SessionStatus summarizes remaining/used items for a session key.
type SessionStatus struct {
	SessionKey string   `json:"sessionKey"`
	Total      int      `json:"total"`
	UsedIDs    []string `json:"usedIds"`
	UsedCount  int      `json:"usedCount"`
	Remaining  int      `json:"remaining"`
	Exhausted  bool     `json:"exhausted"`
}

// ExcelPreview holds parsed spreadsheet data for user column selection.
type ExcelPreview struct {
	FilePath  string     `json:"filePath"`
	FileName  string     `json:"fileName"`
	SheetName string     `json:"sheetName"`
	Headers   []string   `json:"headers"`
	Rows      [][]string `json:"rows"`
	TotalRows int        `json:"totalRows"`
	Suggested int        `json:"suggestedColumn"`
}

// GameInfo describes one of the 10 built-in games.
type GameInfo struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	ShortName   string `json:"shortName"`
	Description string `json:"description"`
	Accent      string `json:"accent"`
	Category    string `json:"category"`
}

// ClassStats summarizes call counts for a class or number range.
type ClassStats struct {
	ClassID    string         `json:"classId"`
	ClassName  string         `json:"className"`
	TotalCalls int            `json:"totalCalls"`
	ByTarget   map[string]int `json:"byTarget"`
}

// UpdateInfo describes version check results shown in the UI banner.
type UpdateInfo struct {
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	HasUpdate      bool   `json:"hasUpdate"`
	Skipped        bool   `json:"skipped"`
	ReleaseNotes   string `json:"releaseNotes"`
	DownloadURL    string `json:"downloadUrl"`
	PublishedAt    string `json:"publishedAt"`
}

// BootstrapData bundles all initial state into a single fast IPC payload on startup.
type BootstrapData struct {
	AppVersion    string         `json:"appVersion"`
	Classes       []ClassList    `json:"classes"`
	Games         []GameInfo     `json:"games"`
	RecentHistory []HistoryEntry `json:"recentHistory"`
	HistoryCount  int            `json:"historyCount"`
	Settings      Settings       `json:"settings"`
}

// DefaultSettings returns the out-of-the-box configuration.
func DefaultSettings() Settings {
	return Settings{
		SoundEnabled:      true,
		EffectsEnabled:    true,
		Volume:            0.7,
		AnimationDuration: 4.5,
		DefaultGame:       "ufo",
		DefaultMode:       "no_repeat",
		MinimizeToTray:    true,
		LaunchAtStartup:   false,
		StartMinimized:    true,
		FirstRunCompleted: false,
		AutoProject:       true,
		AutoHideTVSec:     0,
		ProjectorMonitor:  -1,
		TVScale:           100,
		SkippedVersion:    "",
		UpdateManifestURL: DefaultUpdateManifestURL,
	}
}
