# Lộ trình phát triển

## Hiện tại · Bot cộng đồng giải trí tổng hợp

Giữ các hoạt động thường ngày dễ tiếp cận. Dùng chủ đề tu tiên để thể hiện tiến độ, danh hiệu và phần thưởng. Ưu tiên công cụ giúp quản trị viên tự điều chỉnh bot mà không cần sửa mã.

### Yêu cầu tiếp theo · Panel bật/tắt lệnh

Yêu cầu cuối từ Antigravity còn chờ triển khai. Mục tiêu là cho quản trị viên điều khiển lệnh từ Discord. Cần thống nhất các điểm sau khi bắt đầu thiết kế.

| Quyết định còn mở | Lựa chọn cần cân nhắc |
| --- | --- |
| Đơn vị bật/tắt | Lệnh chính, lệnh con hoặc cả danh mục |
| Phạm vi | Toàn server, theo kênh hoặc role, xử lý lệnh DM |
| Khi lệnh bị tắt | Ẩn trong trợ giúp hay hiển thị kèm trạng thái, cách phản hồi khi gọi |
| Phục hồi | Ai được mở lại lệnh, cách bảo vệ quyền truy cập panel |
| Phiên đang chạy | Hoàn tất hay dừng phiên, xử lý cược và phần thưởng đang chờ |

Đề xuất kiểm thử cả slash và prefix, lưu trạng thái qua restart và xác minh quyền tại từng nút. Đây là tiêu chí đề xuất, chưa có quyết định về giao diện hay tên lệnh.

## Sau khi có phản hồi từ thành viên

- Chốt khoảng cấp và role thưởng dựa trên thời gian cần để đạt từng mốc.
- So sánh XP theo giờ của chat, voice và bế quan với cùng giả định về thời gian hoạt động. Xem xét lệnh xem lộ trình nếu thành viên khó hiểu mốc tiếp theo.
- Đánh giá thêm nguồn tu vi và yếu tố đột phá khi có nhu cầu. Chưa cam kết mở rộng thành game RPG chuyên sâu.

## Vận hành dài hạn

Xem xét chuyển sang VPS bằng Docker khi cần duy trì bot liên tục. Trước khi chuyển, thử khôi phục bản sao lưu trong môi trường riêng và lập kế hoạch chuyển đổi để tránh chạy hai bot cùng lúc.

Theo dõi việc cụ thể trong [TODO](TODO.md). Các đề xuất kỹ thuật cần được chọn riêng trước khi thực hiện.
