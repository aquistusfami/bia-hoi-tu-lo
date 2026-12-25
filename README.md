# Bia hơi Tự Lo

Ứng dụng web quản lý phục vụ bàn trong mạng nội bộ của nhà hàng. Nhân viên gọi món trên điện thoại, bếp và quầy bia nhận phiếu riêng cho từng bàn. Thu ngân theo dõi từng bàn, tách hóa đơn và thu tiền.

![Bàn 2 trên ba màn hình. Phục vụ gọi hai cốc bia và một đĩa lạc rang, bếp nhận phiếu lạc rang, thu ngân tạm tính 50.000 đồng.](docs/anh-readme/preview.png)

## Chạy thử

Cần Git và Docker có hỗ trợ Docker Compose. Mở terminal trên máy dùng làm máy chủ và chạy các lệnh sau.

```sh
git clone https://github.com/aquistusfami/bia-hoi-tu-lo.git
cd bia-hoi-tu-lo
docker compose up -d --build
```

Mở **[https://localhost](https://localhost)** trên máy chủ. Trên điện thoại hoặc máy tính bảng cùng Wi-Fi, dùng địa chỉ IP nội bộ của máy chủ, ví dụ `https://192.168.1.10`.

- Lần đầu khởi động, hệ thống tự tạo bảng và nạp dữ liệu mẫu. Nếu gặp lỗi `502`, chạy `docker compose logs -f backend` để xem tiến trình rồi tải lại trang khi ứng dụng khởi động xong.
- Caddy dùng chứng chỉ nội bộ nên trình duyệt có thể hiện cảnh báo. Chỉ tiếp tục khi đã xác minh đúng địa chỉ máy chủ thử nghiệm.
- Để dừng ứng dụng và giữ dữ liệu, chạy `docker compose down`. Chạy lại bằng `docker compose up -d`.

## Tài khoản mẫu

Mật khẩu mặc định là `Bia@2026`. Để thử nhiều vai trò trên một máy, mở mỗi tài khoản trong một tab riêng. Các tài khoản dưới đây đã nhận ca trong bộ dữ liệu mẫu ban đầu.

| Vai trò | Tài khoản | Thao tác chính |
| --- | --- | --- |
| Phục vụ | `phucvu01` | Mở bàn, gọi món, mang món, chuyển bàn và dọn bàn |
| Bếp | `bep01` | Nhận phiếu món ăn, báo hết món và báo món đã làm xong |
| Quầy bia | `quaybia01` | Chuẩn bị đồ uống, xác nhận chai và lon trả lại |
| Thu ngân | `thungan01` | Lập tạm tính, tách hóa đơn, thu tiền và chốt ca |
| Quản ca | `quanca01` | Duyệt bàn giao, tra nhật ký, xem doanh thu, quản lý thuế suất và ghi nhận hoàn tiền dư |

PIN mẫu của quản ca là `2468`. Chỉ dùng các thông tin đăng nhập này trong môi trường thử nghiệm.

## Thử phục vụ một bàn

Ví dụ dưới đây dùng bàn **2** ở tầng 1. Nếu bàn đã có khách, chọn một bàn trống khác trong cùng khu vực.

1. **Đón khách.** Với tài khoản phục vụ, vào **Sơ đồ bàn**, chọn bàn 2, nhập 2 khách rồi bấm **Mở phiên**.
2. **Gọi món.** Vào **Gọi món**, chọn bàn 2, chạm hai lần vào **Bia hơi** loại cốc và một lần vào **Lạc rang**. Xác nhận đã đọc lại món cho khách rồi bấm **Gửi bếp/quầy**.
3. **Chuẩn bị.** Mở **Phiếu** ở hai tab bếp và quầy bia. Bếp nhận một đĩa lạc rang, quầy bia nhận hai cốc bia. Trên từng phiếu bàn 2, bấm **Bắt đầu** rồi **Xong**.
4. **Mang món.** Quay lại tab phục vụ, vào **Mang món**, chọn bàn 2 và bấm **Phục vụ** cho từng dòng đã mang ra.
5. **Thu tiền.** Ở tab thu ngân, vào **Thanh toán**, chọn bàn 2 rồi bấm **Yêu cầu thanh toán**. Phiếu tạm tính phải ghi **50.000đ**. Chọn **Thanh toán 50.000đ** → **Khách đưa đủ** → **Xác nhận thu tiền**.
6. **Dọn bàn.** Khi khách rời quán, thu ngân chọn **Khách đã rời, đóng phiên**. Bàn chuyển sang **Chờ dọn**. Sau khi dọn xong, phục vụ chọn bàn 2 trên sơ đồ và bấm **Đã dọn** để bàn trở về **Trống**.

Nếu bàn đang **Chờ thanh toán** nhưng chưa có phiếu tạm tính, kiểm tra các món chưa phục vụ và đồ trả đang chờ quầy bia xác nhận.

**Theo dõi món qua QR.** Trên màn hình **Gọi món**, chọn bàn rồi mở **Mã QR cho khách theo dõi món**. Để khách quét bằng điện thoại cùng Wi-Fi, hãy mở ứng dụng phục vụ bằng IP nội bộ thay cho `localhost`. Khách có thể xem trạng thái món nhưng không thể đặt món qua mã này.

## Giao diện theo vai trò

| Vai trò | Ảnh chụp màn hình |
| --- | --- |
| Phục vụ | [Sơ đồ bàn](docs/anh-readme/so-do-ban.png) · [Gọi món](docs/anh-readme/goi-mon-dt.png) · [Mang món](docs/anh-readme/mang-mon-dt.png) |
| Bếp và quầy | [Phiếu bếp](docs/anh-readme/bep.png) · [Phiếu quầy bia](docs/anh-readme/quay-bia.png) |
| Khách | [Theo dõi món qua QR](docs/anh-readme/qr-dt.png) |
| Thu ngân | [Thu tiền sau khi chia hóa đơn](docs/anh-readme/thanh-toan.png) |
| Quản ca | [Doanh thu theo nhóm thuế](docs/anh-readme/doanh-thu.png) · [Nhật ký](docs/anh-readme/nhat-ky.png) |

Quản ca vào **Tài chính** để xuất doanh thu theo ngày ra CSV hoặc xem lịch thuế suất. Trong ca, mục **Hoàn tiền dư** dùng để ghi nhận khoản đã chuyển trả khách bên ngoài hệ thống. Thao tác này không chuyển tiền.

## Tài liệu

- [Nghiệp vụ](docs/01-tong-quan-nghiep-vu.md) · [Quy tắc và phân quyền](docs/02-quy-tac-nghiep-vu.md) · [Đặc tả use case](docs/dac-ta/)
- [Kiến trúc](docs/07-danh-gia-kien-truc.md) · [Sơ đồ UML](docs/uml/) · [Cơ sở dữ liệu](docs/05-co-so-du-lieu.md) · [Kiểm thử](docs/06-kiem-thu.md)
- [Cấu hình Docker Compose](docker-compose.yml) · [Sao lưu và khôi phục dữ liệu](backup/backup.sh)

Bài tập lớn môn Phân tích thiết kế hệ thống, Đại học Bách khoa Hà Nội.

[@aquistusfami](https://github.com/aquistusfami) · [@hieund2006-goat](https://github.com/hieund2006-goat) · [@ltwwhmai](https://github.com/ltwwhmai) · [@mynth05](https://github.com/mynth05) · [@tris44](https://github.com/tris44)
