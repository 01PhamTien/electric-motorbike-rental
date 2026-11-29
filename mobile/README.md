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

- Node.js 22 LTS (môi trường CI) và npm.
- Android Studio + Android SDK hoặc điện thoại Android thật.
- Backend VoltGo đang chạy và SQL Server đã được migrate.
- Bản đồ MapLibre GL JS / OpenFreeMap trong WebView, không cần Google Maps Android API key. Cần Internet và Android System WebView hỗ trợ WebGL.
- EAS account/project để tạo APK và bật Expo push notifications.

## 1. Cài đặt

Tại PowerShell:

```powershell
cd D:\electric-motorbike-rental
git status
git switch main
git pull --ff-only origin main
cd mobile
npm ci
```

Nếu đang làm trên nhánh phát triển chưa merge, checkout nhánh tương ứng thay vì main.

## 2. Cấu hình API

Tạo file local:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Sửa `.env`:

- Android Emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/api`
- Điện thoại thật: dùng IP LAN của máy chạy backend, ví dụ `http://192.168.1.10:3000/api`; điện thoại và máy tính phải cùng mạng Wi-Fi, Windows Firewall phải cho phép cổng backend.
- Truy cập qua Internet (deploy hiện tại): dùng URL HTTPS ngrok cố định, ví dụ `https://recant-factsheet-fragility.ngrok-free.dev/api`. Thay domain thật. Cloudflare Quick Tunnel chỉ là phương án dự phòng.
- Có thể thay đổi địa chỉ API trong mục Cấu hình máy chủ trên màn hình đăng nhập; địa chỉ được lưu trong SecureStore. Để tránh gửi phiên đăng nhập tới máy chủ khác, cần đăng xuất trước khi đổi máy chủ. Máy chủ ngoài mạng nội bộ bắt buộc dùng HTTPS.

Không dùng `localhost` trên điện thoại thật vì localhost lúc đó là chính điện thoại. Chỉ dùng HTTP local khi phát triển; build phát hành cần HTTPS.

Khởi động backend trước khi chạy app. Native app không chịu CORS trình duyệt; kiểm tra địa chỉ API, mạng LAN và firewall. Expo Go và Metro phải kết nối được với nhau, kể cả khi API dùng Tunnel.

## 3. Bản đồ OpenFreeMap — không cần Google Maps key

Bản APK cũ dùng Google Maps native và có thể văng khi thiếu API key. Bản sửa dùng MapLibre GL JS phiên bản cố định 5.6.0 trong WebView, style Liberty của OpenFreeMap. Không khởi tạo Google Maps native; không cần Google Cloud hay Maps key. Thư viện bản đồ được tải qua CDN HTTPS, dữ liệu nền từ OpenFreeMap; máy chủ có thể nhận địa chỉ IP và vùng bản đồ đang xem. Không gửi JWT hoặc thông tin tài khoản vào WebView. Nếu WebGL, CDN hoặc tile server không hoạt động, app vẫn hiển thị danh sách trạm, tìm kiếm, chọn trạm, tính tuyến và mở chỉ đường ngoài ứng dụng; có nút thử lại bản đồ.

### Chỉ đường trong app

- Vào **Bản đồ**, chọn marker hoặc trạm trong danh sách, chọn đi bộ/ô tô và bấm **Chỉ đường**. App xin vị trí hiện tại và gửi hai tọa độ tới dịch vụ định tuyến, sau đó vẽ tuyến đường thực, khoảng cách và thời gian dự kiến. Có thể mở các bước hướng dẫn và chạm một bước để xem vị trí.
- Dùng OSRM / OpenStreetMap qua máy chủ demo FOSSGIS mặc định, chỉ phù hợp thử nghiệm nhẹ: không gọi định tuyến định kỳ, giới hạn yêu cầu trên thiết bị, hiển thị ghi công và liên kết sửa bản đồ. Máy chủ có thể lưu nhật ký yêu cầu chứa tọa độ. Không gửi JWT, thông tin tài khoản hay lịch sử thuê cho dịch vụ. Xem https://routing.openstreetmap.de/about.html.
- Đây là xem trước tuyến và hướng dẫn từng bước, chưa có điều hướng giọng nói, tự tính lại theo GPS khi di chuyển, dữ liệu giao thông trực tiếp hay chế độ định tuyến riêng cho xe máy. Tuyến ô tô không được dùng để suy ra đường hợp lệ cho xe máy.
- Nếu cần triển khai thật, cấu hình dịch vụ OSRM được phép sử dụng / tự vận hành bằng `EXPO_PUBLIC_ROUTING_FOOT_URL` và `EXPO_PUBLIC_ROUTING_CAR_URL` (HTTPS, URL đầy đủ đến `/route/v1/<profile>`, không thêm tọa độ). Hai endpoint phải được chuẩn bị dữ liệu đúng profile. Không nhúng khóa bí mật vào biến EXPO_PUBLIC.
- Bản đồ nền MapLibre/OpenFreeMap không yêu cầu key. Không có GPS hoặc dịch vụ định tuyến lỗi thì hiện thông báo, không tạo đường giả.

