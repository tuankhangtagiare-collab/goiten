package students

import (
	"errors"
	"sort"
	"strings"
	"time"

	"goi-hoc-sinh/internal/models"
	"goi-hoc-sinh/internal/storage"
)

var (
	ErrEmptyName      = errors.New("tên không được để trống")
	ErrClassNotFound  = errors.New("không tìm thấy danh sách lớp")
	ErrStudentMissing = errors.New("không tìm thấy học sinh")
)

// Manager handles all class list & student CRUD operations.
type Manager struct {
	store *storage.Store
}

// NewManager creates a new student class manager.
func NewManager(store *storage.Store) *Manager {
	return &Manager{store: store}
}

func nowStr() string {
	return time.Now().Format("2006-01-02 15:04:05")
}

// ListClasses returns all saved class lists.
func (m *Manager) ListClasses() []models.ClassList {
	var out []models.ClassList
	m.store.Read(func(data *models.AppData) {
		out = make([]models.ClassList, len(data.Classes))
		copy(out, data.Classes)
	})
	return out
}

// GetClass returns a single class by ID.
func (m *Manager) GetClass(classID string) (*models.ClassList, error) {
	var found *models.ClassList
	m.store.Read(func(data *models.AppData) {
		for _, c := range data.Classes {
			if c.ID == classID {
				cp := c
				cp.Students = append([]models.Student{}, c.Students...)
				found = &cp
				return
			}
		}
	})
	if found == nil {
		return nil, ErrClassNotFound
	}
	return found, nil
}

// CreateClass creates a new class list with optional initial student names.
func (m *Manager) CreateClass(name string, names []string) (*models.ClassList, error) {
	cleanName := strings.TrimSpace(name)
	if cleanName == "" {
		return nil, ErrEmptyName
	}

	now := nowStr()
	list := models.ClassList{
		ID:        storage.NewID("cls"),
		Name:      cleanName,
		Students:  make([]models.Student, 0, len(names)),
		CreatedAt: now,
		UpdatedAt: now,
	}

	for _, raw := range names {
		trimmed := strings.TrimSpace(raw)
		if trimmed != "" {
			list.Students = append(list.Students, models.Student{
				ID:   storage.NewID("stu"),
				Name: trimmed,
			})
		}
	}

	err := m.store.Write(func(data *models.AppData) error {
		data.Classes = append(data.Classes, list)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// RenameClass updates a class name.
func (m *Manager) RenameClass(classID, newName string) (*models.ClassList, error) {
	cleanName := strings.TrimSpace(newName)
	if cleanName == "" {
		return nil, ErrEmptyName
	}

	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				data.Classes[i].Name = cleanName
				data.Classes[i].UpdatedAt = nowStr()
				cp := data.Classes[i]
				updated = &cp
				return nil
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// DeleteClass removes a class and cleans up its session state.
func (m *Manager) DeleteClass(classID string) error {
	return m.store.Write(func(data *models.AppData) error {
		idx := -1
		for i, c := range data.Classes {
			if c.ID == classID {
				idx = i
				break
			}
		}
		if idx == -1 {
			return ErrClassNotFound
		}
		data.Classes = append(data.Classes[:idx], data.Classes[idx+1:]...)
		delete(data.Session.UsedByKey, "class:"+classID)
		return nil
	})
}

// DuplicateClass clones an existing class list with fresh student IDs.
func (m *Manager) DuplicateClass(classID, newName string) (*models.ClassList, error) {
	var created *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		var src *models.ClassList
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				src = &data.Classes[i]
				break
			}
		}
		if src == nil {
			return ErrClassNotFound
		}
		targetName := strings.TrimSpace(newName)
		if targetName == "" {
			targetName = src.Name + " (Bản sao)"
		}
		now := nowStr()
		dup := models.ClassList{
			ID:        storage.NewID("cls"),
			Name:      targetName,
			Students:  make([]models.Student, 0, len(src.Students)),
			CreatedAt: now,
			UpdatedAt: now,
		}
		for _, st := range src.Students {
			dup.Students = append(dup.Students, models.Student{
				ID:   storage.NewID("stu"),
				Name: st.Name,
			})
		}
		data.Classes = append(data.Classes, dup)
		cp := dup
		created = &cp
		return nil
	})
	return created, err
}

