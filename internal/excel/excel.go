package excel

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/xuri/excelize/v2"
	"goi-hoc-sinh/internal/models"
)

var (
	ErrUnsupportedFormat = errors.New("định dạng tệp không được hỗ trợ (chỉ hỗ trợ .xlsx và .csv)")
	ErrEmptyFile         = errors.New("tệp không có dữ liệu học sinh")
	ErrInvalidColumn     = errors.New("cột họ tên được chọn không hợp lệ")
)

// ParseFile reads a .xlsx or .csv file and returns a structured preview for column selection.
func ParseFile(filePath string) (*models.ExcelPreview, error) {
	ext := strings.ToLower(filepath.Ext(filePath))
	switch ext {
	case ".xlsx":
		return parseXLSX(filePath)
	case ".csv":
		return parseCSV(filePath)
	default:
		return nil, ErrUnsupportedFormat
	}
}

func parseXLSX(filePath string) (*models.ExcelPreview, error) {
	f, err := excelize.OpenFile(filePath)
	if err != nil {
		return nil, fmt.Errorf("không thể mở tệp Excel (.xlsx): %w", err)
	}
	defer func() { _ = f.Close() }()

	sheets := f.GetSheetList()
	if len(sheets) == 0 {
		return nil, ErrEmptyFile
	}
	sheetName := sheets[0]
	rawRows, err := f.GetRows(sheetName)
	if err != nil {
		return nil, fmt.Errorf("lỗi đọc dữ liệu trang tính '%s': %w", sheetName, err)
	}
	return buildPreview(filePath, sheetName, rawRows)
}

func parseCSV(filePath string) (*models.ExcelPreview, error) {
	f, err := os.Open(filePath)
	if err != nil {
		return nil, fmt.Errorf("không thể mở tệp CSV: %w", err)
	}
	defer func() { _ = f.Close() }()

	reader := csv.NewReader(f)
	reader.FieldsPerRecord = -1 // allow ragged rows
	var rawRows [][]string
	for {
		rec, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("lỗi định dạng CSV: %w", err)
		}
		// Strip UTF-8 BOM on first cell if present
		if len(rawRows) == 0 && len(rec) > 0 {
			rec[0] = strings.TrimPrefix(rec[0], "\ufeff")
		}
		rawRows = append(rawRows, rec)
	}
	return buildPreview(filePath, "CSV", rawRows)
}

func buildPreview(filePath, sheetName string, rawRows [][]string) (*models.ExcelPreview, error) {
	// Filter completely empty rows
	nonEmpty := make([][]string, 0, len(rawRows))
	maxCols := 0
	for _, r := range rawRows {
		hasValue := false
		for _, cell := range r {
			if strings.TrimSpace(cell) != "" {
				hasValue = true
				break
			}
		}
		if hasValue {
			if len(r) > maxCols {
				maxCols = len(r)
			}
			nonEmpty = append(nonEmpty, r)
		}
	}

	if len(nonEmpty) == 0 || maxCols == 0 {
		return nil, ErrEmptyFile
	}

	// Normalize row lengths
	normalized := make([][]string, len(nonEmpty))
	for i, r := range nonEmpty {
		row := make([]string, maxCols)
		for j := 0; j < len(r); j++ {
			row[j] = strings.TrimSpace(r[j])
		}
		normalized[i] = row
	}

	headers := make([]string, maxCols)
	for j := 0; j < maxCols; j++ {
		if normalized[0][j] != "" {
			headers[j] = normalized[0][j]
		} else {
			headers[j] = fmt.Sprintf("Cột %d", j+1)
		}
	}

	suggested := detectNameColumn(headers, normalized)

	return &models.ExcelPreview{
		FilePath:  filePath,
		FileName:  filepath.Base(filePath),
		SheetName: sheetName,
		Headers:   headers,
		Rows:      normalized,
		TotalRows: len(normalized),
		Suggested: suggested,
	}, nil
}

// detectNameColumn heuristically picks the student full-name column.
func detectNameColumn(headers []string, rows [][]string) int {
	keywords := []string{"họ và tên", "họ tên", "ho va ten", "ho ten", "học sinh", "hoc sinh", "full name", "student", "tên", "ten", "name"}
	for _, kw := range keywords {
		for idx, h := range headers {
			lower := strings.ToLower(strings.TrimSpace(h))
			if strings.Contains(lower, kw) {
				return idx
			}
		}
	}
	// Fallback: pick column with the longest average text length (skip pure numeric STT column)
	bestIdx := 0
	bestScore := -1.0
	sampleLimit := len(rows)
	if sampleLimit > 20 {
		sampleLimit = 20
	}
	for col := 0; col < len(headers); col++ {
		totalLen := 0
		count := 0
		for r := 1; r < sampleLimit; r++ {
			val := strings.TrimSpace(rows[r][col])
			if val != "" {
				totalLen += len([]rune(val))
				count++
			}
		}
		if count > 0 {
			avg := float64(totalLen) / float64(count)
			if avg > bestScore {
				bestScore = avg
				bestIdx = col
			}
		}
	}
	return bestIdx
}

