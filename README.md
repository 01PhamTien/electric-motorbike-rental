# VoltGo — Hệ thống cho thuê xe máy điện

Nền tảng quản lý và cho thuê xe máy điện với ứng dụng Android cho khách hàng, website quản trị cho Admin/Staff và một Backend dùng chung. Dự án phục vụ đồ án, phát triển và kiểm thử nghiệp vụ với SQL Server.

**Website demo:** https://volgo.gt.tc (InfinityFree). API và SQL Server chạy trên máy chủ Windows của nhóm, công khai API qua ngrok HTTPS. Chủ dự án đã xác nhận đăng nhập, nghiệp vụ và SePay trên website; APK độc lập cần kiểm thử riêng trên Android thật.

[GitHub Actions — kiểm tra CI](https://github.com/01PhamTien/electric-motorbike-rental/actions)

## Mục lục

- [Kiến trúc và công nghệ](#kiến-trúc-và-công-nghệ)
- [Chức năng theo vai trò](#chức-năng-theo-vai-trò)
- [Yêu cầu và cài đặt](#1-yêu-cầu-và-cài-đặt)
- [Backend và SQL Server](#2-backend-và-sql-server)
- [Website](#3-website)
- [Ứng dụng Android](#4-ứng-dụng-android)
- [Deploy InfinityFree, ngrok và SePay](#5-deploy-infinityfree-ngrok-và-sepay)
- [Kịch bản demo](#6-kịch-bản-demo)
- [Xử lý lỗi](#7-xử-lý-lỗi-thường-gặp)
- [Kiểm thử và phát hành](#8-kiểm-thử-và-phát-hành)
- [Tài liệu và giới hạn](#9-tài-liệu-và-giới-hạn)

## Kiến trúc và công nghệ

```mermaid
flowchart LR
  M["Android · Customer"] --> T["ngrok HTTPS · API cố định"]
  W["InfinityFree · volgo.gt.tc"] --> T
  T --> API["NestJS REST API · Windows :3000"]
  API --> DB[("Microsoft SQL Server")]
  M --> R["OSRM · OpenStreetMap"]
  M --> S["SePay Checkout"]
  W --> S
  S --> T
  API --> N["Expo Push Service"]
  N -. "Native build đã cấu hình FCM" .-> M
```

| Thành phần | Công nghệ |
| --- | --- |
| Website | React 18, TypeScript, Vite, Tailwind CSS, React Router, MapLibre GL |
| Mobile | React Native 0.81, Expo SDK 54, React 19, TypeScript, react-native-maps, WebView, SecureStore |
| Backend | NestJS 10, TypeORM, JWT, phân quyền theo vai trò, REST API |
| Database | Microsoft SQL Server, migration TypeORM |
| Thanh toán | SePay Payment Gateway, IPN, tiền mặt/chuyển khoản do nhân viên đối soát |
| Bản đồ mobile | MapLibre GL JS / OpenFreeMap trong WebView, GPS, OSRM/OpenStreetMap để tính tuyến |
| Kiểm thử | Node test runner, SQL Server integration, GitHub Actions, Expo export/Android Gradle |

```text
electric-motorbike-rental/
├── backend/             # API, nghiệp vụ, migration, seed, kiểm thử
├── frontend/            # Website Customer / Staff / Admin
├── mobile/              # Ứng dụng Android Customer
├── docs/                # Hướng dẫn SQL Server, SePay, kiểm thử
├── .github/workflows/   # CI
└── README.md
```

## Chức năng theo vai trò

| Phân hệ | Customer | Staff | Admin |
| --- | --- | --- | --- |
| Tài khoản | Đăng ký, hồ sơ, đổi mật khẩu | Hồ sơ, lịch trực | Quản lý khách hàng, nhân viên, phân ca |
| Xe và trạm | Tìm xe, xem ảnh/thông số/giá, bản đồ, chỉ đường nội bộ | Theo dõi xe tại trạm | Quản lý xe, dòng xe, ảnh, trạm |
| Thuê xe | Chọn trạm/xe/thời gian, voucher, đặt/hủy, theo dõi và đánh giá | Xác nhận, điều chỉnh lịch, bàn giao, nhận trả, No-show | Giám sát và xử lý nghiệp vụ |
| Thanh toán | Tiền mặt, chuyển khoản, SePay gộp thuê + cọc, xem giao dịch | Ghi nhận thanh toán, phụ phí, khấu trừ, hoàn cọc | Quản lý và đối soát theo quyền |
| Pin và sự cố | Giữ/hủy lượt đổi pin, báo cáo sự cố | Kho pin, đổi pin thực tế, xử lý sự cố | Điều phối toàn hệ thống |
| Vận hành | Thông báo trạng thái đơn | Nhận/bàn giao ca, điều chuyển xe, bảo dưỡng, chi phí | Dashboard, báo cáo, phân ca, nhật ký |
| Thông báo | Danh sách gọn, lọc chưa đọc, xem chi tiết | Danh sách gọn và số đỏ công việc | Danh sách gọn và số đỏ công việc |

### Giao diện và đồng bộ

- Android: giao diện nhỏ gọn, màu theo nghiệp vụ, ảnh xe có fallback, lọc xe theo trạm, chuyến thuê hiện tại và thông báo hai dòng. Tự đồng bộ dữ liệu khoảng 12 giây khi app ở foreground; làm mới khi quay lại ứng dụng.
- Admin/Staff: dashboard gọn, menu nhiều màu, tách trang yêu cầu đặt xe, bàn giao, nhận trả, danh sách đơn, lịch xe; Staff có trang nhận/bàn giao ca riêng. Tìm kiếm đơn theo mã, khách, xe và trạm.
- Website tự đồng bộ khoảng 15 giây ở các màn hình hỗ trợ (dashboard Admin, thông báo, đơn thuê, thanh toán, bảo dưỡng, điều chuyển, sự cố, đổi pin). Badge cập nhật sau thao tác thành công và định kỳ. Không phải tất cả trang đều tự cập nhật.
- Số đếm công việc dựa trên phạm vi quyền và dữ liệu API hiện có; danh sách đơn vận hành và thông báo giới hạn 100 bản ghi gần nhất. Số chưa đọc thông báo lấy từ API đếm riêng.
- Hoàn cọc là ghi nhận sau khi nhân viên đã chi trả thực tế, không tự chuyển khoản. Thanh toán SePay chỉ được xác nhận qua IPN hợp lệ, không dựa trên màn hình success.

### Các trang nội bộ chính

| Trang | Đường dẫn |
| --- | --- |
| Dashboard Admin | `/admin` |
| Báo cáo | `/admin/dashboard` |
| Tổng quan vận hành | `/operations` |
| Đơn chờ xác nhận | `/operations/requests` |
| Chờ bàn giao | `/operations/pickups` |
| Đang thuê và nhận trả | `/operations/returns` |
| Tất cả đơn | `/operations/bookings` |
| Lịch xe/bảo dưỡng | `/operations/calendar` |
| Nhận/bàn giao ca (Staff) | `/operations/shift` |
| Đổi pin | `/battery-swap/requests` |
| Thông báo | `/notifications` |

## 1. Yêu cầu và cài đặt

- Windows + PowerShell, Git, Node.js 22 LTS (môi trường CI), npm.
- SQL Server 2019/2022, SSMS, SQL Server Authentication, TCP/IP đã bật.
- Điện thoại Android và Expo Go tương thích SDK 54; Android Studio/JDK 17 nếu build native local.
- Internet cho SePay, định tuyến OSRM, Expo/EAS. ngrok cho triển khai demo công khai; Cloudflare Quick Tunnel là phương án dự phòng.

Tải mới:

```powershell
git clone https://github.com/01PhamTien/electric-motorbike-rental.git
cd electric-motorbike-rental
```

Cập nhật bản đã tải (đứng ở thư mục gốc, kiểm tra/lưu thay đổi local trước):

```powershell
git status
git switch main
git pull --ff-only origin main
```

Ví dụ đường dẫn trên Windows: `D:\electric-motorbike-rental`. Thay bằng đường dẫn thực tế trên máy.

## 2. Backend và SQL Server

### Cài dependency và cấu hình

```powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
```

Không ghi đè `.env` đang hoạt động. Chỉnh các giá trị theo SQL Server của máy:

```dotenv
PORT=3000
FRONTEND_URL=http://localhost:5173
DB_TYPE=mssql
DB_HOST=127.0.0.1
DB_PORT=1433
DB_USERNAME=voltgo_app
DB_PASSWORD=your-local-password
DB_DATABASE=VoltGoDB
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true
DB_SYNCHRONIZE=false
JWT_SECRET=replace-with-a-unique-local-secret
TZ=Asia/Ho_Chi_Minh
```

Tạo database trống và cấp quyền cho tài khoản SQL Server trước khi chạy migration. Cổng 1433 chỉ là ví dụ, dùng cổng thực tế.

### Database mới

```powershell
npm run migration:show
npm run migration:run:mssql
npm run migration:check:mssql
npm run seed
```

Có thể dùng `npm run seed:rich-demo` để tạo dữ liệu tổng hợp phục vụ demo; đọc [hướng dẫn rich demo](docs/RICH-DEMO-DATA.md) trước. Không chạy seed trong Production.

### Database đã sử dụng

Sao lưu database, kiểm tra migration và chỉ chạy migration còn pending. Không seed lại tùy tiện (seed có thể đặt lại mật khẩu Admin demo). Nếu database cũ không có lịch sử migration, đọc [DATABASE-MIGRATIONS.md](docs/DATABASE-MIGRATIONS.md). Công cụ baseline cũ bị vô hiệu hóa; preflight chỉ đọc, không tự sửa schema.

### Khởi động Backend — PowerShell 1

```powershell
cd D:\electric-motorbike-rental\backend
npm run start:dev
```

- API: `http://localhost:3000/api`.
- Swagger: `http://localhost:3000/api/docs` nếu bật.
- Giữ cửa sổ Backend mở trong suốt quá trình demo.

## 3. Website

### PowerShell 2

```powershell
cd D:\electric-motorbike-rental\frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm run dev
```

`frontend/.env` cho demo local:

```dotenv
VITE_API_URL=http://localhost:3000/api
```

Mở [http://localhost:5173](http://localhost:5173) (hoặc URL Vite in ra). Website hỗ trợ cả ba vai trò; Admin/Staff dùng menu riêng. Dữ liệu dùng chung với app.

### Tài khoản demo

Seed cơ bản tạo tài khoản Admin và Staff có email `admin@evrental.local` và `staff@evrental.local`. Mật khẩu demo mặc định được định nghĩa trong [seed.ts](backend/src/database/seed.ts); chỉ dùng trên database local. Nếu mật khẩu đã thay đổi, dùng thông tin hiện tại, không seed lại chỉ để đăng nhập. Customer đăng ký từ app hoặc website. Phân công Staff đúng trạm để nhìn thấy đơn cần xử lý.

## 4. Ứng dụng Android

### PowerShell 3

```powershell
cd D:\electric-motorbike-rental\mobile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npx expo start --lan -c
```

Cài Expo Go tương thích SDK 54 từ [expo.dev/go](https://expo.dev/go), kết nối cùng Wi-Fi và quét QR Metro. Không cần cài lại APK sau mỗi thay đổi JavaScript khi dùng Expo Go.

| Môi trường | API URL ví dụ |
| --- | --- |
| Android Emulator | `http://10.0.2.2:3000/api` |
| Điện thoại cùng Wi-Fi | `http://192.168.1.3:3000/api` |
| Điện thoại ngoài LAN | `https://recant-factsheet-fragility.ngrok-free.dev/api` (API demo hiện tại) |

IP LAN chỉ là ví dụ. Chạy `ipconfig` trên máy tính để lấy IPv4 thật. Nhập URL vào **Cấu hình máy chủ** trên màn hình đăng nhập app hoặc `EXPO_PUBLIC_API_URL` trong `mobile/.env`. Giá trị lưu trong SecureStore được ưu tiên khi đã cấu hình; đăng xuất trước khi đổi máy chủ. Không dùng localhost trên điện thoại. Cho phép kết nối LAN tới cổng 3000 và Metro 8081 trong firewall phù hợp; không tắt toàn bộ firewall.

Bản đồ: chọn trạm, chọn đi bộ/ô tô, bấm Chỉ đường để hiển thị tuyến, quãng đường, thời gian dự kiến và các bước. Đây không phải dẫn đường trực tiếp theo GPS hoặc định tuyến xe máy. Dịch vụ demo OSRM nhận tọa độ khi người dùng yêu cầu; không gửi tài khoản.

Thông báo trong app hoạt động trên Expo Go. Push notification Android cần native/development build, EAS project ID, FCM v1 và migration push-device. Xem [mobile/README.md](mobile/README.md) để cấu hình bản native, bản đồ OpenFreeMap và APK/AAB.

## 5. Deploy InfinityFree, ngrok và SePay

### Kiến trúc triển khai demo

| Thành phần | Địa chỉ / nơi chạy |
| --- | --- |
| Website Customer / Admin / Staff | https://volgo.gt.tc — InfinityFree, thư mục htdocs |
| API NestJS | Máy Windows, cổng 3000; HTTPS công khai qua ngrok |
| SQL Server | Máy Windows hiện tại, không công khai cổng database |
| Android | API HTTPS ngrok, cùng dữ liệu với website |
| SePay IPN | URL HTTPS ngrok + /api/payments/sepay/ipn |

InfinityFree chỉ lưu trữ frontend tĩnh, không chạy NestJS hay SQL Server. Máy Windows, SQL Server, Backend và ngrok phải hoạt động; khi tắt máy hoặc mất mạng, website vẫn có thể tải giao diện nhưng API/SePay không hoạt động. Đây không phải hosting Backend/DB 24/7.

### 5.1. Cài ngrok và chạy Tunnel

Đăng ký tại https://dashboard.ngrok.com/signup và cài theo https://ngrok.com/download/windows. Trong PowerShell:

```powershell
winget install ngrok -s msstore
ngrok config add-authtoken YOUR_TOKEN
ngrok http 3000
```

Thay YOUR_TOKEN bằng token cá nhân (không chia sẻ). Nếu winget không có gói, dùng bản tải Windows chính thức. Lấy HTTPS Forwarding thật từ ngrok. Gói Free có dev domain gắn với tài khoản; xác nhận địa chỉ không đổi khi chạy lại. Ví dụ trong tài liệu không phải URL API thật. Có thể dùng `ngrok http --url=https://your-domain.ngrok-free.dev 3000` với domain được cấp.

### 5.2. Cấu hình ba ứng dụng

Giữ nguyên thông tin SQL Server và bí mật đang hoạt động trong backend/.env. Chỉ chỉnh các giá trị liên quan triển khai:

```dotenv
FRONTEND_URL=https://volgo.gt.tc
SEPAY_PUBLIC_URL=https://your-domain.ngrok-free.dev
SEPAY_ENV=sandbox
```

frontend/.env:

```dotenv
VITE_API_URL=https://your-domain.ngrok-free.dev/api
```

mobile/.env:

```dotenv
EXPO_PUBLIC_API_URL=https://your-domain.ngrok-free.dev/api
```

Thay toàn bộ hostname ví dụ bằng URL HTTPS ngrok thực tế; không thêm /api vào SEPAY_PUBLIC_URL. Không commit file .env. Địa chỉ API là cấu hình công khai, không chứa token/mật khẩu.

Bản main đã có bản sửa CORS cho http://localhost:5173, https://volgo.gt.tc và http://volgo.gt.tc, cùng các header Content-Type, Authorization, ngrok-skip-browser-warning. Axios web gửi header ngrok-skip-browser-warning. Nếu đổi domain, cập nhật allowlist trong backend/src/main.ts; FRONTEND_URL vẫn dùng cho chuyển hướng thanh toán. Chỉ dùng HTTPS khi truy cập hệ thống công khai. Không dùng wildcard CORS cùng credentials.

### 5.3. Chạy hệ thống

PowerShell 1:

```powershell
cd D:\electric-motorbike-rental\backend
npm run start:dev
```

PowerShell 2:

```powershell
ngrok http 3000
```

SQL Server phải đang chạy. Không cần mở Cloudflare song song. Có thể kiểm tra API bằng PowerShell (đổi domain thật):

```powershell
Invoke-RestMethod -Uri 'https://your-domain.ngrok-free.dev/api/vehicles' -Headers @{'ngrok-skip-browser-warning'='true'}
```

Không cần npm run dev hay Metro khi chỉ dùng website đã deploy hoặc APK standalone.

### 5.4. Build và upload Frontend

```powershell
cd D:\electric-motorbike-rental\frontend
npm ci
npm run build
explorer .\dist
```

Tạo .htaccess trong dist nếu chưa có (lệnh PowerShell, chạy sau build):

```powershell
@'
DirectoryIndex index.html
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
'@ | Set-Content -Encoding ascii .\dist\.htaccess
```

1. Mở https://dash.infinityfree.com/, chọn hosting volgo.gt.tc → File Manager → htdocs.
2. Xóa trang mặc định index2.html nếu có; giữ các cấu hình hosting cần thiết.
3. Upload **nội dung** dist (assets/, index.html, .htaccess, ảnh và các file khác nếu có), không upload nguyên thư mục dist, backend, node_modules hoặc .env. Khi cập nhật, upload assets mới trước index.html.
4. Kiểm tra HTTPS https://volgo.gt.tc, nhấn Ctrl + F5; đăng nhập và tải lại một trang con để kiểm tra React Router.
5. Nếu thay đổi code frontend hoặc API URL, build và upload lại. Khi chỉ khởi động lại ngrok với cùng domain không cần build lại.

### 5.5. SePay Sandbox

backend/.env (giữ khóa hiện có, không commit):

```dotenv
SEPAY_ENV=sandbox
SEPAY_PUBLIC_URL=https://your-domain.ngrok-free.dev
SEPAY_MERCHANT_ID_SANDBOX=
SEPAY_SECRET_KEY_SANDBOX=
SEPAY_IPN_SECRET_SANDBOX=
```

Trên https://my.sepay.vn/, cấu hình IPN đúng môi trường:

| Cấu hình | Giá trị |
| --- | --- |
| IPN URL | https://your-domain.ngrok-free.dev/api/payments/sepay/ipn |
| Auth Type | SECRET_KEY |
| Secret | Trùng SEPAY_IPN_SECRET_SANDBOX |
| Method | POST |

Khởi động lại Backend sau khi sửa env. Checkout purpose BOOKING thu phần thuê + cọc còn thiếu; Backend xác nhận IPN hợp lệ, không dựa trên redirect success. Sandbox không chuyển tiền thật. Production dùng bộ khóa riêng và cần kiểm thử riêng; không thanh toán lại tùy tiện khi chưa đối soát IPN. Xem [Sandbox](docs/SEPAY-SANDBOX.md) và [Production](docs/SEPAY-PRODUCTION.md).

### 5.6. Kiểm tra lỗi truy cập

- Ngrok inspection: http://127.0.0.1:4040. Login POST 201 chỉ xác nhận cấp token; GET /api/users/me phải trả JSON 200 để Frontend nhận quyền tài khoản. OPTIONS 204 mà không có GET: kiểm tra F12 → Network/Console, origin và CORS headers.
- Nếu API trả HTML thay JSON: kiểm tra ngrok warning header; nếu gọi localhost từ website: kiểm tra VITE_API_URL rồi build/upload lại.
- Nếu 502 hoặc không kết nối: kiểm tra SQL Server, NestJS, ngrok và URL Forwarding.
- Nếu tải lại trang con 404: kiểm tra .htaccess nằm cùng index.html ở htdocs.
- Không công khai mật khẩu demo mặc định, JWT secret, IPN secret hoặc SQL Server. Tắt Swagger công khai khi không cần. Ngrok Free có hạn mức HTTP request và dữ liệu; polling làm tiêu hao hạn mức, theo dõi tại Dashboard và https://ngrok.com/docs/pricing-limits.

### 5.7. Cloudflare Quick Tunnel (phương án dự phòng cũ)

Cài theo https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ rồi chạy:

```powershell
cloudflared tunnel --url http://localhost:3000
```

Log từng ghi nhận trong quá trình phát triển:

```text
2026-11-16T21:42:43Z INF Registered tunnel connection connIndex=0 connection=aaf844d4-788a-48c3-847b-a308d1f6b943 event=0 ip=2606:4700:a0::10 location=hkg09 protocol=quic
```

Đây là log kết nối QUIC, không phải URL hoặc bằng chứng nhận IPN. Quick Tunnel đổi URL khi tạo lại: cập nhật SEPAY_PUBLIC_URL, IPN dashboard, VITE_API_URL, build/upload web lại, đổi API mobile nếu dùng Tunnel và restart Backend. Không cần làm các bước này nếu ngrok vẫn giữ cùng URL.

## 6. Kịch bản demo

| Bước | Vai trò | Thao tác |
| --- | --- | --- |
| 1 | Admin | Đăng nhập, kiểm tra trạm, dòng xe, ảnh và xe sẵn sàng |
| 2 | Admin | Phân công Staff đúng trạm, kiểm tra pin và voucher |
| 3 | Staff | Đăng nhập, nhận ca |
| 4 | Customer Android | Đăng ký/đăng nhập, tìm trạm, GPS và chỉ đường |
| 5 | Customer | Chọn xe, thời gian thuê, voucher, kiểm tra tiền thuê/cọc và xác nhận |
| 6 | Staff | Mở Yêu cầu đặt xe, kiểm tra đơn mới và xác nhận |
| 7 | Customer / Staff | Thanh toán tiền mặt tại trạm hoặc SePay Sandbox; kiểm tra số tiền đã thu trên cả hai giao diện |
| 8 | Staff | Bàn giao xe, ghi pin, ODO, checklist và tình trạng xe |
| 9 | Customer | Kiểm tra trạng thái đang thuê và thông báo tự cập nhật |
| 10 | Customer / Staff | Giữ lượt đổi pin, xác nhận đổi pin thực tế tại trạm |
| 11 | Customer / Staff | Gửi và xử lý báo cáo sự cố nếu cần |
| 12 | Staff | Nhận trả xe, ghi tình trạng, phụ phí/khấu trừ nếu có |
| 13 | Staff | Vào thanh toán, ghi nhận hoàn cọc sau khi đã chi trả |
| 14 | Customer | Kiểm tra hoàn thành, đánh giá xe, thông báo và lịch sử giao dịch |
| 15 | Admin / Staff | Kiểm tra số đỏ, dashboard, báo cáo, kết thúc ca |

Nên test luồng tiền mặt trước để cô lập nghiệp vụ khỏi dịch vụ bên ngoài, sau đó test SePay Sandbox. Trạng thái thực tế phụ thuộc điều kiện Backend, thời hạn giữ chỗ và quyền của người dùng.

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Kiểm tra |
| --- | --- |
| App không kết nối Backend | Backend/ngrok đang chạy, API HTTPS có /api; nếu dùng LAN kiểm tra IP thật, Wi-Fi và firewall |
| Expo Go không mở app | SDK 54 tương thích, Metro 8081, cùng mạng, quét lại QR, `npx expo start --lan -c` |
| APK debug báo Unable to load script | APK assembleDebug của CI không phải bản standalone; dùng artifact voltgo-android-standalone-demo-apk hoặc EAS preview APK |
| Expo Go không nhận push | Giới hạn SDK 53+; thông báo trong app vẫn hoạt động, push cần native build + FCM |
| Không hiển thị ảnh xe | Kiểm tra URL qua chính máy chủ API, file ảnh thực tế, tải lại ảnh trong Admin → Dòng xe nếu thiếu |
| Bản đồ trắng | Kiểm tra mạng và Android System WebView/WebGL; chọn Thử lại bản đồ hoặc dùng danh sách trạm |
| Không tìm được tuyến | Kiểm tra tọa độ trạm và mạng/dịch vụ OSRM; app không vẽ tuyến giả |
| SePay báo success nhưng đơn chưa ghi nhận | Kiểm tra Tunnel mới, URL IPN, secret, môi trường Sandbox/Production, log Backend và lịch sử IPN; không thanh toán lại tùy tiện |
| Staff không thấy đơn | Kiểm tra trạm được phân quyền, trạng thái đơn và dữ liệu API |
| Invalid column name | Sao lưu, kiểm tra migration và schema; không xóa DB hoặc bật synchronize để chữa lỗi |
| Dữ liệu tiếng Việt thành ? | Dữ liệu varchar cũ có thể mất ký tự; migration NVARCHAR không khôi phục nội dung đã mất |

## 8. Kiểm thử và phát hành

Chạy từng nhóm lệnh từ thư mục tương ứng:

```powershell
# backend/
npm run build
npm test

# frontend/
npm run build

# mobile/
npm run typecheck
npx expo install --check
npx expo export --platform android
```

`npm run test:mssql` chỉ chạy với database kiểm thử riêng có tên kết thúc bằng `_test`, cấu hình đúng theo tài liệu. Không dùng database demo/Production.

CI: build/typecheck, SQL Server integration, mobile typecheck/export/prebuild/assembleDebug. Kết quả PR #100 và #101 đã đạt trước khi merge. Kiểm thử CI không thay thế kiểm thử trình duyệt, GPS, ảnh thật, thanh toán và push trên điện thoại thật.

APK demo có thể tải từ [Mobile Android validation](https://github.com/01PhamTien/electric-motorbike-rental/actions/workflows/mobile.yml): chọn run thành công mới nhất trên main → artifact voltgo-android-standalone-demo-apk → voltgo-demo.apk. API mặc định là https://recant-factsheet-fragility.ngrok-free.dev/api; vẫn có thể đổi trong app. Bản này không cần Google Maps key, Expo Go hoặc Metro. Dùng khóa ký thử nghiệm, không phát hành production.

Build APK ký riêng bằng EAS (cần tài khoản và cấu hình EAS):

```powershell
cd mobile
npx eas-cli login
npx eas-cli build:configure
# Thiết lập EXPO_PUBLIC_API_URL trong môi trường preview của EAS (URL ngrok thật).
npx eas-cli build --platform android --profile preview
```

Bản preview là APK internal distribution; production profile tạo AAB. Xem [hướng dẫn APK](mobile/README.md) để cấu hình API build, ký APK, build local và kiểm thử 4G. Không nhúng bí mật Backend vào APK. APK debug artifact trong Actions dùng cho phát triển, có thể yêu cầu Metro và không phải bản phát hành standalone.

## 9. Tài liệu và giới hạn

- [Android mobile](mobile/README.md)
- [SQL Server Windows](docs/SQLSERVER-EXPRESS-WINDOWS.md)
- [Migration](docs/DATABASE-MIGRATIONS.md)
- [Rich demo data](docs/RICH-DEMO-DATA.md)
- [SePay Sandbox](docs/SEPAY-SANDBOX.md)
- [SePay Production](docs/SEPAY-PRODUCTION.md)
- [Checklist kiểm thử đặt xe](docs/booking-regression-checklist.md)
- [PR #100 — Mobile và giao diện vận hành](https://github.com/01PhamTien/electric-motorbike-rental/pull/100)
- [PR #101 — Admin/Staff](https://github.com/01PhamTien/electric-motorbike-rental/pull/101)

**Giới hạn triển khai:** Đồ án dùng polling thay vì WebSocket realtime; API danh sách có giới hạn. OSRM mặc định chỉ phục vụ thử nghiệm nhẹ, chưa có dẫn đường giọng nói hay giao thông trực tiếp. Push native cần cấu hình thực; bản đồ dùng OpenFreeMap/CDN và cần Internet, không yêu cầu Google Maps key. Không tự chuyển khoản hoàn cọc. Không coi CI hoặc Sandbox là chứng nhận sẵn sàng Production.

**Bảo mật:** Không commit `.env`, JWT, mật khẩu SQL, SePay secret, FCM service account hoặc thông tin khách hàng. dùng HTTPS và bí mật riêng cho Production. ngrok và Quick Tunnel công khai Backend; chỉ sử dụng khi cần và tắt sau khi demo. Không sử dụng tài khoản demo trên hệ thống công khai lâu dài.