## 4. Chạy trên Android

```powershell
npx expo start --lan -c
```

- Nhấn `a` để mở Android Emulator.
- Hoặc quét QR bằng Expo Go tương thích SDK 54.
- Sau khi đổi `.env`, khởi động lại Expo với cache sạch: `npx expo start -c`.

Expo Go SDK 54 hỗ trợ chạy giao diện và thông báo trong app. Remote push trên Android không được hỗ trợ trong Expo Go từ SDK 53; dùng native build nếu cần push. Debug APK CI (assembleDebug) có thể không chứa JS bundle và báo Unable to load script khi chạy độc lập; không dùng artifact này thay cho APK preview.

## 5. Build APK độc lập và cấu hình push

### 5.1. EAS Preview — APK ký riêng, cài độc lập

Tại thư mục mobile:

```powershell
npx eas-cli login
npx eas-cli init
npx eas-cli build:configure
```

Đăng nhập tài khoản Expo của nhóm, tạo/liên kết project. Kiểm tra projectId trong Expo config bằng `npx expo config --type public`. Nếu EAS yêu cầu cập nhật app config động, làm theo hướng dẫn CLI (app.config.js đọc app.json).

Cấu hình biến môi trường EAS **preview** trên https://expo.dev/ → project → Environment variables, hoặc:

```powershell
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_API_URL --value "https://your-domain.ngrok-free.dev/api" --visibility plaintext
```

Đây là URL ngrok demo hiện tại; thay nếu địa chỉ triển khai thay đổi. Nếu biến đã tồn tại, sửa trên Dashboard thay vì tạo lại. Không cần biến GOOGLE_MAPS_ANDROID_API_KEY. File .env local bị gitignore nên không dựa vào việc nó được tải lên EAS. Không đưa JWT secret, SePay secret hay mật khẩu SQL vào app.

```powershell
npx eas-cli build --platform android --profile preview
```

Lần đầu, cho phép EAS tạo Android keystore riêng cho project nếu chưa có, lưu thông tin ký an toàn. Preview tạo APK, production tạo AAB dùng cho Play Store. APK preview chứa JS bundle, chạy không cần Expo Go, Metro hoặc PC chạy frontend. Vẫn cần Backend, SQL Server và ngrok online.

Khi EAS build thành công, tải APK từ link build details, chuyển qua điện thoại và cài. Nếu chữ ký khác bản cũ, cần gỡ bản cũ trước khi cài (mất cấu hình local). APK CI mặc định dùng https://recant-factsheet-fragility.ngrok-free.dev/api. Nếu URL mặc định chưa đúng, ở màn hình đăng nhập mở Cấu hình máy chủ → nhập URL HTTPS ngrok thật kết thúc /api. Địa chỉ đã lưu được ưu tiên hơn URL nhúng.

### 5.2. APK demo GitHub Actions (không cần EAS)

