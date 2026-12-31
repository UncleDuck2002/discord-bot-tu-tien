# Lộ trình phát triển

## Hiện tại · Bot cộng đồng giải trí tổng hợp

Giữ các hoạt động thường ngày dễ tiếp cận. Dùng chủ đề tu tiên để thể hiện tiến độ, danh hiệu và phần thưởng. Ưu tiên công cụ giúp quản trị viên tự điều chỉnh bot mà không cần sửa mã.

### Bảng bật/tắt lệnh

Chủ bot và admin dùng [`/quanlylenh`](README.md#bật-và-tắt-lệnh) để bật/tắt từng lệnh thành viên hoặc toàn bộ danh mục trong server và DM. Ẩn lệnh tắt trong trợ giúp, giữ lệnh quản trị và các phiên đã mở. Trạng thái lưu trong cấu hình server.

## Sau khi có phản hồi từ thành viên

- Chốt khoảng cấp và role thưởng dựa trên thời gian cần để đạt từng mốc.
- So sánh XP theo giờ của chat, voice và bế quan với cùng giả định về thời gian hoạt động. Xem xét lệnh xem lộ trình nếu thành viên khó hiểu mốc tiếp theo.
- Đánh giá thêm nguồn tu vi và yếu tố đột phá khi có nhu cầu. Chưa cam kết mở rộng thành game RPG chuyên sâu.

## Vận hành dài hạn

Xem xét chuyển sang VPS bằng Docker khi cần duy trì bot liên tục. Trước khi chuyển, thử khôi phục bản sao lưu trong môi trường riêng và lập kế hoạch chuyển đổi để tránh chạy hai bot cùng lúc.

Theo dõi việc cụ thể trong [TODO](TODO.md). Các đề xuất kỹ thuật cần được chọn riêng trước khi thực hiện.
