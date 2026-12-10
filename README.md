# Gọi Học Sinh – Classroom Random Picker (v1.1.0)

Ứng dụng desktop Windows 10 & Windows 11 hiệu năng cao viết bằng **Go + Wails v2 + HTML5 Canvas 2D 60FPS**, hỗ trợ giáo viên gọi học sinh lên bảng, kiểm tra bài cũ và tổ chức 10 trò chơi hoạt hình chọn ngẫu nhiên công bằng trong lớp học (hỗ trợ mượt mà từ 10 đến hơn 200 học sinh).

---

## Tính năng nổi bật (Bản phát hành thương mại / xuất bản)

- **Bộ cài đặt chuẩn Windows (`GoiHocSinh-Setup.exe`)**:
  - Giao diện cài đặt tiếng Việt rõ ràng, tương thích **Windows 10 và Windows 11** (không cần quyền Admin phức tạp).
  - Tự tạo biểu tượng ngoài **Desktop** và **Start Menu**.
  - Hiển thị đầy đủ trong **Windows Settings → Apps → Installed Apps (Control Panel / Programs and Features)** kèm trình **Gỡ cài đặt (`Uninstall.exe`)** có hỏi giữ lại dữ liệu lớp học an toàn.
- **Chạy ngầm ở Khay hệ thống (System Tray) & Khởi động cùng Windows**:
  - Tự động chạy ngầm ở góc phải thanh Taskbar khi mở máy tính.
  - Nhấp chuột trái vào biểu tượng ở khay hệ thống là mở ngay ứng dụng trong tích tắc; nhấp chuột phải để *Mở*, *Kiểm tra cập nhật*, hoặc *Thoát hoàn toàn*.
  - Đóng nút `[X]` sẽ thu gọn xuống khay hệ thống, bảo toàn 100% phiên gọi.
- **Hệ thống thông báo Cập nhật tự động (OTA Update Banner)**:
  - Khi phát hiện phiên bản mới trên máy chủ/GitHub, thanh thông báo hiện ngay trên đầu ứng dụng với hai nút **Cập nhật ngay** hoặc **Bỏ qua** (nếu không có mạng, ứng dụng vẫn chạy offline 100% bình thường).
- **Bảo vệ dữ liệu chống mất mát tuyệt đối**:
  - Chặn mở trùng nhiều tiến trình (Single-Instance Mutex).
  - Lưu nguyên tử kèm `fsync` xuống ổ cứng, tự động tạo bản sao `.bak` + snapshot dự phòng 7 ngày trong `%APPDATA%\GoiHocSinh\backups\`, tự khôi phục nếu mất điện đột ngột.

---

## Build file `.exe` & Bộ cài đặt `GoiHocSinh-Setup.exe`

Chạy một lệnh duy nhất:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

Sau khi build xong, thư mục `build\bin\` sẽ có 2 tệp để phân phối:
1. `build\bin\GoiHocSinh-Setup.exe` — **Trình cài đặt đầy đủ cho giáo viên** (khuyên dùng để xuất bản).
2. `build\bin\GoiHocSinh.exe` — **Bản chạy ngay (Portable)**.

---

## Hướng dẫn phát hành bản cập nhật mới (Auto-Update)

Khi bạn muốn tung bản cập nhật mới (ví dụ `v1.2.0`):
1. Sửa hằng số `AppVersion = "1.2.0"` trong `internal/models/models.go` và đặt `DefaultUpdateManifestURL` trỏ tới link file `version.json` (ví dụ trên GitHub Raw hoặc hosting của bạn).
2. Build lại `GoiHocSinh-Setup.exe` bằng `.\scripts\build.ps1`.
3. Đăng `GoiHocSinh-Setup.exe` mới lên GitHub Releases / hosting và cập nhật tệp `version.json` (xem mẫu tại `release/version.json`):
   ```json
   {
     "version": "1.2.0",
     "notes": "Nội dung cập nhật mới",
     "downloadUrl": "https://github.com/tuankhangtagiare-collab/goiten/releases/latest/download/GoiHocSinh-Setup.exe"
   }
   ```
4. Tất cả máy giáo viên đang dùng bản cũ khi có mạng sẽ tự động hiện thanh thông báo **"Đã có phiên bản mới v1.2.0! [Cập nhật ngay] [Bỏ qua]"**.
