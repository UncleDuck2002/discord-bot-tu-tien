# Thiết kế gameplay

Mục tiêu hiện tại là khuyến khích trò chuyện, tham gia voice và chơi cùng nhau. Người mới có thể tích lũy tu vi và nhận role mà chưa cần học hết các cơ chế RPG.

## Từ hoạt động đến cấp độ

Các con số sau là **ví dụ cấu hình** để kiểm tra cân bằng. Admin có thể thay đổi chúng.

| Nguồn | Mức tham chiếu | Cách tính |
| --- | --- | --- |
| Tin nhắn | 15–25 XP, cách nhau 60 giây | Áp dụng loại trừ, hệ số kênh/role và boost |
| Voice | 10 XP/phút | Kiểm tra điều kiện kênh, người tham gia, trạng thái âm thanh và hệ số |
| Bế quan | 300 XP/giờ | Khi hoàn thành đúng hạn, tính theo số giờ và boost lúc xử lý thưởng |
| Hộ pháp | 50 XP | Thưởng riêng, bỏ qua hệ số kênh/role |

Với chat và voice, `highest` chọn hệ số cao nhất, `stack` cộng phần chênh lệch so với 1. Ví dụ 20 XP gốc, hệ số kênh 1,2 và role 1,5, kèm đan ×2 cho 60 XP ở `highest` hoặc 68 XP ở `stack`, trước khi xét bình cảnh. Xem [hệ số](src/modules/cultivation/multipliers.ts) và [nguồn XP](src/modules/cultivation/sources).

### Đường cong cấp độ

Chọn MEE6 để các cấp đầu dễ đạt và chi phí tăng dần. Từ cấp `n` lên `n + 1`, Lurkr cần `50n² − 100n + 150`, Amari cần `20n² − 40n + 55`, Linear cần 2.000 XP và Level Squared cần `200n + 100` XP (tổng `100n²` để đạt cấp n). Tổng XP đạt cấp là tổng chi phí từ cấp 0 đến hết cấp liền trước. Với MEE6, từ cấp `n` lên `n + 1` cần `5n² + 50n + 100` XP khi hệ số cảnh giới bằng 1. Hệ số cảnh giới nhân vào chi phí từng cấp, còn hệ số kênh/role nhân vào XP nhận được.

| Cấp đạt được | XP từ cấp liền trước | Tổng XP từ cấp 0 |
| ---: | ---: | ---: |
| 1 | 100 | 100 |
| 2 | 155 | 255 |
| 3 | 220 | 475 |
| 5 | 380 | 1.150 |
| 10 | 955 | 4.675 |
| 20 | 2.855 | 23.850 |

Nguồn tính toán gồm [xpCurve](src/modules/cultivation/xpCurve.ts) và [ladder](src/modules/cultivation/ladder.ts). Đổi preset có thể làm cấp hiển thị thay đổi dù tổng XP giữ nguyên. Cần mô phỏng trước trên dữ liệu thử.

## Cảnh giới và role

Trong Dashboard → Tu vi & Role, admin đặt các khoảng cấp liên tiếp, mỗi khoảng có ít nhất 4 cấp. Mốc đầu có thể bằng 0. Các cấp thấp hơn thuộc Phàm Nhân. Bốn bậc mặc định là Sơ kỳ, Trung kỳ, Hậu kỳ và Đại viên mãn. Tên và role của từng bậc được dùng chung. Mỗi đại cảnh giới có role riêng. Role Phàm Nhân, đại cảnh giới và tiểu cảnh giới đều có thể để trống.

Chia đều số cấp, tính cả hai đầu và ưu tiên phần dư cho bậc thấp. Khoảng 0–10 chia thành 0–2, 3–5, 6–8 và 9–10. Admin có thể kéo ba ranh giới. Đổi hai đầu khoảng sẽ chia đều lại. Từ cấp 9 vẫn có thể lên 10 bình thường. Nếu có đại cảnh giới kế tiếp từ cấp 11, chỉ khi đủ XP lên 11 mới gặp bình cảnh. Cảnh giới cuối giữ bậc thứ tư vô hạn. Tỷ lệ, chi phí và thiên kiếp cấu hình ở cảnh giới đích.

Lưu cấu hình không tính lại cấp, không thay đổi XP, không phát thưởng hay đồng bộ hàng loạt. Sau khi lưu lần đầu, quản lý bậc qua Dashboard để giữ nhất quán giữa các đại cảnh giới. `/canhgioi danhsach` và `/canhgioi thongbao` vẫn dùng được.

- **Bình cảnh.** Khi có đại cảnh giới kế tiếp và đủ điều kiện chặn thăng cấp, giữ XP dư. XP kiếm thêm trong bình cảnh nhận theo tỷ lệ cấu hình, ví dụ 30%. Đại cảnh giới cuối cho phép tiếp tục lên cấp.
- **Đột phá.** Dùng `/dotpha` để vượt bình cảnh. Kết quả có thể chịu tác động của đan dược, hộ pháp, sự kiện, thiên kiếp và phần cộng dồn sau thất bại.
- **Hình phạt.** Thất bại thường làm giảm XP trong cấp. Thất bại nặng có thể giảm số cấp trong khoảng cấu hình, ví dụ 1–3 cấp, có sàn tại đầu đại cảnh giới. Khi tụt cấp, XP về ngưỡng của cấp mới. Xem [breakthrough](src/modules/cultivation/breakthrough.ts).

## Kinh tế và trò chơi

Linh thạch và tu vi có sổ theo dõi riêng. Thưởng thăng cấp và vật phẩm tăng XP kết nối hai hệ thống.

| Thuật ngữ | Chức năng |
| --- | --- |
| Túi linh thạch | Ví dùng để chi tiêu, chuyển tiền và đặt cược |
| Động phủ | Ngân hàng, bảo vệ tiền gửi khỏi cướp đoạt |
| Túi trữ vật | Kho vật phẩm |
| Tàng Bảo Các | Mua role, vật phẩm sử dụng và đồ sưu tầm |

Điểm danh, làm việc và mini-game tạo thêm hoạt động ngoài chat. Trò chơi gồm Âm Dương, slots, blackjack, bầu cua, tài xỉu, Vấn Đạo, đoán số và tỷ thí. Khi thay đổi luật, kiểm tra giới hạn cược, trạng thái bế quan, phiên đồng thời và lịch sử giao dịch.

## Nhập tiến trình từ bot khác

[Nhập dữ liệu](dashboard/README.md#nhập-và-hoàn-tác) là thao tác quản trị của chủ bot. Tính cấp từ tổng XP theo preset và hệ số cảnh giới hiện tại, bỏ qua bình cảnh trong lần nhập. Không phát thưởng lên cấp, không tạo giao dịch kinh tế. Sau đó áp dụng bình cảnh và đột phá như bình thường. Thay đổi cấp hoặc hoàn tác sẽ yêu cầu bot đồng bộ lại role cảnh giới cho thành viên hiện có.
