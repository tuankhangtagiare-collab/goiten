package selection

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"strconv"
	"sync"
	"time"

	"goi-hoc-sinh/internal/games"
	"goi-hoc-sinh/internal/models"
	"goi-hoc-sinh/internal/storage"
)

var (
	ErrEmptyPool     = errors.New("danh sách trống, không có học sinh hoặc số nào để chọn")
	ErrExhausted     = errors.New("đã gọi hết toàn bộ danh sách trong phiên hiện tại")
	ErrClassNotFound = errors.New("không tìm thấy danh sách lớp đã chọn")
	ErrInvalidRange  = errors.New("khoảng số không hợp lệ")
)

// Engine is the single source of truth for unbiased random selection across all 10 games.
type Engine struct {
	mu    sync.Mutex
	store *storage.Store
}

// NewEngine creates a new Selection Engine backed by Store.
func NewEngine(store *storage.Store) *Engine {
	return &Engine{store: store}
}

// SessionKey builds a deterministic key separating each class and each number range.
func SessionKey(targetType, classID string, rangeMin, rangeMax int) string {
	if targetType == "number" {
		return fmt.Sprintf("number:%d-%d", rangeMin, rangeMax)
	}
	return "class:" + classID
}

// cryptoRandIndex returns an unbiased random integer in [0, n) using crypto/rand.
func cryptoRandIndex(n int) (int, error) {
	if n <= 0 {
		return 0, ErrEmptyPool
	}
	if n == 1 {
		return 0, nil
	}
	bigIdx, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		return 0, fmt.Errorf("lỗi sinh số ngẫu nhiên an toàn: %w", err)
	}
	return int(bigIdx.Int64()), nil
}

// Pick selects one candidate fairly using crypto/rand and records the pick atomically.
func (e *Engine) Pick(req models.PickRequest) (*models.PickResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if req.Mode != "allow_repeat" {
		req.Mode = "no_repeat"
	}
	if req.GameID == "" {
		req.GameID = "ufo"
	}

	var result *models.PickResult

	err := e.store.Write(func(data *models.AppData) error {
		candidates, classID, className, sessKey, err := resolvePool(data, req)
		if err != nil {
			return err
		}
		if len(candidates) == 0 {
			return ErrEmptyPool
		}

		// Build valid ID lookup so edits to a class mid-session are handled cleanly
		validIDs := make(map[string]bool, len(candidates))
		for _, c := range candidates {
			validIDs[c.ID] = true
		}

		// Filter previously used IDs to those still present in current pool
		rawUsed := data.Session.UsedByKey[sessKey]
		usedSet := make(map[string]bool, len(rawUsed))
		cleanUsed := make([]string, 0, len(rawUsed))
		for _, id := range rawUsed {
			if validIDs[id] && !usedSet[id] {
				usedSet[id] = true
				cleanUsed = append(cleanUsed, id)
			}
		}
		data.Session.UsedByKey[sessKey] = cleanUsed

		var available []models.PickCandidate
		if req.Mode == "no_repeat" {
			available = make([]models.PickCandidate, 0, len(candidates)-len(cleanUsed))
			for _, c := range candidates {
				if !usedSet[c.ID] {
					available = append(available, c)
				}
			}
			if len(available) == 0 {
				result = &models.PickResult{
					Candidates: candidates,
					TotalCount: len(candidates),
					UsedCount:  len(cleanUsed),
					Remaining:  0,
					Exhausted:  true,
					SessionKey: sessKey,
				}
				return ErrExhausted
			}
		} else {
			available = candidates
		}

		idx, err := cryptoRandIndex(len(available))
		if err != nil {
			return err
		}
		winner := available[idx]

		if req.Mode == "no_repeat" {
			cleanUsed = append(cleanUsed, winner.ID)
			data.Session.UsedByKey[sessKey] = cleanUsed
		}

		entry := models.HistoryEntry{
			ID:          storage.NewID("his"),
			ClassID:     classID,
			ClassName:   className,
			TargetType:  req.TargetType,
			TargetID:    winner.ID,
			TargetLabel: winner.Label,
			GameID:      req.GameID,
			GameName:    games.GetGameName(req.GameID),
			Mode:        req.Mode,
			Timestamp:   time.Now().Format("2006-01-02 15:04:05"),
		}
		// Prepend newest entry first
		data.History = append([]models.HistoryEntry{entry}, data.History...)
		// Cap history at 5000 entries to keep JSON light
		if len(data.History) > 5000 {
			data.History = data.History[:5000]
		}

		remaining := len(candidates) - len(cleanUsed)
		if req.Mode == "allow_repeat" {
			remaining = len(candidates)
		}

		var quizQ string
		if len(data.Settings.QuizQuestions) > 0 {
			if qIdx, qErr := cryptoRandIndex(len(data.Settings.QuizQuestions)); qErr == nil {
				quizQ = data.Settings.QuizQuestions[qIdx]
			}
		}

		result = &models.PickResult{
			Winner:       winner,
			Candidates:   candidates,
			TotalCount:   len(candidates),
			UsedCount:    len(cleanUsed),
			Remaining:    remaining,
			Exhausted:    req.Mode == "no_repeat" && remaining == 0,
			HistoryEntry: &entry,
			SessionKey:   sessKey,
			QuizQuestion: quizQ,
		}
		return nil
	})

	if err != nil {
		return result, err
	}
	return result, nil
}