// ExtractNames extracts valid non-empty student names from a column of the preview file.
func ExtractNames(filePath string, columnIndex int, skipHeader bool) ([]string, error) {
	preview, err := ParseFile(filePath)
	if err != nil {
		return nil, err
	}
	if columnIndex < 0 || columnIndex >= len(preview.Headers) {
		return nil, ErrInvalidColumn
	}

	startRow := 0
	if skipHeader && len(preview.Rows) > 1 {
		startRow = 1
	}

	names := make([]string, 0, len(preview.Rows))
	for i := startRow; i < len(preview.Rows); i++ {
		val := strings.TrimSpace(preview.Rows[i][columnIndex])
		if val != "" {
			names = append(names, val)
		}
	}
	if len(names) == 0 {
		return nil, errors.New("không tìm thấy tên học sinh hợp lệ nào trong cột đã chọn")
	}
	return names, nil
}

// ExportClass exports a class list to either .xlsx or .csv based on file extension.
func ExportClass(cls *models.ClassList, destPath string) error {
	ext := strings.ToLower(filepath.Ext(destPath))
	if ext == ".csv" {
		return exportCSV(cls, destPath)
	}
	if ext != ".xlsx" {
		destPath += ".xlsx"
	}
	return exportXLSX(cls, destPath)
}

func exportXLSX(cls *models.ClassList, destPath string) error {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	sheet := "DanhSach"
	defaultSheet := f.GetSheetName(0)
	_ = f.SetSheetName(defaultSheet, sheet)

	_ = f.SetCellValue(sheet, "A1", "STT")
	_ = f.SetCellValue(sheet, "B1", "Họ và tên")
	_ = f.SetCellValue(sheet, "C1", "Điểm cộng (Sao)")
	_ = f.SetColWidth(sheet, "A", "A", 8)
	_ = f.SetColWidth(sheet, "B", "B", 34)
	_ = f.SetColWidth(sheet, "C", "C", 18)

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"#1E3A5F"}, Pattern: 1},
	})
	_ = f.SetCellStyle(sheet, "A1", "C1", headerStyle)

	for i, st := range cls.Students {
		row := i + 2
		_ = f.SetCellValue(sheet, fmt.Sprintf("A%d", row), i+1)
		_ = f.SetCellValue(sheet, fmt.Sprintf("B%d", row), st.Name)
		_ = f.SetCellValue(sheet, fmt.Sprintf("C%d", row), st.Stars)
	}

	return f.SaveAs(destPath)
}

func exportCSV(cls *models.ClassList, destPath string) error {
	f, err := os.Create(destPath)
	if err != nil {
		return fmt.Errorf("không thể tạo tệp CSV: %w", err)
	}
	defer func() { _ = f.Close() }()

	// Write UTF-8 BOM so Microsoft Excel opens Vietnamese characters properly
	_, _ = f.Write([]byte{0xEF, 0xBB, 0xBF})

	w := csv.NewWriter(f)
	if err := w.Write([]string{"STT", "Họ và tên", "Điểm cộng (Sao)"}); err != nil {
		return err
	}
	for i, st := range cls.Students {
		if err := w.Write([]string{fmt.Sprintf("%d", i+1), st.Name, fmt.Sprintf("%d", st.Stars)}); err != nil {
			return err
		}
	}
	w.Flush()
	return w.Error()
}

// ExportSampleExcel creates a ready-to-use Excel template for teachers.
func ExportSampleExcel(destPath string) error {
	sample := &models.ClassList{
		Name: "Mau_Danh_Sach_Lop",
		Students: []models.Student{
			{Name: "Nguyễn Minh Anh"},
			{Name: "Trần Bảo Khang"},
			{Name: "Lê Hoàng Gia Huy"},
			{Name: "Phạm Ngọc Bảo Trâm"},
			{Name: "Võ Đức Thịnh"},
			{Name: "Đặng Phương Linh"},
			{Name: "Bùi Quang Minh"},
			{Name: "Hoàng Thảo Nguyên"},
			{Name: "Đỗ Gia Bảo"},
			{Name: "Ngô Khánh Vy"},
		},
	}
	return exportXLSX(sample, destPath)
}
