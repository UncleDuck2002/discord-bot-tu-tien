# Danh sách công việc

Dấu chọn thể hiện kết quả đã xác minh. Các mục mở không tự cấp quyền sửa mã, thay đổi dữ liệu hay triển khai.

## Bàn giao

- [x] Ghi nhận mục tiêu cộng đồng, cơ chế gameplay và quy trình Git trong [bối cảnh](PROJECT_CONTEXT.md) và [hướng dẫn](AGENTS.md).
- [x] Đối chiếu mốc bàn giao với bộ kiểm thử, registry và schema.
- [ ] Chủ dự án rà soát riêng phạm vi truy cập dữ liệu lịch sử và xác nhận phương án bảo vệ bản sao lưu. Không đưa dữ liệu thật vào issue công khai.

## Yêu cầu còn mở

- [ ] Chốt phạm vi [panel bật/tắt lệnh](ROADMAP.md) với chủ dự án.
- [ ] Sau khi chốt, xây dựng panel và kiểm thử quyền, lưu trạng thái, hành vi lệnh bị tắt và đường khôi phục.

## Thiết lập nội dung do quản trị viên quyết định

- [ ] Chọn mốc đại cảnh giới, tiểu cảnh giới và role thưởng. Thử trường hợp thêm cảnh giới khi thành viên đã tích lũy XP dư.
- [ ] Xác định thời gian mong muốn để đạt các mốc đầu và cân bằng nguồn XP theo mục tiêu đó.

## Đề xuất kỹ thuật chờ duyệt

| Trạng thái | Việc cần kiểm tra | Dấu hiệu hoàn thành |
| --- | --- | --- |
| Cần tái hiện | Cấp XP đồng thời từ chat và voice | Tổng XP đúng, thưởng mỗi mốc một lần |
| Cần đối chiếu | Preset mặc định trong schema, migration và mã dự phòng | Kiểm thử DB mới và DB nâng cấp, giữ nguyên lựa chọn đã cấu hình |
| Cần chốt hành vi | Tỷ lệ bình cảnh bằng 0 và tiểu cảnh cuối kéo dài nhiều cấp | Test mô tả rõ XP nhận và cấp chặn |
| Cần kiểm thử | Gửi nhắc nhở thất bại cả DM lẫn kênh | Có trạng thái thất bại và quy tắc thử lại rõ ràng |
| Cần kiểm thử | Restart giữa phiên đột phá, hết hạn role hoặc bế quan | Không ghi thưởng hoặc trừ phí hai lần |
| Cần diễn tập | Khôi phục SQLite trong môi trường tách biệt | Kiểm tra toàn vẹn và đối chiếu số bản ghi sau phục hồi |
| Cần quyết định | Tự đăng ký lệnh khi bot khởi động | Quy trình đăng ký phù hợp với cách chủ dự án vận hành |

Khi hoàn thành một mục, ghi kết quả kiểm tra và cập nhật tài liệu liên quan. Chỉ đánh dấu đã triển khai lên Discord khi chủ dự án xác nhận.
