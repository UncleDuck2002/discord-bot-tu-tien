# Bot Discord Đa Chức Năng (1 Server)

Bot Discord viết bằng **TypeScript + discord.js v14 + SQLite (Prisma)**, khóa chặt vào duy nhất một server cụ thể.

## Tính năng hiện tại (Giai đoạn 1)
- **Khóa 1 server**: chỉ đăng ký slash commands cho `GUILD_ID`, tự động rời mọi server khác.
- **DM chọn lọc**: bot gửi nhắc nhở qua DM; người dùng gọi được các lệnh đánh dấu `dmAllowed` (`remind`, `ping`, `help`, sau này thêm `rank`, `balance`) nếu là thành viên của server.
- **Lệnh hợp nhất**: mỗi lệnh viết 1 lần, dùng được cả **slash command (`/`)** lẫn **prefix command (`!`, đổi qua `/config prefix`)**.
- **Quyền admin chặt chẽ**: CHỈ `OWNER_ID` và các role được `OWNER_ID` thêm qua `/admin role-add` mới có quyền admin bot. Chủ server hay quyền `Administrator` / `Manage Guild` không tự động có quyền.
- **Cấu hình runtime**: `/config view|prefix|logchannel|currency`.
- **Tiện ích**: `/ping`, `/help`, `/userinfo`, `/serverinfo`, `/avatar`, `/roleinfo`.
- **Nhắc nhở (`/remind`)**: thời gian tự nhiên (`10m`, `2h30m`, `1d`, `20:00`, `31/12 20:00`, `31/12/2026 20:00`), hỗ trợ lặp lại, lưu DB, gửi DM (fallback về kênh nếu DM bị chặn).
- **Bình chọn (`/poll`)**: 2–10 lựa chọn bằng nút bấm, ẩn danh/công khai, thanh %, hẹn giờ tự đóng, lưu DB.

> Các giai đoạn tiếp theo sẽ bổ sung: Level/XP (chat + voice + rank card canvas), Kinh tế & Shop, Mini-game, Role panel, Docker & backup tự động.

## Yêu cầu
- Node.js `>= 20`
- Tài khoản Discord và một server bạn có quyền mời bot

## Thiết lập Discord Developer Portal
1. Truy cập https://discord.com/developers/applications và tạo **New Application**.
2. Vào mục **Bot**:
   - Tạo bot và sao chép **Token** (`DISCORD_TOKEN`).
   - Bật **Privileged Gateway Intents**:
     - **Server Members Intent** (bắt buộc để kiểm tra thành viên/role và dùng lệnh DM).
     - **Message Content Intent** (bắt buộc để dùng prefix command `!` và XP chat).
3. Vào mục **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`.
   - Bot Permissions khuyến nghị: `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History`, `Manage Roles`, `Use External Emojis`, `View Channels`.
   - Mở URL được tạo để mời bot vào đúng server của bạn.
4. Bật **Developer Mode** trong Discord (Cài đặt → Nâng cao) để copy:
   - `CLIENT_ID` (Application ID)
   - `GUILD_ID` (ID của server)
   - `OWNER_ID` (ID tài khoản Discord của bạn)

## Cài đặt & chạy
```powershell
# 1. Cài dependencies
npm.cmd install

# 2. Tạo file .env từ mẫu và điền thông tin
Copy-Item .env.example .env

# 3. Chạy migration tạo file SQLite (data/bot.db)
npx.cmd prisma migrate dev

# 4. (Tùy chọn) Đăng ký slash commands ngay lập tức
npm.cmd run deploy

# 5. Chạy chế độ dev
npm.cmd run dev
```

> Lưu ý: Bot sẽ tự đăng ký lại slash commands lên `GUILD_ID` mỗi lần khởi động.

## Kiểm tra & Build
```powershell
npm.cmd run build   # Biên dịch TypeScript
npm.cmd run lint    # Kiểm tra ESLint
npm.cmd test        # Chạy unit tests (Vitest)
npm.cmd run start   # Chạy bản build (dist/index.js)
```
