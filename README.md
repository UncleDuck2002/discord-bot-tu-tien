# Bot Discord Đa Chức Năng — Chủ Đề Tu Tiên (1 Server)

Bot Discord xây dựng bằng **TypeScript + discord.js v14 + SQLite (Prisma)**, khóa chặt vào duy nhất một server cụ thể và thiết kế theo chủ đề **Tu tiên** (mở rộng được thành RPG đầy đủ sau này).

## Tổng quan tính năng

### Nền tảng & Quyền hạn
- **Khóa 1 server**: chỉ đăng ký slash commands cho `GUILD_ID` và tự động rời mọi server khác.
- **Lệnh hợp nhất**: mỗi lệnh viết một lần, dùng được cả **slash command (`/`)** lẫn **prefix command (`!`, đổi được qua `/config prefix`)**.
- **Hỗ trợ DM chọn lọc**: bot gửi nhắc nhở và thông báo xuất quan qua DM; người dùng gọi được các lệnh `dmAllowed` (`ping`, `help`, `remind`, `tuvi`, `tui`) nếu là thành viên của server.
- **Phân quyền chặt chẽ**: CHỈ `OWNER_ID` và các role do `OWNER_ID` thêm qua `/admin role-add` mới dùng được lệnh quản trị. Chủ server hay quyền `Administrator` / `Manage Guild` không tự động có quyền.
- **Logging & Báo lỗi**: `pino` ghi console + `logs/bot.log`; lỗi nghiêm trọng gửi embed vào kênh log cấu hình qua `/config logchannel`.
- **Sao lưu SQLite tự động**: dùng `VACUUM INTO` vào `data/backups/` mỗi 24 giờ (hoặc thủ công qua `/backup`), tự động giữ lại `backupRetention` bản mới nhất.

### Tu luyện & Cảnh giới
- **Hệ thống cảnh giới tùy biến**: không có dữ liệu cứng; admin tự tạo đại cảnh giới qua `/canhgioi` (tên, thứ tự, role Discord, số tiểu cảnh giới, tên tiểu cảnh giới, hệ số tu vi, tỉ lệ đột phá, chi phí linh thạch, bắt buộc thiên kiếp & số đạo lôi).
- **Role cảnh giới**: tự động đồng bộ, chỉ giữ role đại cảnh giới và tiểu cảnh giới hiện tại.
- **Nguồn tu vi cắm thêm (`XpSource`)**: chat (có cooldown), voice (quét mỗi phút, bỏ qua AFK/một mình/mute-deaf), bế quan (`/betquan`), hộ pháp (`/dotpha`).
- **Loại trừ & Hệ số nhân**: tùy chỉnh cho **cả kênh (kể cả category cha) lẫn role**, chọn chế độ `highest` hoặc `stack`.
- **Đột phá đại cảnh giới (`/dotpha`)**:
  - Bình cảnh chặn ở tiểu cảnh giới cuối của mỗi đại cảnh giới.
  - Đạo hữu **Hộ pháp** (có cửa sổ chờ, tối đa N người, cooldown hộ pháp, thưởng tu vi; cảnh giới ≥ người đột phá tăng hiệu quả hơn).
  - **Biến cố ngẫu nhiên** (`data/breakthroughEvents.json`) + **Thiên kiếp** (bắt buộc hoặc ngẫu nhiên, hiển thị từng đạo lôi và thông báo lên kênh Thiên Đạo).
  - Thất bại thường mất tu vi + dưỡng thương + cộng dồn tỉ lệ lần sau (`pity`); thất bại nặng có thể tụt 1 tiểu cảnh giới nhưng **không bao giờ tụt đại cảnh giới**.
  - Tự động tiêu thụ **đan dược đột phá** từ Túi trữ vật nếu có.
- **Thẻ tu vi (`/tuvi`)**: ảnh PNG render bằng `@napi-rs/canvas`, hỗ trợ tiếng Việt có dấu.
- **Bảng xếp hạng (`/bangxephang`)**: phân trang theo Tu vi hoặc Linh thạch.

### Kinh tế & Tàng Bảo Các
- Tiền tệ mặc định: **💎 Linh thạch** (tùy chỉnh qua `/config currency`).
- **Ví / Ngân hàng / Kho đồ**: `Túi linh thạch` (`/tui`, `/chuyen`), `Động phủ` (`/guidongphu`, `/rutdongphu` hỗ trợ `all`), `Túi trữ vật` (`/tuitruvat`, `/dung`).
- **Kiếm linh thạch**: `/diemdanh` (daily streak), `/diemdanhtuan` (weekly streak), `/lamnhiemvu` (work).
- **Cướp đoạt (`/cuopdoat`)**: tính chênh lệch cảnh giới, giảm mạnh tỉ lệ khi nạn nhân đang bế quan, bị chặn bởi **Hộ thân trận**.
- **Tàng Bảo Các (`/tangbaocac`, `/mua`)**: 3 loại vật phẩm — `ROLE` (vĩnh viễn hoặc có hạn tự gỡ), `CONSUMABLE` (`XP_BOOST`, `WALLET_LOCK`, `BREAKTHROUGH_PILL`), `COLLECTIBLE`.
- **An toàn giao dịch**: mọi biến động tiền chạy trong `prisma.$transaction` và ghi sổ `Transaction`.

