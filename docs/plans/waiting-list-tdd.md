# Kế hoạch triển khai theo TDD: Danh sách chờ (`waiting-list`)

## Nguyên tắc làm việc
Mỗi lô thực hiện theo chu trình:
1. Viết test đỏ (Red) -> `git commit` test.
2. Viết code tối thiểu cho test xanh (Green).
3. Kiểm tra 4 việc (chạy toàn bộ test, kiểm tra không phá vỡ tính năng cũ, kiểm tra rule không chồng giờ/không xóa lịch sử, rà soát code) -> `git commit`.

## Các lô triển khai & Điểm dừng

### Lô 1: Bảng `waitlist` và API xếp hàng chờ + xem danh sách chờ (`POST /api/waitlist`, `GET /api/waitlist`)
- **Test:**
  - Xếp hàng chờ thành công (201) khi phòng đã kín, lưu `status = 'waiting'`.
  - Danh sách chờ giữ đúng thứ tự FIFO.
  - Từ chối (400) nếu thiếu thông tin hoặc giờ không hợp lệ.
- **Điểm dừng 1 (sau Lô 1):** Xác nhận schema SQLite và API `waitlist` hoạt động độc lập trước khi gắn vào luồng hủy lịch.

### Lô 2: Tự động chuyển từ chờ sang đặt khi hủy lịch (`PATCH /api/bookings/:id/cancel`) + Rời hàng chờ (`PATCH /api/waitlist/:id/cancel`)
- **Test:**
  - Hủy lịch `booked` -> người chờ đầu tiên (FIFO) tự động thành `booked`, waitlist thành `promoted`.
  - Trùng một phần với 2 lịch: hủy 1 lịch chưa đủ trống cho người chờ #1 -> bỏ qua #1, xét #2 nếu #2 vừa khít.
  - Người chờ đã hủy (`cancelled`) không được tự động đặt.
  - Không bao giờ có 2 lịch `booked` chồng giờ cùng phòng.
- **Điểm dừng 2 (sau Lô 2):** Xác nhận toàn bộ logic backend & bất biến nghiệp vụ xanh 100% trước khi làm UI.

### Lô 3: Giao diện người dùng (UI) & Kiểm thử trình duyệt
- **Tính năng UI:**
  - Khi đặt phòng bị trùng (409), hiện nút **"Xếp hàng chờ"** ngay trên thông báo lỗi để gửi vào danh sách chờ.
  - Hiển thị khu vực **"Danh sách chờ"** (hoặc trong tab Lịch của tôi / Phòng) với thứ tự FIFO, trạng thái (`waiting` / `promoted` / `cancelled`), và nút **"Rời hàng chờ"**.
- **Điểm dừng 3 (sau Lô 3):** Mở trình duyệt thực tế, thao tác đặt kín -> xếp hàng -> hủy lịch -> kiểm tra tự động đặt và chụp ảnh màn hình vào `evidence/`.
