# Nhật ký dùng AI — S11 Bài 15

## Thông tin chung
- Ngày thực hiện: 2026-12-30
- Bài tập: S11 Bài 15 - Danh sách chờ khi phòng đã kín

## Các bước đã làm với AI
1. Chốt các điểm mơ hồ (FIFO, tự động đặt khi trống hoàn toàn, xử lý trùng một phần, không hỗ trợ lịch lặp, rời hàng chờ giữ lịch sử) vào `docs/specs/waiting-list.md`.
2. Lập kế hoạch TDD 3 lô kèm 3 điểm dừng tại `docs/plans/waiting-list-tdd.md`.
3. Thực hiện Lô 1 (Red -> commit -> Green -> commit): bảng `waitlist` và API `GET/POST /api/waitlist`.
4. Thực hiện Lô 2 (Red -> commit -> Green -> commit): tự động chuyển người chờ sang `booked` khi hủy lịch, kiểm tra không chồng giờ, và API rời hàng chờ.
5. Thực hiện Lô 3: bổ sung nút "Xếp hàng chờ" trong `BookingForm.jsx` và tab "Danh sách chờ" (`WaitlistView.jsx`), build và chạy 13/13 test pass (`evidence/test-results.txt`).