Mở [Mobile Android validation](https://github.com/01PhamTien/electric-motorbike-rental/actions/workflows/mobile.yml), chọn run thành công mới nhất trên main, tải artifact voltgo-android-standalone-demo-apk, giải nén voltgo-demo.apk. API mặc định đã nhúng địa chỉ demo hiện tại; khi chạy thủ công có thể nhập api_url hoặc đặt repository variable VOLTGO_API_URL. APK CI dùng khóa thử nghiệm và artifact có hạn 14 ngày. Không dùng bản debug cần Metro. Khi chữ ký khác, gỡ APK cũ trước khi cài lại; dữ liệu SQL Server không bị xóa.

### 5.2b. Build demo local trên Windows (không cần EAS)

Cần Android Studio, JDK 17, Android SDK đúng phiên bản Expo, ANDROID_HOME và JAVA_HOME. Tại mobile, đặt EXPO_PUBLIC_API_URL thật trong .env:

```powershell
npm ci
npm run typecheck
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease
explorer .\app\build\outputs\apk\release
```

Bản Gradle release của template Expo mặc định dùng khóa debug khi chưa cấu hình signing riêng. Chỉ dùng cho demo nội bộ, không phát hành công khai; kiểm tra APK đã có chữ ký và chứa assets/index.android.bundle. APK EAS preview dùng khóa riêng là lựa chọn ưu tiên khi phân phối. Không commit thư mục android sinh tự động hay keystore.

### 5.3. Push notification, Maps và kiểm thử trên thiết bị

Push cần EAS project ID, Firebase FCM v1, Google Services config phù hợp và service account được cấu hình trong EAS credentials; xem https://docs.expo.dev/push-notifications/fcm-credentials/. Backend cần migration push-device và Internet outbound đến https://exp.host. Nếu chưa cấu hình, chỉ dùng thông báo trong app (polling), không coi push đã hoạt động.

Kiểm thử APK thật: tắt Metro, chuyển điện thoại sang 4G/5G, nhập API HTTPS, đăng nhập Customer, xem xe/ảnh/trạm, đặt xe, thanh toán Sandbox qua IPN, kiểm tra thông báo và trạng thái đồng bộ với web. Kiểm tra quyền GPS, kéo/zoom bản đồ, chọn trạm, tuyến OSRM, mất mạng và mở lại bản đồ. Không dùng ADMIN/STAFF để đăng nhập app.

Tạo AAB phát hành khi đã cấu hình đầy đủ môi trường production và signing:

```powershell
npx eas-cli build --platform android --profile production
```

Tài liệu chính thức: https://docs.expo.dev/build-reference/apk/ và https://docs.expo.dev/eas/environment-variables/usage/. Repo không chứa sẵn APK. Chỉ coi build thành công khi đã có artifact và đã kiểm thử trên thiết bị thật.

## 6. Migration backend cho push notification

Backend đã có migration tạo bảng lưu token thiết bị. Migration `AddExpoPushDevices1796169600000` đã nằm trong nhánh `main`. Trên database local, sao lưu database rồi tại thư mục backend:

```powershell
npm run migration:show
npm run migration:run:mssql
npm run migration:check:mssql
```

Chỉ chạy migration còn pending; không chạy seed lại. Migration mới: `AddExpoPushDevices1796169600000`.

Nếu chưa chạy migration này, các chức năng khác của mobile vẫn hoạt động, nhưng đăng ký push token sẽ trả lỗi. Trung tâm thông báo trong app vẫn đọc dữ liệu từ API hiện có.

## 7. Giao diện, thông báo và đồng bộ ảnh xe

- Giao diện nhỏ gọn, icon và màu theo nghiệp vụ: xanh lá thương hiệu, xanh dương bản đồ/thanh toán, cam đổi pin/chờ xử lý, tím đơn thuê, đỏ cảnh báo.
- Thông báo dạng danh sách hai dòng, nhóm theo ngày, lọc chưa đọc, mở chi tiết và liên kết đơn thuê. Số chưa đọc lấy từ API; danh sách hiện tối đa 100 thông báo gần nhất.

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

CI thực hiện kiểm tra phiên bản Expo, typecheck, Android bundle, native prebuild và assembleDebug. CI không thay thế kiểm thử GPS, WebView/WebGL, SePay Sandbox/IPN, quyền thông báo và cài APK trên thiết bị Android thật.

## Lưu ý

- Chỉ đăng nhập tài khoản CUSTOMER; ADMIN/STAFF tiếp tục quản lý trên website.
- Không ghi token JWT, mật khẩu, SePay secret hoặc thông tin khóa ký vào log/repository.
- SePay chỉ xác nhận thanh toán khi backend nhận IPN hợp lệ; việc quay lại từ cổng thanh toán không tự chứng minh đã thu tiền.
- Ứng dụng không tự thực hiện chuyển khoản hoàn cọc.
