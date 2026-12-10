package history

import (
	"goi-hoc-sinh/internal/models"
	"goi-hoc-sinh/internal/storage"
)

// Manager handles pick history queries, cleanup, and per-class statistics.
type Manager struct {
	store *storage.Store
}

// NewManager creates a history manager.
func NewManager(store *storage.Store) *Manager {
	return &Manager{store: store}
}

// List returns history entries, optionally filtered by classID (empty returns all).
func (m *Manager) List(classID string) []models.HistoryEntry {
	var out []models.HistoryEntry
	m.store.Read(func(data *models.AppData) {
		out = make([]models.HistoryEntry, 0, len(data.History))
		for _, h := range data.History {
			if classID == "" || h.ClassID == classID {
				out = append(out, h)
			}
		}
	})
	return out
}

// DeleteEntry removes a single history entry by ID.
func (m *Manager) DeleteEntry(entryID string) error {
	return m.store.Write(func(data *models.AppData) error {
		out := make([]models.HistoryEntry, 0, len(data.History))
		for _, h := range data.History {
			if h.ID != entryID {
				out = append(out, h)
			}
		}
		data.History = out
		return nil
	})
}

// Clear removes all history entries or only entries belonging to classID.
func (m *Manager) Clear(classID string) error {
	return m.store.Write(func(data *models.AppData) error {
		if classID == "" {
			data.History = []models.HistoryEntry{}
			return nil
		}
		out := make([]models.HistoryEntry, 0, len(data.History))
		for _, h := range data.History {
			if h.ClassID != classID {
				out = append(out, h)
			}
		}
		data.History = out
		return nil
	})
}

// Stats returns per-class and per-target call counts.
func (m *Manager) Stats(classID string) models.ClassStats {
	stats := models.ClassStats{
		ClassID:  classID,
		ByTarget: map[string]int{},
	}
	m.store.Read(func(data *models.AppData) {
		for _, h := range data.History {
			if classID != "" && h.ClassID != classID {
				continue
			}
			if stats.ClassName == "" {
				stats.ClassName = h.ClassName
			}
			stats.TotalCalls++
			stats.ByTarget[h.TargetLabel]++
		}
	})
	return stats
}
