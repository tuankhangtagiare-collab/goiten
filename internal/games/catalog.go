package games

import "goi-hoc-sinh/internal/models"

// Catalog returns all 10 built-in classroom games.
func Catalog() []models.GameInfo {
	return []models.GameInfo{
		{
			ID:          "ufo",
			Name:        "UFO – Đĩa bay bắt học sinh",
			ShortName:   "UFO Đĩa Bay",
			Description: "Đĩa bay ngoài hành tinh quét qua lớp học và phát tia sáng hút học sinh được chọn.",
			Accent:      "#2563EB",
			Category:    "Không gian",
		},
		{
			ID:          "duck-race",
			Name:        "Đua vịt – Duck Race",
			ShortName:   "Đua Vịt",
			Description: "Cuộc đua gay cấn trên đường nước giữa các chú vịt mang tên hoặc số học sinh.",
			Accent:      "#0EA5E9",
			Category:    "Đường đua",
		},
		{
			ID:          "wheel",
			Name:        "Vòng quay may mắn",
			ShortName:   "Vòng Quay",
			Description: "Vòng quay sắc màu giảm tốc mượt mà và dừng chuẩn xác vào người được chọn.",
			Accent:      "#059669",
			Category:    "Cổ điển",
		},
		{
			ID:          "mystery-box",
			Name:        "Hộp quà bí ẩn",
			ShortName:   "Hộp Quà",
			Description: "Các hộp quà xáo trộn vị trí trước khi hộp may mắn bật nắp mở ra kết quả.",
			Accent:      "#0D9488",
			Category:    "Bí ẩn",
		},
		{
			ID:          "rocket",
			Name:        "Tên lửa vũ trụ",
			ShortName:   "Tên Lửa",
			Description: "Các tên lửa bứt phá từ bệ phóng với hiệu ứng lửa khói về đích ngoài không gian.",
			Accent:      "#1D4ED8",
			Category:    "Không gian",
		},
		{
			ID:          "fishing",
			Name:        "Câu cá may mắn",
			ShortName:   "Câu Cá",
			Description: "Thả cần câu xuống mặt hồ êm ả, chờ phao rung và kéo lên học sinh may mắn.",
			Accent:      "#0284C7",
			Category:    "Thư giãn",
		},
		{
			ID:          "treasure",
			Name:        "Rương kho báu",
			ShortName:   "Kho Báu",
			Description: "Ánh sáng quét qua các rương cổ, mở khóa rương báu chứa tên học sinh được chọn.",
			Accent:      "#D97706",
			Category:    "Phiêu lưu",
		},
		{
			ID:          "cards",
			Name:        "Thẻ bài bí ẩn",
			ShortName:   "Thẻ Bài",
			Description: "Bộ thẻ xáo trộn mượt mà rồi lật mở 3D để lộ tên hoặc số học sinh.",
			Accent:      "#4F46E5",
			Category:    "Bí ẩn",
		},
		{
			ID:          "balloons",
			Name:        "Bong bóng may mắn",
			ShortName:   "Bong Bóng",
			Description: "Những quả bóng bay nhẹ nhàng trôi lên cao, quả bóng được chọn sẽ nổ tung hiện kết quả.",
			Accent:      "#EC4899",
			Category:    "Vui nhộn",
		},
		{
			ID:          "doors",
			Name:        "Cánh cửa bí ẩn",
			ShortName:   "Cánh Cửa",
			Description: "Hàng cửa đóng kín mở dần trong ánh sáng ấm áp để hé lộ người được gọi.",
			Accent:      "#1E3A5F",
			Category:    "Bí ẩn",
		},
	}
}

// GetGameName returns the human-readable name for a game ID.
func GetGameName(gameID string) string {
	for _, g := range Catalog() {
		if g.ID == gameID {
			return g.Name
		}
	}
	return "UFO – Đĩa bay bắt học sinh"
}
