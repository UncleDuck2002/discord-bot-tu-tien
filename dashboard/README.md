# Dashboard quản trị bot Discord

React và Vite phục vụ sáu trang từ cùng tên miền với API của Worker riêng. Chỉ chủ bot và người có role trong AdminRole được dùng. Discord OAuth2 yêu cầu `identify` và `guilds.members.read`. API kiểm tra quyền lại theo từng yêu cầu. Quyền Administrator của Discord không cấp quyền trên web.

- **Tổng quan** hiển thị lần bot báo hoạt động gần nhất, số hồ sơ tu luyện, tổng tiền trong ví (không cộng ngân hàng), số lệnh đang bật trong nhóm có thể chỉnh và năm thay đổi gần nhất.
- **Thành viên** hiển thị cả người dùng lẫn bot hiện có trong server, 25 dòng mỗi trang. Tìm theo tên, username hoặc ID, lọc loại tài khoản, sắp xếp theo tên, cấp hoặc ngày tham gia. Tên dùng màu đơn, Gradient hoặc Holographic của role hiển thị trên Discord. Hiệu ứng chuyển động tắt khi thiết bị yêu cầu giảm chuyển động. Nếu không có màu riêng, tên theo giao diện hiện tại. Nhấn một dòng để xem và sửa hồ sơ.
- **Cấu hình** dùng chung giới hạn tu vi, đột phá và kinh tế với `/config`. Chỉnh từng trường, kể cả tiền tố, kênh, tên và emoji tiền tệ. Lưu một mục sẽ tải lại biểu mẫu. Khi có người sửa trước, làm mới và kiểm tra lại.
- **Nhập dữ liệu** chỉ dành cho chủ bot. Xem [hướng dẫn nhập và hoàn tác](#nhập-và-hoàn-tác).
- **Lệnh** chỉ cho phép đổi lệnh thường mà bot gửi lên. Áp dụng cho cả slash và prefix.
- **Lịch sử** lọc theo ID người sửa, mục và ngày. Ghi giá trị trước và sau từ web, lệnh cấu hình và panel Discord kể từ khi cập nhật. Không ghi lại thao tác xem hay truy dựng lịch sử cũ.

Bot D1 kiểm tra cấu hình và gửi phiên bản đã đọc, danh sách lệnh và kênh văn bản hoặc thông báo mỗi 30 giây khi kết nối. Sau 90 giây không có tín hiệu, web báo trạng thái chưa xác định. Khi máy bot tắt, web dùng danh sách gần nhất, thay đổi chờ bot kết nối lại. Danh sách có thể cũ nếu kênh hoặc lệnh vừa thay đổi.

## Giao diện

Chọn Sáng, Tối hoặc Theo hệ thống tại màn hình đăng nhập hoặc thanh điều hướng. Mặc định giao diện theo thiết bị và đổi ngay khi hệ thống đổi chế độ. Trình duyệt lưu lựa chọn riêng trên từng thiết bị.

## Triển khai lần đầu

Chủ dự án thực hiện các bước sau. Dùng đúng D1 của bot. Không đưa thông tin xác thực vào Git.

1. Dừng bot và tạm ngưng ghi. Lưu mốc Time Travel hoặc export D1 vào nơi riêng tư trước khi áp dụng migration. Xác nhận các migration 0001–0003 đã chạy. [0004_dashboard.sql](../worker/migrations/0004_dashboard.sql) thêm ba bảng, không sửa dữ liệu hiện có. DashboardAudit lưu ID người sửa và nội dung thay đổi đến khi được dọn thủ công. DashboardStatus giữ trạng thái mới nhất. DashboardSession lưu token Discord đã mã hóa, khóa nằm trong cookie HttpOnly Secure. Phiên hết hạn sau một giờ, xóa khi đăng xuất hoặc dọn phiên cũ ở lần đăng nhập tiếp theo.
2. Từ gốc repo chạy `npm.cmd ci`, `npm.cmd ci --prefix worker`, `npm.cmd run db:generate`, `npm.cmd ci --prefix dashboard` và `npm.cmd run build --prefix dashboard`. Với D1, dùng [quy trình migration và deploy Worker của bot](../worker/README.md#cập-nhật-bảng-quản-lý-lệnh), kiểm tra các migration đang chờ là 0004, 0005, 0006 và 0007 nếu đã chạy tới 0003. Cần cập nhật cả Worker của bot vì danh sách bảng đã đổi. Nếu dùng SQLite riêng cho bot, sao lưu trước và áp dụng migration Prisma tương ứng trên SQLite. Dashboard chỉ hỗ trợ D1.
3. Trong thư mục dashboard, sao chép `wrangler.example.json` thành `wrangler.json` (Git bỏ qua). Điền ID D1, ứng dụng Discord, server và chủ bot. Đặt ORIGIN bằng địa chỉ HTTPS chính xác của dashboard, không có dấu / cuối. Đăng ký URL chuyển hướng `https://dashboard.example.invalid/api/callback` trong Discord Developer Portal, thay tên miền bằng tên miền thật.
4. Trong thư mục dashboard chạy `npx.cmd wrangler deploy`, sau đó `npx.cmd wrangler secret put CLIENT_SECRET` và nhập **OAuth2 Client Secret** qua lời nhắc. Không dùng bot token hoặc khóa Worker của bot. Chỉ đưa thư mục dist lên làm tài nguyên tĩnh. Khi thay đổi mã, build lại trước khi deploy.
5. Khởi động lại bot. Sau một chu kỳ kiểm tra, đăng nhập thử bằng chủ bot, admin và tài khoản thường. Thử sửa một tham số trên môi trường thử nghiệm, kiểm tra trạng thái đã áp dụng, lịch sử hai chiều và khôi phục giá trị. Nếu dùng domain riêng, cấu hình route trên Cloudflare cho Worker này.

Nếu cần quay lại, ngừng ghi và tắt dashboard, khôi phục phiên bản bot và Worker trước đó. Có thể giữ nguyên các bảng mới. Nếu phải khôi phục toàn bộ D1, dùng mốc Time Travel hoặc bản export đã lưu, kiểm tra dữ liệu trước khi mở lại. Việc khôi phục toàn bộ sẽ mất thay đổi sau mốc sao lưu. Xóa các phiên đăng nhập được khôi phục trước khi bật web trở lại.

## Kiểm thử cục bộ

Từ gốc repo, chạy Vitest theo hướng dẫn dự án. [Kiểm thử API](../tests/dashboard.test.ts) dùng D1 tạm và Discord giả. Sau khi build, chạy `python dashboard/smoke.py` với Playwright và Chrome đã cài. Bài kiểm tra dùng tài nguyên đã build và phản hồi giả, không cần chạy bot.

## Cập nhật trang Thành viên từ bản 0004

1. Để các đơn mua role và phiên cược hoàn tất, dừng bot và tạm ngừng thao tác quản trị. Lưu bookmark Time Travel hoặc export D1 vào nơi riêng tư. Kiểm tra đúng tài khoản và database. Chỉ tiếp tục khi danh sách migration chờ của bản 0004 gồm [0005_members.sql](../worker/migrations/0005_members.sql), [0006_level_import.sql](../worker/migrations/0006_level_import.sql) và [0007_role_policy.sql](../worker/migrations/0007_role_policy.sql).
2. Chạy lại bước build ở trên, gồm tạo lại Prisma Client. Áp dụng migration theo [quy trình Worker](../worker/README.md#cập-nhật-bảng-quản-lý-lệnh), deploy Worker của bot rồi deploy dashboard từ thư mục dashboard bằng cấu hình hiện có. Giữ nguyên OAuth2 và CLIENT_SECRET. SQLite dùng migration Prisma tương ứng nếu vận hành riêng.
3. Kiểm tra Server Members Intent của bot và quyền Manage Roles. Đặt role bot cao hơn các role cần quản lý. Khởi động lại bot, đợi đồng bộ rồi mở Thành viên. Thử lọc Bot, tìm tên không dấu và mở hồ sơ. Dùng tài khoản thử ở môi trường riêng để kiểm tra ghi và phân quyền.
4. Khi cần quay lại, tạm ngừng ghi, dừng bot và khôi phục đồng bộ hai Worker cùng mã bot trước đó. Migration chỉ thêm bảng nên có thể giữ lại dữ liệu. Nếu cần khôi phục D1, dùng bản export hoặc bookmark đã lưu, lưu ý mất thay đổi sau mốc sao lưu. Kiểm tra hàng đợi và vô hiệu hóa phiên đã khôi phục trước khi mở lại.

### Dữ liệu và quyền

- MemberDirectory lưu ID, tên, username, URL avatar, cờ bot, ngày tạo và tham gia, ID role để tìm kiếm khi bot ngoại tuyến. DirectoryRoles lưu danh sách role. Bot nhận sự kiện thay đổi và đối chiếu toàn bộ mỗi 15 phút. Người rời server bị loại khỏi danh bạ sau đồng bộ, vẫn giữ dữ liệu trò chơi. Web làm mới danh sách mỗi 30 giây.
- MemberJob lưu yêu cầu, người sửa, lý do tùy chọn và kết quả. Bot kiểm tra mỗi 10 giây, xác minh lại thành viên và quyền, từ chối yêu cầu quá 5 phút. Một thành viên chỉ có một thay đổi đang chờ. Khi xảy ra xung đột, tải lại trước khi sửa. Xem kết quả trong hồ sơ và Lịch sử. Không lưu thông tin nhạy cảm vào lý do. Yêu cầu và lịch sử được giữ đến khi dọn thủ công.
- Chủ bot và admin được chỉnh XP, cấp, trạng thái, ví, ngân hàng, vật phẩm và role. Đặt cấp tính lại XP tối thiểu. Vượt bình cảnh giữ XP dư. Đặt thời gian 0 để hủy bế quan hoặc trọng thương. Đặt số lượng vật phẩm 0 để xóa. Hiện tối đa 30 giao dịch gần đây.
- Chỉ chủ bot được chỉnh role quản trị. Mọi thao tác phải nằm trong quyền và thứ bậc của bot. Discord xử lý role sau khi D1 lưu thay đổi. Nếu báo lỗi đồng bộ, kiểm tra role thực tế trước khi thực hiện lại.
- Chỉ chủ bot được reset sau khi nhập ID xác nhận. Reset xóa hồ sơ tu luyện, ví, túi đồ, hiệu ứng và trạng thái, gỡ role cảnh giới và role cửa hàng có bản ghi. Giữ lịch sử giao dịch, nhật ký và role thông thường. PurchasedRole ghi nhận giao dịch role vĩnh viễn từ bản này. Role vĩnh viễn cũ không có bằng chứng cấp được giữ lại. Không reset khi còn cược hoặc đơn role đang đối soát.

## Nâng cấp từ 0005

1. Chờ các thao tác đang chạy hoàn tất, tạm ngừng ghi và lưu bookmark Time Travel cùng bản export SQL riêng tư của D1. Kiểm tra phục hồi bản export trên database tạm. Kiểm tra đúng tài khoản, database và danh sách migration. Từ bản 0005 chỉ được có [0006_level_import.sql](../worker/migrations/0006_level_import.sql) đang chờ.
2. Migration thêm LevelImport và LevelImportRow cho lịch sử, tiến độ, cấu hình và bản sao các trường dùng để hoàn tác. Cả hai bảng chỉ dùng trên D1. Không có thay đổi Prisma hoặc dữ liệu thành viên khi áp dụng migration. Chạy bước áp dụng migration trong [hướng dẫn D1](../worker/README.md#cập-nhật-bảng-quản-lý-lệnh).
3. Từ gốc repo, chạy `npm.cmd ci --prefix dashboard` và `npm.cmd run build --prefix dashboard`. Deploy dashboard bằng cấu hình hiện có. Khởi động lại bot với mã mới để nhận tác vụ đồng bộ role. Worker dữ liệu dùng lại giao thức và bảng MemberJob hiện có. Xác nhận danh bạ đã đồng bộ trước khi xem trước.
4. Nếu cần quay lại trước khi nhập, khôi phục phiên bản dashboard và bot cũ. Có thể giữ hai bảng mới. Nếu đã nhập, ưu tiên hoàn tác từng đợt và đợi đồng bộ role trước khi hạ phiên bản. Phục hồi toàn bộ D1 từ bookmark hoặc bản SQL sẽ mất mọi thay đổi sau thời điểm sao lưu và không tự hoàn tác thao tác Discord. Rà soát phiên đăng nhập, hàng đợi và role sau khi phục hồi.

## Nhập và hoàn tác

- Chỉ chủ bot có quyền truy cập. Đưa tính năng lên web không kích hoạt nhập. Dùng tệp UTF-8 tối đa 5 MB, 1–5.000 dòng và tối đa 100 cột. Giữ Discord ID dạng chuỗi trong JSON, tránh sửa ID bằng công cụ làm tròn số.
- **Cakey Bot** dùng CSV có UserID, GuildID và XP. Cột ID nội bộ không dùng để đối chiếu. Messages và VoiceMinutes là tùy chọn. **CSV tùy chỉnh** dùng hàng tiêu đề. **JSON** dùng mảng đối tượng phẳng với tên cột ở đối tượng đầu tiên. Kiểm tra ánh xạ cột, đơn vị phút voice và tổng XP tích lũy. Nếu nguồn chỉ có Level, chọn giảm theo cấp với tỷ lệ 0% để giữ cấp.
- Mặc định chỉ nhập XP và cấp khi cao hơn, chỉ xét thành viên trong danh bạ. Có thể chọn riêng tin nhắn và phút voice, ghi đè, lấy giá trị lớn hơn từng trường hoặc cộng dồn. Dòng 0 XP luôn bị bỏ qua, kể cả khi chỉ nhập thống kê. Tất cả các dòng trùng ID, sai server hoặc sai số liệu được đánh dấu lỗi. Các dòng còn lại có thể nhập độc lập.
- Giảm XP theo phần trăm nguyên 0–100 hoặc theo từng khoảng lũy tiến, làm tròn xuống một lần sau khi cộng. Với giảm theo cấp, dùng cấp nguồn sau giảm làm tròn xuống rồi tính XP tối thiểu theo công thức đích. Cakey không xuất cấp nên cần chọn đúng công thức nguồn khi giảm theo cấp (mặc định MEE6). Đối chiếu vài cấp trên Cakey trước khi dùng. Cộng dồn cộng XP đã chuyển đổi, không cộng trực tiếp số cấp.
- Xem trước chỉ đọc. Trình duyệt gửi các trường được dùng để tính và kiểm tra. Không lưu tệp gốc. Khi xác nhận, hệ thống kiểm tra lại bản xem trước, lưu ID, chỉ số trước và sau, cấu hình, người thao tác cùng kết quả trong D1 cho tới khi dọn thủ công. Mỗi lô tối đa 100 dòng được ghi nguyên tử. Tại một thời điểm chỉ một đợt nhập hoặc hoàn tác được chạy. Nếu đóng trang hoặc mất kết nối, vào **Lịch sử nhập → Tiếp tục**. Đừng tạo đợt cộng dồn mới để thử lại.
- **Lịch sử nhập → Chi tiết → Hoàn tác** khôi phục các trường đã nhập, xóa hồ sơ tạo mới nếu còn nguyên và giữ lại lịch sử. Hồ sơ đã thay đổi hoặc đang có thao tác quản trị được giữ nguyên và báo xung đột. Kiểm tra các dòng này riêng. Role cảnh giới được xử lý sau theo cấp hiện tại cho thành viên có mặt khi cấp thay đổi. Kiểm tra số role chờ và lỗi ở lịch sử. Người đã rời server không nhận role khi nhập.

### Đường cong tu vi

Trong Cấu hình → Tu vi, chọn mẫu hoặc Tùy chỉnh. Nhập 2–5 hệ số nguyên theo bậc tăng dần, mỗi hệ số tối đa 7 chữ số. Ví dụ `custom:150,-100,50` qua `/config` tương đương Lurkr. Chi phí từng cấp phải dương. Để xác minh an toàn, bộ kiểm tra yêu cầu mọi sai phân tiến không âm ở một mốc từ 0 đến 1.000. Biểu đồ dùng hệ số cảnh giới bằng 1.

Lưu cấu hình không tính lại cấp cũ. Lurkr và Amari đã chuyển sang cộng dồn chi phí từng cấp. Thành viên đang có cấp cao hơn ngưỡng mới sẽ giữ cấp và cần tích lũy đủ XP mới lên tiếp. Cập nhật bot cùng Dashboard trước khi dùng công thức mới.

### Tu vi & Role

Khi nâng cấp từ 0006, dừng bot cũ và tạm ngừng thao tác quản trị. Sao lưu D1 và kiểm tra bản sao. Chỉ áp dụng [0007_role_policy.sql](../worker/migrations/0007_role_policy.sql) sau khi kiểm tra danh sách migration chờ. Migration thêm hai trường JSON dạng văn bản vào GuildConfig, không sửa hồ sơ hoặc role hiện tại. Cập nhật Worker dữ liệu với danh sách cột mới, Dashboard và mã bot cùng phiên bản. Tạo lại Prisma Client rồi khởi động lại bot. Nếu dùng SQLite riêng, áp dụng migration Prisma tương ứng. Nếu cần khôi phục, dừng ghi trước khi dùng bản sao hoặc Time Travel. Bot cũ không có khóa role, không chạy lại bot đó khi cần duy trì chế độ mô phỏng.

- Ban đầu khóa tổng và bốn quyền riêng đều tắt. Trong **Tu vi & Role → Khóa role**, chỉ chủ bot có thể cho phép thay đổi trên Discord. Mỗi thao tác cần cả quyền tổng lẫn quyền riêng. Lệnh đã gửi đến Discord trước khi khóa có thể hoàn tất. Tác vụ đồng bộ cũ không được tự phát lại khi mở khóa.
- Tu vi gồm lên cấp, đột phá, thành viên mới, chỉnh tu vi và nhập dữ liệu. Các quyền khác gồm chỉnh role thành viên, bảng tự nhận và cửa hàng. Khi khóa cửa hàng, bot từ chối mua role trước khi thu tiền và hoãn gỡ role hết hạn. Đơn đang đối soát vẫn được kiểm tra. Reset cá nhân có thể bị từ chối nếu cần gỡ role đang khóa.
- Trong **Cảnh giới**, đặt bốn tên và role chung, chọn role Phàm Nhân, rồi thêm các khoảng cấp. Chỉ dùng role bot có thể chỉnh và không có quyền được bảo vệ. Khoảng cấp phải liền nhau. Chỉnh các khoảng liên quan trong cùng bản nháp. Kiểm tra [quy tắc gameplay](../GAME_DESIGN.md) trước khi lưu. Sau khi lưu, bot đọc lại cấu hình theo chu kỳ 30 giây. Các mốc cũ nếu có cần được kiểm tra trước lần lưu đầu.
- **Xem trước** dựa trên danh sách thành viên hiện tại, trừ bot, coi hồ sơ chưa có cấp là cấp 0. Chỉ quản lý những role đang được gắn trong cấu hình. Bỏ liên kết không xóa role cũ khỏi Discord. Lưu cấu hình không tự xếp hàng đồng bộ. Chủ bot phải mở quyền tu vi và xác nhận danh sách riêng. Nếu dữ liệu thay đổi, tải lại và xem trước lần nữa. Bot kiểm tra lại chênh lệch role trước khi xử lý. Dùng nút Làm mới để xem tiến độ.
