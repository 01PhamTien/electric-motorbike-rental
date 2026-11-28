# VoltGo Android — bản nền tảng

Dùng chung NestJS API và SQL Server với website. Không chạy migration mới.

## Chạy thử
```powershell
cd mobile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm install
npx expo start
```
Android Emulator dùng http://10.0.2.2:3000/api. Điện thoại thật dùng IP LAN máy tính (cùng Wi-Fi, firewall cho phép) hoặc HTTPS Cloudflare Tunnel, thêm /api. Khởi động lại Metro sau khi đổi .env. Expo Go cần tương thích SDK 54; nếu không, dùng development build tương thích. HTTP local chỉ dùng phát triển; bản phát hành phải dùng HTTPS.

Bản đầu: đăng nhập/đăng ký Customer, lưu JWT bằng SecureStore, danh sách xe/trạm, chi tiết xe, đơn thuê và đăng xuất. Chưa có tạo đơn, thanh toán, GPS, đổi pin, APK phát hành. Không dùng dữ liệu giả khi API lỗi.