// SkipLastPick reverts a skipped result (removes target from session used set and removes its history entry).
func (e *Engine) SkipLastPick(sessionKey, targetID, historyID string) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	return e.store.Write(func(data *models.AppData) error {
		if sessionKey != "" && targetID != "" {
			used := data.Session.UsedByKey[sessionKey]
			filtered := make([]string, 0, len(used))
			removed := false
			for i := len(used) - 1; i >= 0; i-- {
				if !removed && used[i] == targetID {
					removed = true
					continue
				}
				filtered = append([]string{used[i]}, filtered...)
			}
			data.Session.UsedByKey[sessionKey] = filtered
		}
		if historyID != "" {
			newHist := make([]models.HistoryEntry, 0, len(data.History))
			for _, h := range data.History {
				if h.ID != historyID {
					newHist = append(newHist, h)
				}
			}
			data.History = newHist
		}
		return nil
	})
}

// GetSessionStatus returns used and remaining counts for a class or number range.
func (e *Engine) GetSessionStatus(targetType, classID string, rangeMin, rangeMax int) (models.SessionStatus, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	var status models.SessionStatus
	var retErr error

	e.store.Read(func(data *models.AppData) {
		req := models.PickRequest{
			TargetType: targetType,
			ClassID:    classID,
			RangeMin:   rangeMin,
			RangeMax:   rangeMax,
		}
		candidates, _, _, sessKey, err := resolvePool(data, req)
		if err != nil {
			retErr = err
			return
		}
		validIDs := make(map[string]bool, len(candidates))
		for _, c := range candidates {
			validIDs[c.ID] = true
		}

		rawUsed := data.Session.UsedByKey[sessKey]
		cleanUsed := make([]string, 0, len(rawUsed))
		seen := make(map[string]bool, len(rawUsed))
		for _, id := range rawUsed {
			if validIDs[id] && !seen[id] {
				seen[id] = true
				cleanUsed = append(cleanUsed, id)
			}
		}

		remaining := len(candidates) - len(cleanUsed)
		status = models.SessionStatus{
			SessionKey: sessKey,
			Total:      len(candidates),
			UsedIDs:    cleanUsed,
			UsedCount:  len(cleanUsed),
			Remaining:  remaining,
			Exhausted:  len(candidates) > 0 && remaining == 0,
		}
	})

	return status, retErr
}

// ResetSession clears used picks for a specific session key.
func (e *Engine) ResetSession(sessionKey string) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	return e.store.Write(func(data *models.AppData) error {
		if sessionKey == "" {
			data.Session.UsedByKey = map[string][]string{}
		} else {
			delete(data.Session.UsedByKey, sessionKey)
		}
		return nil
	})
}

// MakeRandomGroups divides a class or number range into k balanced random groups using unbiased crypto/rand Fisher-Yates shuffle.
func (e *Engine) MakeRandomGroups(req models.PickRequest, groupCount int) ([][]models.PickCandidate, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if groupCount < 2 {
		groupCount = 2
	}
	if groupCount > 20 {
		groupCount = 20
	}

	var pool []models.PickCandidate
	var resolveErr error
	e.store.Read(func(data *models.AppData) {
		var err error
		pool, _, _, _, err = resolvePool(data, req)
		if err != nil {
			resolveErr = err
		}
	})
	if resolveErr != nil {
		return nil, resolveErr
	}
	if len(pool) == 0 {
		return nil, ErrEmptyPool
	}
	if groupCount > len(pool) {
		groupCount = len(pool)
	}

	shuffled := make([]models.PickCandidate, len(pool))
	copy(shuffled, pool)
	for i := len(shuffled) - 1; i > 0; i-- {
		j, err := cryptoRandIndex(i + 1)
		if err != nil {
			return nil, err
		}
		shuffled[i], shuffled[j] = shuffled[j], shuffled[i]
	}

	groups := make([][]models.PickCandidate, groupCount)
	for i, c := range shuffled {
		gIdx := i % groupCount
		groups[gIdx] = append(groups[gIdx], c)
	}
	return groups, nil
}