### Mini-game (có lợi thế nhà cái ~3–5%, chặn khi đang bế quan)
- `/amduong` (Coinflip — RTP ~96%)
- `/coquan` (Linh Thạch Cơ Quan / Slots — RTP ~96%)
- `/taixiu` (Tài Xỉu, bão = nhà cái thắng — RTP ~97.2%)
- `/baucua` (Bầu Cua, hỗ trợ đặt nhiều mặt — RTP ~96.3%)
- `/blackjack` (Hit / Stand / Double, BJ 3:2, dealer đứng ở 17)
- `/vandao` (Đố vui tiếng Việt từ `data/trivia.json` + admin `/quanlyvandao`)
- `/doanso` (Đoán số 1–100 bằng Modal, 7 lượt)
- `/tythi` (PvP Oẳn Tù Tì có escrow cược + uy áp cảnh giới khi hòa)

### Bảng role & Tiện ích
- **Bảng tự chọn role (`/bangrole`)**: Button hoặc Select Menu; chế độ `MULTI`, `SINGLE`, `ADD_ONLY`; yêu cầu role và/hoặc cảnh giới tối thiểu; tạo/sửa qua Modal.
- **Bình chọn (`/poll`)**: 2–10 lựa chọn, ẩn danh/công khai, thanh %, hẹn giờ tự đóng.
- **Nhắc nhở (`/remind`)**: thời gian tự nhiên (`10m`, `2h30m`, `1d`, `20:00`, `31/12 20:00`, `2026-12-31 20:00`), hỗ trợ lặp lại, gửi DM rồi thử kênh gốc nếu cần. Khi cả hai cách đều thất bại, bot thử lại sau 5 phút và giữ mốc lặp ban đầu.
- **Thông tin**: `/ping`, `/help`, `/userinfo`, `/serverinfo`, `/avatar`, `/roleinfo`.

## Cloudflare D1

Xem [hướng dẫn D1](worker/README.md) để chạy bot trên máy cá nhân và lưu dữ liệu trực tiếp qua Worker. SQLite vẫn là mặc định cho tới khi cấu hình D1 xong.

## Yêu cầu
- Node.js `>= 20` (hoặc Docker + Docker Compose khi triển khai VPS)
- Một server Discord bạn có quyền mời bot

## Thiết lập Discord Developer Portal
1. Vào https://discord.com/developers/applications → **New Application**.
2. Mục **Bot**:
   - Sao chép **Token** (`DISCORD_TOKEN`).
   - Bật **Privileged Gateway Intents**:
     - **Server Members Intent** (bắt buộc cho đồng bộ role, kiểm tra admin role và lệnh DM).
     - **Message Content Intent** (bắt buộc cho prefix command `!` và tu vi chat).
3. Mục **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`.
   - Quyền bot khuyến nghị: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History`, `Manage Roles`, `Use External Emojis`.
   - Mở URL để mời bot vào server.
   - Đảm bảo **role cao nhất của bot** nằm **trên** các role cảnh giới, role shop và role bảng chọn.
4. Bật **Developer Mode** trong Discord để sao chép `CLIENT_ID`, `GUILD_ID`, và `OWNER_ID`.

## Cập nhật bản đang dùng SQLite

Tạo và kiểm tra bản sao lưu trước khi cập nhật. Dừng bot, giữ riêng bản cũ cùng dữ liệu SQLite, chạy `npx.cmd prisma migrate deploy` rồi `npx.cmd prisma generate`. Nếu dùng bản biên dịch, chạy `npm.cmd run build` trước khi khởi động lại. Khi cần quay lại, dùng mã và bản sao dữ liệu cùng phiên bản.

### Khi bot bị gián đoạn

Chỉ chạy **một tiến trình bot trên mỗi database**. Trước khi cập nhật, chờ các ván và phiên đột phá cũ kết thúc. Phiên từ phiên bản chưa có sổ cược không thể tự khôi phục.

- Khi khởi động, bot hoàn số tiền đang giữ cho Blackjack và Tỷ thí chưa có kết quả, kể cả cược nhân đôi. Người chơi mở ván mới. Kết quả đã lưu sẽ không được hoàn lần nữa.
- Phí đột phá, đan dược và kết quả được lưu cùng lúc trước hiệu ứng thiên kiếp. Phiên chờ bị hủy khi dừng bot. Nếu hiệu ứng bị ngắt sau khi lưu, kết quả vẫn có hiệu lực.
- Bot xử lý lại phiên bế quan đã đến hạn. Nếu ghi thưởng thất bại, trạng thái bế quan được giữ để thử lại.
- Đơn mua role chưa rõ kết quả được đối chiếu với Discord theo lịch kiểm tra cửa hàng. Khi xác nhận chưa cấp role, bot hoàn tiền. Nếu Discord chưa phản hồi, đơn vẫn chờ. Bot thử gỡ lại role hết hạn khi lần trước lỗi.

