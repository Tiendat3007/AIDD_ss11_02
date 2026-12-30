# Đặc tả tính năng: Danh sách chờ khi phòng đã kín (`waiting-list`)

## 1. Bối cảnh & Mục tiêu
Khi phòng đã có lịch `booked` trùng giờ, người dùng có thể xếp hàng chờ. Khi có lịch `booked` bị hủy (`cancelled`), hệ thống tự động xử lý người chờ phù hợp tiếp theo.

## 2. Quyết định cho các điểm còn mơ hồ
1. **Ai tới lượt (Thứ tự ưu tiên):** Theo nguyên tắc **FIFO (First-In, First-Out)** — ai đăng ký chờ trước (`id` nhỏ hơn / `created_at` sớm hơn) được ưu tiên trước. Thứ tự chờ lưu trong SQLite nên giữ nguyên khi tải lại trang.
2. **Tự đặt hay chỉ báo:** **Tự động chuyển thành lịch `booked`** ngay khi có lịch `booked` bị hủy làm khung giờ của người chờ trở nên trống hoàn toàn (không còn chồng giờ với bất kỳ lịch `booked` nào khác cùng phòng, cùng ngày). Trạng thái hàng chờ đổi từ `waiting` sang `promoted` (và tạo 1 bản ghi `booked` mới trong `bookings`), đồng thời trả về thông tin `promotedWaitlist` trong response hủy lịch để UI thông báo.
3. **Trùng một phần giờ:** Cho phép xếp hàng chờ khi khung giờ muốn đặt bị trùng toàn phần hoặc trùng một phần với lịch `booked` hiện có. Khi một lịch `booked` bị hủy, hệ thống chỉ tự động đặt cho người chờ nếu **toàn bộ** khung giờ `[startTime, endTime)` của người chờ không còn chồng giờ với bất kỳ lịch `booked` nào khác; nếu vẫn còn chồng giờ với một lịch `booked` khác thì bỏ qua người đó và xét người chờ tiếp theo trong hàng đợi.
4. **Lịch lặp:** Không hỗ trợ xếp hàng chờ cho lịch lặp nhiều tuần (`repeatWeekly: true`); nếu lịch lặp bị trùng thì vẫn trả `409` kèm `conflictDates` như hiện tại.
5. **Người chờ đã bỏ (Rời hàng chờ):** Người dùng có thể tự hủy/rời danh sách chờ (`PATCH /api/waitlist/:id/cancel` hoặc `DELETE`), chuyển trạng thái từ `waiting` sang `cancelled` (không xóa dòng để giữ lịch sử). Người đã `cancelled` không bao giờ được tự động đặt khi có người khác hủy phòng.

## 3. Quy tắc nghiệp vụ bất biến
- Không mất lịch sử: không xóa dòng lịch đã hủy (`bookings.status = 'cancelled'`) và không xóa dòng hàng chờ đã hủy (`waitlist.status = 'cancelled'`).
- Không bao giờ có hai lịch `booked` chồng giờ trong cùng một phòng, kể cả khi tự động chuyển từ danh sách chờ sang đặt lịch.
- Thứ tự chờ rõ ràng (FIFO) và giữ được khi tải lại trang (lưu trong SQLite).

## 4. Tiêu chí nghiệm thu (Acceptance Criteria)
- **AC1:** Khi đặt phòng bị trùng giờ (409), người dùng có thể bấm/gọi API xếp hàng chờ (`POST /api/waitlist`); bản ghi được lưu với `status = 'waiting'` và thứ tự FIFO.
- **AC2:** Tải lại trang vẫn thấy danh sách chờ đúng thứ tự.
- **AC3:** Khi một lịch `booked` bị hủy (`PATCH /api/bookings/:id/cancel`), nếu người chờ đầu tiên phù hợp (không còn trùng với bất kỳ lịch `booked` nào khác), hệ thống tự động tạo booking `booked` cho người đó và đổi waitlist thành `promoted`.
- **AC4:** Nếu người chờ đầu tiên vẫn còn trùng giờ với một lịch `booked` khác (trùng một phần với 2 lịch), hệ thống bỏ qua người đó và xét người chờ tiếp theo.
- **AC5:** Người chờ có thể rời hàng chờ (`cancelled`); người đã rời không được tự động đặt khi có lịch hủy.
- **AC6:** Trong mọi trường hợp, không bao giờ tồn tại 2 lịch `booked` chồng giờ cùng phòng.

## 5. Không làm (Out of Scope)
- Không gửi email/SMS/push notification thực tế.
- Không xếp hàng chờ cho chuỗi lịch lặp (`repeatWeekly`).
- Không giới hạn thời gian giữ chỗ hay yêu cầu xác nhận lại từ người chờ.