func resolvePool(data *models.AppData, req models.PickRequest) ([]models.PickCandidate, string, string, string, error) {
	if req.TargetType == "number" {
		minVal := req.RangeMin
		maxVal := req.RangeMax
		if minVal <= 0 {
			minVal = 1
		}
		if maxVal < minVal || maxVal-minVal > 2000 {
			return nil, "", "", "", ErrInvalidRange
		}
		count := maxVal - minVal + 1
		candidates := make([]models.PickCandidate, 0, count)
		for i := minVal; i <= maxVal; i++ {
			s := strconv.Itoa(i)
			candidates = append(candidates, models.PickCandidate{
				ID:    s,
				Label: s,
			})
		}
		sessKey := SessionKey("number", "", minVal, maxVal)
		className := fmt.Sprintf("Gọi theo số (%d – %d)", minVal, maxVal)
		return candidates, sessKey, className, sessKey, nil
	}

	// Default: "name" (automatically excludes students marked Absent today)
	for _, cls := range data.Classes {
		if cls.ID == req.ClassID {
			candidates := make([]models.PickCandidate, 0, len(cls.Students))
			for _, st := range cls.Students {
				if st.Absent {
					continue
				}
				candidates = append(candidates, models.PickCandidate{
					ID:    st.ID,
					Label: st.Name,
				})
			}
			if len(cls.Students) > 0 && len(candidates) == 0 {
				return nil, "", "", "", errors.New("tất cả học sinh trong lớp đang được đánh dấu vắng mặt")
			}
			sessKey := SessionKey("name", cls.ID, 0, 0)
			return candidates, cls.ID, cls.Name, sessKey, nil
		}
	}
	return nil, "", "", "", ErrClassNotFound
}

// PickMultiple selects N distinct candidates simultaneously using crypto/rand (e.g. calling 3 students to the board).
func (e *Engine) PickMultiple(req models.PickRequest, count int) (*models.MultiPickResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if count < 1 {
		count = 1
	}
	if count > 20 {
		count = 20
	}
	if req.Mode != "allow_repeat" {
		req.Mode = "no_repeat"
	}

	var out *models.MultiPickResult
	err := e.store.Write(func(data *models.AppData) error {
		candidates, classID, className, sessKey, err := resolvePool(data, req)
		if err != nil {
			return err
		}
		if len(candidates) == 0 {
			return ErrEmptyPool
		}

		validIDs := make(map[string]bool, len(candidates))
		for _, c := range candidates {
			validIDs[c.ID] = true
		}

		rawUsed := data.Session.UsedByKey[sessKey]
		usedSet := make(map[string]bool, len(rawUsed))
		cleanUsed := make([]string, 0, len(rawUsed))
		for _, id := range rawUsed {
			if validIDs[id] && !usedSet[id] {
				usedSet[id] = true
				cleanUsed = append(cleanUsed, id)
			}
		}

		var pool []models.PickCandidate
		if req.Mode == "no_repeat" {
			for _, c := range candidates {
				if !usedSet[c.ID] {
					pool = append(pool, c)
				}
			}
			if len(pool) == 0 {
				return ErrExhausted
			}
		} else {
			pool = append([]models.PickCandidate{}, candidates...)
		}

		if count > len(pool) {
			count = len(pool)
		}

		// Partial Fisher-Yates shuffle with crypto/rand for unbiased distinct multi-pick
		winners := make([]models.PickCandidate, 0, count)
		for i := 0; i < count; i++ {
			idx, rErr := cryptoRandIndex(len(pool))
			if rErr != nil {
				return rErr
			}
			w := pool[idx]
			winners = append(winners, w)
			pool = append(pool[:idx], pool[idx+1:]...)

			if req.Mode == "no_repeat" && !usedSet[w.ID] {
				usedSet[w.ID] = true
				cleanUsed = append(cleanUsed, w.ID)
			}

			entry := models.HistoryEntry{
				ID:          storage.NewID("his"),
				ClassID:     classID,
				ClassName:   className,
				TargetType:  req.TargetType,
				TargetID:    w.ID,
				TargetLabel: w.Label,
				GameID:      req.GameID,
				GameName:    "Gọi nhóm lên bảng",
				Mode:        req.Mode,
				Timestamp:   time.Now().Format("2006-01-02 15:04:05"),
			}
			data.History = append([]models.HistoryEntry{entry}, data.History...)
		}

		if len(data.History) > 5000 {
			data.History = data.History[:5000]
		}
		data.Session.UsedByKey[sessKey] = cleanUsed

		var questions []string
		if len(data.Settings.QuizQuestions) > 0 {
			qPool := append([]string{}, data.Settings.QuizQuestions...)
			for i := 0; i < len(winners); i++ {
				if len(qPool) == 0 {
					// Refill pool only when number of winners exceeds question bank size
					qPool = append([]string{}, data.Settings.QuizQuestions...)
				}
				qIdx, qErr := cryptoRandIndex(len(qPool))
				if qErr == nil {
					questions = append(questions, qPool[qIdx])
					qPool = append(qPool[:qIdx], qPool[qIdx+1:]...)
				}
			}
		}

		remaining := len(candidates) - len(cleanUsed)
		if req.Mode == "allow_repeat" {
			remaining = len(candidates)
		}

		out = &models.MultiPickResult{
			Winners:    winners,
			Questions:  questions,
			TotalCount: len(candidates),
			UsedCount:  len(cleanUsed),
			Remaining:  remaining,
			Exhausted:  req.Mode == "no_repeat" && remaining == 0,
			SessionKey: sessKey,
		}
		return nil
	})
	return out, err
}