## Chạy cục bộ (Windows PowerShell)
```powershell
# 1. Cài dependencies
npm.cmd install

# 2. Tạo file .env từ mẫu và điền thông tin thật
Copy-Item .env.example .env

# 3. Chạy migration tạo data/bot.db và generate Prisma Client
npx.cmd prisma migrate dev
npx.cmd prisma generate

# 4. (Tùy chọn) Đăng ký slash commands thủ công
npm.cmd run deploy

# 5. Chạy chế độ dev (hoặc build + start)
npm.cmd run dev
```

## Triển khai trên VPS bằng Docker Compose
```bash
cp .env.example .env
# Chỉnh sửa .env với token & ID thật
docker compose up -d --build
docker compose logs -f
```
> Dữ liệu SQLite, bản sao lưu và log được mount ra thư mục `./data` và `./logs` trên host để không mất dữ liệu khi rebuild container. `Dockerfile` đã cài sẵn `fonts-noto-core` để render thẻ tu vi tiếng Việt chuẩn trên Linux.

## Bật và tắt lệnh

Chủ bot hoặc admin dùng `/quanlylenh` trong server. Với `!quanlylenh`, bấm **Mở bảng quản lý lệnh** để xem riêng. Chọn nhóm, chọn một lệnh hoặc **Cả nhóm**, kiểm tra phạm vi rồi bấm **Bật** hoặc **Tắt**. Nút **Làm mới** cập nhật trạng thái sau thao tác của admin khác.

Trạng thái áp dụng cho lệnh chính và mọi lệnh con, cả slash, prefix và bí danh trong server và DM. Lệnh đã tắt bị ẩn trong `/help` và bị chặn khi gọi, nhưng vẫn có thể hiện trong gợi ý slash của Discord. Lệnh quản trị luôn hoạt động. Phiên đã mở, tác vụ định kỳ và XP tự động vẫn tiếp tục. Lệnh mới mặc định bật.

Với D1 đã có dữ liệu, làm theo [hướng dẫn cập nhật Worker](worker/README.md#cập-nhật-bảng-quản-lý-lệnh) trước khi lưu trạng thái.

## Xem cài đặt server

Chủ bot và thành viên có role quản trị bot dùng `/config view` để mở bảng riêng. Với `!config view` (thay `!` bằng tiền tố hiện tại), bấm **Xem cài đặt** trong kênh. Bot kiểm tra lại quyền khi mở bảng và mỗi lần đổi nhóm. Lệnh chỉ dùng trong server.

Menu gồm cài đặt chung và phân quyền, kênh và thông báo, tu vi, đột phá, kinh tế và mini-game. Bảng chỉ dùng để xem. Mỗi danh sách role quản trị, loại trừ hoặc hệ số XP hiển thị tối đa 20 mục và số mục còn lại.

## Thiết lập lần đầu trong server (dành cho `OWNER_ID`)
1. Cấp role quản trị bot (nếu có): `/admin role-add role:@QuanTri`
2. Đặt kênh log lỗi & kênh Thiên Đạo: `/config logchannel`, `/config thiendao`
3. Tạo các đại cảnh giới theo thứ tự từ thấp lên cao:
   - Ví dụ: `/canhgioi them ten:"Luyện Khí" thu_tu:1 role:@LuyệnKhí so_tieu_canh:9`
   - Ví dụ: `/canhgioi them ten:"Trúc Cơ" thu_tu:2 role:@TrúcCơ so_tieu_canh:4 chi_phi:500 ti_le:0.65`
   - Kiểm tra khoảng level tự động: `/canhgioi danhsach`
4. Cấu hình vật phẩm tại Tàng Bảo Các: `/quanlyshop them-role|them-danduoc|them-suutam`
5. Tạo bảng tự chọn role (nếu cần): `/bangrole tao` → `them-role` → `dang`

## Sao lưu & khôi phục SQLite
- Tạo sao lưu thủ công: `/backup` (chỉ `OWNER_ID`).
- Sao lưu tự động: mỗi 24 giờ, lưu tại `data/backups/bot-YYYYMMDD-HHmmss.db`.
- Khôi phục: dừng bot → copy file backup mong muốn đè lên `data/bot.db` (xóa `bot.db-wal` và `bot.db-shm` nếu còn) → khởi động lại bot.

## Kiểm tra chất lượng

Kiểm thử tích hợp dùng `node:sqlite` trên Node.js 22.13+ và tạo cơ sở dữ liệu tạm riêng.
```powershell
npm.cmd run build   # Biên dịch TypeScript (strict)
npm.cmd run lint    # Kiểm tra ESLint
npm.cmd test        # Chạy Vitest (gồm mô phỏng RTP 200k lượt/game)
```
