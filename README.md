# AeroFlow Smart

Ứng dụng React + TypeScript quản lý máy sủi oxi hai vòi. Máy mẫu chạy mô phỏng; máy thật (ESP32 DevKit, chương trình trong `firmware/aeroflow-esp32`) được điều khiển qua Wi-Fi nhà.

## Chạy và kiểm tra

```sh
npm ci
npm run dev -- --host 0.0.0.0 --port 5175
npm test
npm run build
```

Trên máy tính mở http://localhost:5175. Để xem từ điện thoại cùng mạng Wi-Fi, dùng địa chỉ IP nội bộ của máy tính và cổng 5175.

## Thay đổi tháng 12/2026

- Khôi phục bố cục Điều khiển trước lần sắp xếp giao diện: chọn máy và nguồn/pin ở đầu; trên điện thoại tiếp đến mô phỏng bọt khí, điều khiển, hai vòi, hẹn giờ/chăm sóc. Trên máy tính, mô phỏng và hai vòi ở trái, điều khiển ở phải. Giữ đầy đủ đồ họa và chức năng cũ.
- Demo nằm trong mục riêng trên thanh điều hướng, chỉ gồm các nút bấm thử tình huống cho máy đang chọn và nút về bình thường. Bọt khí, nguồn/pin và điều khiển vẫn ở màn hình Điều khiển; Demo sử dụng các thao tác giả lập sẵn có của ứng dụng.
- Bỏ các nút Thêm máy, Sửa máy và Xóa máy khỏi phần chọn máy trên màn hình Điều khiển theo yêu cầu; các thao tác thêm/sửa vẫn có trong mục Thiết bị.
- Đổi từ ngữ hiển thị sang cách gọi cho người dùng: mức sủi, pin dự phòng, mã máy, tín hiệu kết nối, hẹn giờ và chăm sóc. Giữ nguyên các chức năng và dữ liệu.
- Chọn máy gọn hơn, vùng chạm tối thiểu 44px, ô nhập chữ 16px.
- Form thêm/sửa có nút lưu luôn hiển thị, khóa cuộn nền, giữ focus trong hộp thoại, hỗ trợ Escape và nhãn ô nhập.
- Hiển thị rõ dữ liệu demo; nút xem máy mẫu không được mô tả là quét Wi-Fi thật.
- Lịch qua nửa đêm tính theo ngày bắt đầu. Nếu trùng giờ, lịch thêm sau được ưu tiên. Chỉnh tay giữ hiệu lực trong khung lịch hiện tại.
- Chế độ cho ăn và chu kỳ chạy/nghỉ dùng mốc thời gian để bắt kịp sau khi tab bị tạm dừng hoặc tải lại.
- Sửa thông tin máy giữ nguyên mức PWM tùy chỉnh. Cấu hình và tối đa 100 sự kiện được lưu trên trình duyệt.
- Biểu đồ tải khi mở, giảm JavaScript ban đầu. Demo bọt khí tự chạy khi mở, ghi nhớ lựa chọn bật/tạm dừng qua tải lại và chuyển màn hình, dừng vẽ khi ra ngoài vùng nhìn hoặc tab ở nền. Nút Demo cạnh khung mô phỏng mở các tình huống dùng thử.
- Thêm 9 kiểm thử hồi quy cho lịch, bộ đếm, chẩn đoán và cảnh báo.

## Nối máy thật (trong Wi-Fi nhà)

1. Nạp `firmware/aeroflow-esp32/aeroflow-esp32.ino` vào ESP32 DevKit bằng Arduino IDE (board "esp32" bản 3.x, không cần thư viện thêm). Serial Monitor (115200) in ra mã máy và nội dung mã QR, VD `AEROFLOW:af-a1b2c3`.
2. Mở ứng dụng bằng `http://` (máy tính: `http://localhost:5175`; điện thoại: `http://<IP máy tính>:5175`). Bản đưa lên `https://` không gọi được máy trong nhà.
3. Mục Thiết bị → Thêm máy → quét QR → chọn Wi-Fi nhà trong danh sách, nhập mật khẩu → Kết nối máy. Danh sách Wi-Fi là thật, do máy tính Windows đang chạy `npm run dev` dò (`netsh`); Windows 11 cần bật Vị trí. Bản đưa lên mạng không dò được, khi đó chọn "Mạng khác..." để gõ tên. Ứng dụng tìm máy theo tên `aeroflow-xxxxxx.local`, sau đó dò mạng nhà nếu trang mở bằng IP; vẫn không thấy thì nhập IP của máy.
4. Trang web chưa gửi được Wi-Fi cho máy thật (cần app điện thoại có ESP-Touch/SmartConfig), nên bước gửi Wi-Fi trong ứng dụng là mô phỏng. Với máy thật, khi đèn nháy xanh nhanh, gửi Wi-Fi bằng app "EspTouch" của Espressif rồi bấm Tìm lại trong ứng dụng.

Chân nối mặc định (đổi ở đầu tệp .ino): bơm qua MOSFET GPIO25; HX710B vòi 1 OUT 32 / SCK 33, vòi 2 OUT 26 / SCK 27; còi 13; LED 3 màu 16/17/18; nút tắt tiếng 23 (giữ 5 giây để cài lại Wi-Fi); núm xoay 34; 5V củ sạc qua cầu chia 1/2 vào 36; pin qua cầu chia 1/2 vào 39.

Chưa có máy: `npm run fake-board` chạy một bo mạch giả trên máy tính (mã `af-a1b2c3`), ở bước tìm máy nhập `localhost:8080`. Gõ `nghet`, `ro`, `matdien`, `loi`, `binhthuong` vào cửa sổ đó để thử tình huống.

## Giới hạn hiện tại

- Chưa có backend, đăng nhập, phân quyền, đồng bộ nhiều điện thoại hoặc thông báo đẩy.
- Máy thật chỉ điều khiển được trong cùng Wi-Fi nhà, chưa có máy chủ để điều khiển từ xa. API của máy không có mật khẩu: ai trong cùng Wi-Fi cũng gọi được.
- Chương trình ESP32 chưa được nạp thử trên bo thật; chân nối, cầu chia áp và ngưỡng pin cần kiểm tra khi lắp. Cảm biến nhiệt độ DS18B20 chưa được đọc.
- Lịch hiện chạy trong trình duyệt; khi đóng app, không có dịch vụ nền thực thi lệnh. Việc bắt kịp bộ đếm khi mở lại chỉ cập nhật mô phỏng.
- Dữ liệu nằm trong localStorage, có thể mất khi xóa dữ liệu trình duyệt. Biểu đồ chỉ giữ khoảng 30 mẫu gần nhất; đây chưa phải kho lịch sử dài hạn.
- Thời lượng pin, sức khỏe linh kiện và dữ liệu áp suất là mô phỏng, chưa được hiệu chuẩn bằng đo đạc thực tế.
- Responsive được kiểm tra bằng kích thước trình duyệt; chưa kiểm thử trên Safari iOS hoặc thiết bị Android vật lý.