// AddStudents adds one or multiple students to a class list.
func (m *Manager) AddStudents(classID string, names []string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				added := 0
				for _, raw := range names {
					trimmed := strings.TrimSpace(raw)
					if trimmed != "" {
						data.Classes[i].Students = append(data.Classes[i].Students, models.Student{
							ID:   storage.NewID("stu"),
							Name: trimmed,
						})
						added++
					}
				}
				if added == 0 {
					return ErrEmptyName
				}
				data.Classes[i].UpdatedAt = nowStr()
				cp := data.Classes[i]
				updated = &cp
				return nil
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// UpdateStudent renames a student inside a class.
func (m *Manager) UpdateStudent(classID, studentID, newName string) (*models.ClassList, error) {
	cleanName := strings.TrimSpace(newName)
	if cleanName == "" {
		return nil, ErrEmptyName
	}

	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				for j := range data.Classes[i].Students {
					if data.Classes[i].Students[j].ID == studentID {
						data.Classes[i].Students[j].Name = cleanName
						data.Classes[i].UpdatedAt = nowStr()
						cp := data.Classes[i]
						updated = &cp
						return nil
					}
				}
				return ErrStudentMissing
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// DeleteStudent removes a student from a class.
func (m *Manager) DeleteStudent(classID, studentID string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				sts := data.Classes[i].Students
				for j := range sts {
					if sts[j].ID == studentID {
						data.Classes[i].Students = append(sts[:j], sts[j+1:]...)
						data.Classes[i].UpdatedAt = nowStr()
						cp := data.Classes[i]
						updated = &cp
						return nil
					}
				}
				return ErrStudentMissing
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// SortStudents sorts students alphabetically (asc or desc) by Vietnamese given name (last word) or full name.
func (m *Manager) SortStudents(classID, order string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				sts := data.Classes[i].Students
				sort.SliceStable(sts, func(a, b int) bool {
					ka := vietnameseSortKey(sts[a].Name)
					kb := vietnameseSortKey(sts[b].Name)
					if order == "desc" {
						return ka > kb
					}
					return ka < kb
				})
				data.Classes[i].UpdatedAt = nowStr()
				cp := data.Classes[i]
				updated = &cp
				return nil
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

func vietnameseSortKey(fullName string) string {
	parts := strings.Fields(strings.ToLower(strings.TrimSpace(fullName)))
	if len(parts) == 0 {
		return ""
	}
	if len(parts) == 1 {
		return parts[0]
	}
	// Vietnamese rosters sort by Given Name (last word) then Full Name
	return parts[len(parts)-1] + " " + strings.Join(parts, " ")
}

// ToggleStudentAbsent marks or unmarks a student as absent for today's class session.
func (m *Manager) ToggleStudentAbsent(classID, studentID string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				for j := range data.Classes[i].Students {
					if data.Classes[i].Students[j].ID == studentID {
						data.Classes[i].Students[j].Absent = !data.Classes[i].Students[j].Absent
						cp := data.Classes[i]
						updated = &cp
						return nil
					}
				}
				return ErrStudentMissing
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// ClearClassAbsences resets all students in a class back to present.
func (m *Manager) ClearClassAbsences(classID string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				for j := range data.Classes[i].Students {
					data.Classes[i].Students[j].Absent = false
				}
				cp := data.Classes[i]
				updated = &cp
				return nil
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// AddStudentStars increments or decrements a student's bonus participation stars.
func (m *Manager) AddStudentStars(classID, studentID string, delta int) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				for j := range data.Classes[i].Students {
					if data.Classes[i].Students[j].ID == studentID {
						next := data.Classes[i].Students[j].Stars + delta
						if next < 0 {
							next = 0
						}
						data.Classes[i].Students[j].Stars = next
						data.Classes[i].UpdatedAt = nowStr()
						cp := data.Classes[i]
						updated = &cp
						return nil
					}
				}
				return ErrStudentMissing
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}

// ResetClassStars clears all bonus stars in a class (e.g. at the start of a new semester).
func (m *Manager) ResetClassStars(classID string) (*models.ClassList, error) {
	var updated *models.ClassList
	err := m.store.Write(func(data *models.AppData) error {
		for i := range data.Classes {
			if data.Classes[i].ID == classID {
				for j := range data.Classes[i].Students {
					data.Classes[i].Students[j].Stars = 0
				}
				data.Classes[i].UpdatedAt = nowStr()
				cp := data.Classes[i]
				updated = &cp
				return nil
			}
		}
		return ErrClassNotFound
	})
	return updated, err
}
