# VoltGo Mobile — Android dành cho khách hàng

Ứng dụng React Native + Expo dùng chung NestJS API và SQL Server của VoltGo. Website ReactJS hiện tại tiếp tục phục vụ Admin/Staff; không tạo database riêng cho mobile.

## Chức năng đã tích hợp trong mã nguồn

- Đăng ký, đăng nhập Customer; JWT được lưu bằng Expo SecureStore.
- Trang chủ, danh sách xe/trạm và tìm kiếm xe.
- Bản đồ trạm, xin quyền GPS, sắp xếp trạm gần nhất và mở chỉ đường.
- Xem chi tiết xe, giá thuê và tiền cọc.
- Tạo đơn thuê, chọn trạm nhận và xe tại trạm, chọn thời gian, voucher và phương thức CASH / TRANSFER / SEPAY.
- Thanh toán SePay gộp tiền thuê + tiền cọc qua biểu mẫu POST trong WebView; xem tổng hợp giao dịch và lịch sử trạng thái.
- Hủy đơn theo quy tắc backend.
- Giữ/hủy lượt đổi pin cho đơn đang thuê.
- Gửi báo cáo sự cố kèm tọa độ khi người dùng cho phép.
- Đánh giá xe sau khi đơn hoàn thành.
- Hồ sơ, cập nhật số điện thoại, đổi mật khẩu.
- Trung tâm thông báo trong ứng dụng và push notification qua Expo Push Service.

Việc đổi pin vật lý vẫn do nhân viên thực hiện trên website; ứng dụng khách hàng chỉ tạo/huỷ lượt giữ pin. Tiền mặt và chuyển khoản được nhân viên ghi nhận/đối soát; ứng dụng không tự giả lập xác nhận thanh toán.

## Yêu cầu

- Node.js 20+ và npm.
- Android Studio + Android SDK hoặc điện thoại Android thật.
- Backend VoltGo đang chạy và SQL Server đã được migrate.
- Google Maps Android API key để hiển thị bản đồ Google trong bản build native (danh sách trạm và mở chỉ đường vẫn có thể dùng nếu chưa cấu hình bản đồ).
- EAS account/project để tạo APK và bật Expo push notifications.

## 1. Cài đặt

Tại PowerShell:

```powershell
cd D:\electric-motorbike-rental
git checkout main
git pull origin main
cd mobile
npm install
```

Nếu đang làm trên nhánh phát triển chưa merge, checkout nhánh tương ứng thay vì main.

## 2. Cấu hình API

Tạo file local:

```powershell
Copy-Item .env.example .env
```

Sửa `.env`:

- Android Emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/api`
- Điện thoại thật: dùng IP LAN của máy chạy backend, ví dụ `http://192.168.1.10:3000/api`; điện thoại và máy tính phải cùng mạng Wi-Fi, Windows Firewall phải cho phép cổng backend.
- Truy cập qua Internet: dùng HTTPS Cloudflare Tunnel hiện tại, ví dụ `https://ten-tunnel.trycloudflare.com/api`.
- Có thể thay đổi địa chỉ API trong mục Cấu hình máy chủ trên màn hình đăng nhập; địa chỉ được lưu trong SecureStore. Để tránh gửi phiên đăng nhập tới máy chủ khác, cần đăng xuất trước khi đổi máy chủ. Máy chủ ngoài mạng nội bộ bắt buộc dùng HTTPS.

Không dùng `localhost` trên điện thoại thật vì localhost lúc đó là chính điện thoại. Chỉ dùng HTTP local khi phát triển; build phát hành cần HTTPS.

Khởi động backend trước khi chạy app. Đảm bảo backend CORS cho phép origin của Expo nếu có cấu hình allowlist.

## 3. Google Maps

Tạo Android Maps SDK key trong Google Cloud Console, bật Maps SDK for Android và giới hạn key theo package `vn.voltgo.mobile`. Thiết lập biến môi trường `GOOGLE_MAPS_ANDROID_API_KEY` trước khi chạy/build. Không commit key vào GitHub. Nếu không có key, bản đồ có thể không hiển thị tiles; danh sách trạm và nút chỉ đường vẫn hoạt động.

### Chỉ đường trong app

- Vào **Bản đồ**, chọn marker hoặc trạm trong danh sách, chọn đi bộ/ô tô và bấm **Chỉ đường**. App xin vị trí hiện tại và gửi hai tọa độ tới dịch vụ định tuyến, sau đó vẽ tuyến đường thực, khoảng cách và thời gian dự kiến. Có thể mở các bước hướng dẫn và chạm một bước để xem vị trí.
- Dùng OSRM / OpenStreetMap qua máy chủ demo FOSSGIS mặc định, chỉ phù hợp thử nghiệm nhẹ: không gọi định tuyến định kỳ, giới hạn yêu cầu trên thiết bị, hiển thị ghi công và liên kết sửa bản đồ. Máy chủ có thể lưu nhật ký yêu cầu chứa tọa độ. Không gửi JWT, thông tin tài khoản hay lịch sử thuê cho dịch vụ. Xem https://routing.openstreetmap.de/about.html.
- Đây là xem trước tuyến và hướng dẫn từng bước, chưa có điều hướng giọng nói, tự tính lại theo GPS khi di chuyển, dữ liệu giao thông trực tiếp hay chế độ định tuyến riêng cho xe máy. Tuyến ô tô không được dùng để suy ra đường hợp lệ cho xe máy.
- Nếu cần triển khai thật, cấu hình dịch vụ OSRM được phép sử dụng / tự vận hành bằng `EXPO_PUBLIC_ROUTING_FOOT_URL` và `EXPO_PUBLIC_ROUTING_CAR_URL` (HTTPS, URL đầy đủ đến `/route/v1/<profile>`, không thêm tọa độ). Hai endpoint phải được chuẩn bị dữ liệu đúng profile. Không nhúng khóa bí mật vào biến EXPO_PUBLIC.
- Bản đồ nền vẫn là react-native-maps, bản APK riêng cần Google Maps Android SDK key hợp lệ. Không có GPS hoặc dịch vụ định tuyến lỗi thì hiện thông báo, không tạo đường giả.

