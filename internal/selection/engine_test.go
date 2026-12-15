package selection

import (
	"os"
	"path/filepath"
	"testing"

	"goi-hoc-sinh/internal/excel"
	"goi-hoc-sinh/internal/models"
	"goi-hoc-sinh/internal/storage"
	"goi-hoc-sinh/internal/students"
)

func setupTestEnv(t *testing.T) (*storage.Store, *students.Manager, *Engine) {
	t.Helper()
	tmpDir := t.TempDir()
	t.Setenv("APPDATA", tmpDir)
	t.Setenv("HOME", tmpDir)

	store, err := storage.NewStore()
	if err != nil {
		t.Fatalf("failed to create store: %v", err)
	}
	return store, students.NewManager(store), NewEngine(store)
}

func TestSelectionNoRepeatAndReset(t *testing.T) {
	_, mgr, eng := setupTestEnv(t)

	cls, err := mgr.CreateClass("Lớp 8C", []string{"An", "Bình", "Chi"})
	if err != nil {
		t.Fatalf("CreateClass error: %v", err)
	}

	seen := map[string]bool{}
	for i := 0; i < 3; i++ {
		res, err := eng.Pick(models.PickRequest{
			TargetType: "name",
			ClassID:    cls.ID,
			Mode:       "no_repeat",
			GameID:     "ufo",
		})
		if err != nil {
			t.Fatalf("Pick %d failed: %v", i, err)
		}
		if seen[res.Winner.ID] {
			t.Fatalf("duplicate winner in no_repeat mode: %s", res.Winner.Label)
		}
		seen[res.Winner.ID] = true
	}

	// 4th pick must report exhausted
	res, err := eng.Pick(models.PickRequest{
		TargetType: "name",
		ClassID:    cls.ID,
		Mode:       "no_repeat",
		GameID:     "duck-race",
	})
	if err == nil || res == nil || !res.Exhausted {
		t.Fatalf("expected ErrExhausted on 4th pick, got err=%v", err)
	}

	// Reset session and verify we can pick again
	if err := eng.ResetSession("class:" + cls.ID); err != nil {
		t.Fatalf("ResetSession error: %v", err)
	}
	res2, err := eng.Pick(models.PickRequest{
		TargetType: "name",
		ClassID:    cls.ID,
		Mode:       "no_repeat",
		GameID:     "wheel",
	})
	if err != nil || res2.Remaining != 2 {
		t.Fatalf("expected successful pick after reset, err=%v rem=%v", err, res2)
	}
}

func TestSelectionNumberRangeAndSkip(t *testing.T) {
	_, _, eng := setupTestEnv(t)

	res, err := eng.Pick(models.PickRequest{
		TargetType: "number",
		RangeMin:   1,
		RangeMax:   5,
		Mode:       "no_repeat",
		GameID:     "rocket",
	})
	if err != nil {
		t.Fatalf("number pick failed: %v", err)
	}
	if res.Remaining != 4 {
		t.Fatalf("expected 4 remaining, got %d", res.Remaining)
	}

	// Skip last pick -> remaining should return to 5
	if err := eng.SkipLastPick(res.SessionKey, res.Winner.ID, res.HistoryEntry.ID); err != nil {
		t.Fatalf("SkipLastPick failed: %v", err)
	}
	status, err := eng.GetSessionStatus("number", "", 1, 5)
	if err != nil || status.Remaining != 5 {
		t.Fatalf("expected 5 remaining after skip, got %+v err=%v", status, err)
	}
}

func TestExcelSampleExportAndImport(t *testing.T) {
	tmp := t.TempDir()
	samplePath := filepath.Join(tmp, "sample.xlsx")
	if err := excel.ExportSampleExcel(samplePath); err != nil {
		t.Fatalf("ExportSampleExcel failed: %v", err)
	}
	if _, err := os.Stat(samplePath); err != nil {
		t.Fatalf("sample file missing: %v", err)
	}
	preview, err := excel.ParseFile(samplePath)
	if err != nil {
		t.Fatalf("ParseFile failed: %v", err)
	}
	if preview.Suggested != 1 {
		t.Fatalf("expected suggested name column=1, got %d", preview.Suggested)
	}
	names, err := excel.ExtractNames(samplePath, preview.Suggested, true)
	if err != nil {
		t.Fatalf("ExtractNames failed: %v", err)
	}
	if len(names) != 10 {
		t.Fatalf("expected 10 sample students, got %d", len(names))
	}
}

func TestLargeClass200StudentsNoRepeat(t *testing.T) {
	_, mgr, eng := setupTestEnv(t)
	names := make([]string, 200)
	for i := 0; i < 200; i++ {
		names[i] = "Học Sinh " + string(rune('A'+(i%26))) + "_" + filepath.Base(os.TempDir())
	}
	cls, err := mgr.CreateClass("Khối 9 (200 HS)", names)
	if err != nil {
		t.Fatalf("CreateClass 200 failed: %v", err)
	}
	seen := make(map[string]bool, 200)
	for i := 0; i < 200; i++ {
		res, err := eng.Pick(models.PickRequest{
			TargetType: "name",
			ClassID:    cls.ID,
			Mode:       "no_repeat",
			GameID:     "ufo",
		})
		if err != nil {
			t.Fatalf("pick %d/200 failed: %v", i, err)
		}
		if seen[res.Winner.ID] {
			t.Fatalf("duplicate student picked in 200-student class at %d", i)
		}
		seen[res.Winner.ID] = true
	}
	if len(seen) != 200 {
		t.Fatalf("expected 200 unique picks, got %d", len(seen))
	}

	// Verify balanced random group division on 200 students
	groups, err := eng.MakeRandomGroups(models.PickRequest{
		TargetType: "name",
		ClassID:    cls.ID,
	}, 6)
	if err != nil || len(groups) != 6 {
		t.Fatalf("MakeRandomGroups failed: len=%d err=%v", len(groups), err)
	}
	totalGrouped := 0
	for _, g := range groups {
		totalGrouped += len(g)
	}
	if totalGrouped != 200 {
		t.Fatalf("expected 200 grouped students, got %d", totalGrouped)
	}
}

func TestPickMultipleDistinctStudentsAndDistinctQuestions(t *testing.T) {
	store, mgr, eng := setupTestEnv(t)
	cls, err := mgr.CreateClass("Lớp 9A", []string{"An", "Bình", "Chi", "Dũng", "Em"})
	if err != nil {
		t.Fatalf("CreateClass failed: %v", err)
	}
	_ = store.Write(func(data *models.AppData) error {
		data.Settings.QuizQuestions = []string{"Câu 1", "Câu 2", "Câu 3", "Câu 4"}
		return nil
	})

	res, err := eng.PickMultiple(models.PickRequest{
		TargetType: "name",
		ClassID:    cls.ID,
		Mode:       "no_repeat",
		GameID:     "ufo",
	}, 4)
	if err != nil {
		t.Fatalf("PickMultiple failed: %v", err)
	}
	if len(res.Winners) != 4 || len(res.Questions) != 4 {
		t.Fatalf("expected 4 winners & 4 questions, got %d / %d", len(res.Winners), len(res.Questions))
	}
	qSeen := map[string]bool{}
	for _, q := range res.Questions {
		if qSeen[q] {
			t.Fatalf("expected distinct quiz questions when bank >= count, got duplicate %s", q)
		}
		qSeen[q] = true
	}
}
