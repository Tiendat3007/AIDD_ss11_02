# S11 Bài 15 - Danh sách chờ khi phòng đã kín

## 1. Tài liệu đặc tả & Kế hoạch TDD
- Đặc tả tính năng (bao gồm các quyết định cho điểm mơ hồ, tiêu chí nghiệm thu, và phần "Không làm"): [docs/specs/waiting-list.md](docs/specs/waiting-list.md)
- Kế hoạch TDD theo lô và các điểm dừng: [docs/plans/waiting-list-tdd.md](docs/plans/waiting-list-tdd.md)

## 2. Kết quả thực hiện theo TDD
- **Lô 1 (Red -> Green):** Bảng `waitlist` trong SQLite và API `GET/POST /api/waitlist` giữ thứ tự FIFO.
- **Lô 2 (Red -> Green):** Tự động chuyển người chờ phù hợp sang `booked` khi hủy lịch (`PATCH /api/bookings/:id/cancel`), bỏ qua người chờ nếu vẫn còn trùng một phần với lịch khác, và hỗ trợ rời hàng chờ (`PATCH /api/waitlist/:id/cancel`).
- **Lô 3 (UI + Build):** Thêm nút **"Xếp hàng chờ"** khi đặt phòng bị `409`, và tab **"Danh sách chờ"** hiển thị thứ tự FIFO, trạng thái, nút **"Rời hàng chờ"**.
- Toàn bộ 13/13 test pass (`evidence/test-results.txt`) và `vite build` thành công.

## 3. Kiểm tra làm hỏng quy tắc "không chồng giờ"
- Ở bước chuyển từ chờ sang đặt trong `server/index.js`, hệ thống kiểm tra `conflict` (`SELECT id FROM bookings WHERE room_id = ? AND date = ? AND status = 'booked' AND start_time < ? AND end_time > ? LIMIT 1`) trước khi `INSERT INTO bookings`.
- Nếu làm hỏng quy tắc này (bỏ qua điều kiện `if (!conflict)`), test **"Lô 2: trùng một phần với lịch khác thì bỏ qua người chờ #1, xét người chờ #2"** sẽ **ĐỎ** ngay lập tức vì người chờ #1 (`09:30–10:30`) bị đặt chồng lên `Ca sáng 2` (`10:00–11:00`).