## 4. Chạy trên Android

```powershell
npx expo start
```

- Nhấn `a` để mở Android Emulator.
- Hoặc quét QR bằng Expo Go tương thích SDK 54.
- Sau khi đổi `.env`, khởi động lại Expo với cache sạch: `npx expo start -c`.

Một số module native như Maps/WebView/Notifications cần development build tương thích; nếu Expo Go hiện lỗi native module, tạo development build bằng EAS.

## 5. Bật push notification và chuẩn bị APK

Cài EAS CLI và đăng nhập:

```powershell
npm install -g eas-cli
eas login
eas build:configure
```

Lệnh `eas build:configure` liên kết app với EAS project và ghi `extra.eas.projectId` vào Expo config. Sau khi có projectId, ứng dụng mới đăng ký được Expo Push Token. Để Android thực sự nhận push qua Expo, cần cấu hình Firebase Cloud Messaging (FCM v1) cho project và tải Google Service Account key lên EAS bằng `eas credentials` theo hướng dẫn Expo. Backend cần chạy migration push-device trên database và có Internet outbound tới `https://exp.host`. Migration đã có trong nhánh `main`.

Tạo APK cài thử:

```powershell
eas build --platform android --profile preview
```

Tạo bản phát hành Android App Bundle:

```powershell
eas build --platform android --profile production
```

File APK/AAB được EAS cung cấp sau khi build hoàn tất; repo không chứa sẵn APK. Cần kiểm thử trên thiết bị thật trước khi phát hành.

## 6. Migration backend cho push notification

Backend đã có migration tạo bảng lưu token thiết bị. Migration `AddExpoPushDevices1796169600000` đã nằm trong nhánh `main`. Trên database local, sao lưu database rồi tại thư mục backend:

```powershell
npm run migration:show
npm run migration:run:mssql
npm run migration:check:mssql
```

Chỉ chạy migration còn pending; không chạy seed lại. Migration mới: `AddExpoPushDevices1796169600000`.

Nếu chưa chạy migration này, các chức năng khác của mobile vẫn hoạt động, nhưng đăng ký push token sẽ trả lỗi. Trung tâm thông báo trong app vẫn đọc dữ liệu từ API hiện có.

## 7. Đồng bộ giao diện và ảnh xe

- Mobile tự tải dữ liệu qua API mỗi 12 giây khi đang mở ứng dụng, và kiểm tra lại khi quay về từ nền. Không cần bấm làm mới liên tục; vẫn có thể kéo để làm mới danh sách.
- Chi tiết đơn thuê tự cập nhật thanh toán, trạng thái, lịch sử và yêu cầu hỗ trợ. Khi đang ở cổng SePay, ứng dụng chỉ tự quay về chi tiết đơn nếu API xác nhận đã thu đủ tiền thuê và cọc; màn hình thành công của SePay không thay thế IPN.
- Thông báo trong ứng dụng tự cập nhật số chưa đọc, kể cả trên Expo Go. Thông báo đẩy Android yêu cầu bản native/development build và thông tin xác thực FCM/EAS; Expo Go SDK 54 không hỗ trợ remote push.
- Ảnh dòng xe đã upload từ Admin dùng đường dẫn `/api/vehicle-models/images/...` trên máy chủ API hiện tại. Các ảnh public cũ trong `frontend/public/images/vehicle-models` được backend phục vụ khi chạy trong cấu trúc repo đầy đủ. URL ảnh ngoài cần truy cập được trên điện thoại. Nếu ảnh gốc không tồn tại hoặc không tải được, app thử ảnh tiếp theo rồi hiển thị ảnh dự phòng.
- Không đưa ảnh từ máy cá nhân hoặc đường dẫn đĩa cứng vào trường URL. Tải lại ảnh ở Admin → Dòng xe nếu file vật lý cũ đã bị mất.

## 8. Kiểm tra mã nguồn

```powershell
npm run typecheck
npx expo export --platform android
```

CI thực hiện typecheck và Android bundle. CI không thay thế kiểm thử GPS, Maps key, SePay Sandbox/IPN, quyền thông báo và cài APK trên thiết bị Android thật.

## Lưu ý

- Chỉ đăng nhập tài khoản CUSTOMER; ADMIN/STAFF tiếp tục quản lý trên website.
- Không ghi token JWT, mật khẩu, SePay secret hoặc Google Maps key vào log/repository.
- SePay chỉ xác nhận thanh toán khi backend nhận IPN hợp lệ; việc quay lại từ cổng thanh toán không tự chứng minh đã thu tiền.
- Ứng dụng không tự thực hiện chuyển khoản hoàn cọc.
