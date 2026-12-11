# Kiểm thử theo 31 kịch bản nghiệm thu

Người điều phối: TV5 · Việc 13 (issue #37) · Hạn 12/12/2026 · Cập nhật: 10/12/2026

Kịch bản và kết quả mong đợi: [`01-tong-quan-nghiep-vu.md`](01-tong-quan-nghiep-vu.md) mục 10 (đó là điều kiện đạt, file này không chép lại). Mỗi người chạy các kịch bản thuộc nhóm nghiệp vụ của mình và điền vào bảng ở mục 3.

## 1. Cách chạy

- **Môi trường:** `main` mới nhất, `docker compose up -d --build`, CSDL vừa seed (`npx prisma migrate reset` rồi `npx prisma db seed` nếu dữ liệu đã bẩn). Tài khoản mẫu và PIN quản ca: [`05-co-so-du-lieu.md`](05-co-so-du-lieu.md) mục 1.
- **Thiết bị:** kịch bản cần nhiều vai (phục vụ, bếp, thu ngân, quản ca) thì mở mỗi vai trên một trình duyệt hoặc cửa sổ ẩn danh riêng, để thấy cập nhật thời gian thực.
- **Cách kiểm:** `Thủ công` (bấm trên giao diện theo kịch bản), `API` (gọi REST, ghi lệnh vào ghi chú), `Unit`/`E2E` (ghi tên file test). Kịch bản tầng Mở rộng chỉ đối chiếu đặc tả.
- **Ghi kết quả:** `Đạt`, `Không đạt` (mở issue, ghi số issue vào cột Ghi chú), `Chưa làm` (tầng Nên có chưa cài đặt), `Chỉ đặc tả` (tầng Mở rộng). Ghi ngày chạy và mã commit của `main` lúc chạy.
- **Chạy lại:** lỗi đã sửa thì chạy lại kịch bản đó, ghi kết quả mới, giữ số issue cũ trong ghi chú.

## 2. Phân công

| Người | Kịch bản |
| --- | --- |
| TV1 | 27, 28, 31 |
| TV2 | 1, 2, 3, 4, 5, 14, 15, 16, 17 |
| TV3 | 6, 8, 13, 29, 30 |
| TV4 | 12, 18, 19, 20, 21, 22, 23, 24, 25, 26 |
| TV5 | 7, 9, 10, 11; tổng hợp bảng |

Kịch bản đi qua nhiều nhóm thì người được giao chạy trọn, người phụ trách phần kia hỗ trợ khi lỗi: 7, 10 (bếp/quầy, TV3), 22 (gọi thêm, TV3), 23 (đóng phiên thất thu, TV2).

## 3. Bảng kết quả

| # | Kịch bản | Tầng | Người | Cách kiểm | Ngày | Commit | Kết quả | Ghi chú, issue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Khách đến trực tiếp khi còn bàn | Bắt buộc | TV2 | | | | | |
| 2 | Khách đến khi hết bàn | Bắt buộc | TV2 | | | | | |
| 3 | Đoàn 30 người đặt nhiều bàn | Nên có | TV2 | | | | | |
| 4 | Khách đặt bàn đến muộn hoặc không đến | Nên có | TV2 | | | | | |
| 5 | Khách thay đổi số người | Nên có | TV2 | | | | | |
| 6 | Hai nhân viên cùng gọi món cho một bàn | Bắt buộc | TV3 | | | | | |
| 7 | Một món chỉ phục vụ được một phần | Bắt buộc | TV5 | | | | | |
| 8 | Khách gọi thêm bia nhiều lần | Bắt buộc | TV3 | | | | | |
| 9 | Khách đổi món đang chế biến | Bắt buộc | TV5 | | | | | |
| 10 | Bếp/quầy báo hết món sau khi đã nhận order | Bắt buộc | TV5 | | | | | |
| 11 | Nhân viên mang nhầm món | Bắt buộc | TV5 | | | | | |
| 12 | Khách trả lại bia chưa mở | Bắt buộc | TV4 | | | | | |
| 13 | Khách quét QR xem món; QR phiên đã đóng | Nên có | TV3 | | | | | |
| 14 | Khách chuyển bàn khi món đang chế biến | Bắt buộc | TV2 | | | | | |
| 15 | Ghép nhiều bàn cho một đoàn | Nên có | TV2 | | | | | |
| 16 | Hai nhóm đang ăn muốn gộp chung | Nên có | TV2 | | | | | |
| 17 | Một nhóm tách thành hai nhóm | Mở rộng | TV2 | Đặc tả | | | | |
| 18 | Kiểm đồ và điều chỉnh trước khi tính tiền | Bắt buộc | TV4 | | | | | |
| 19 | Một khách thanh toán trước rồi rời bàn | Nên có | TV4 | | | | | |
| 20 | Chia đều hoặc tách bill theo món | Nên có | TV4 | | | | | |
| 21 | Thanh toán kết hợp tiền mặt và chuyển khoản | Nên có | TV4 | | | | | |
| 22 | Khách gọi thêm sau khi nhận phiếu tạm tính | Bắt buộc | TV4 | | | | | |
| 23 | Chuyển khoản chưa thành công; khách bỏ về | Bắt buộc | TV4 | | | | | |
| 24 | Hai thu ngân thao tác trên cùng hóa đơn | Bắt buộc | TV4 | | | | | |
| 25 | Thanh toán xong chưa rời bàn, gọi thêm | Bắt buộc | TV4 | | | | | |
| 26 | Phát hiện sai hóa đơn sau khi thanh toán | Mở rộng | TV4 | Đặc tả | | | | |
| 27 | Nhân viên hết ca nhưng khách vẫn đang ăn | Bắt buộc | TV1 | API (CSDL seed mới, phiên 1 bàn A01 còn món và hóa đơn OPEN) | 10/12/2026 | 6d38f62 | Đạt | phucvu01 gửi bàn giao không chọn người nhận → 400 (BR-F04); chọn phucvu02 → lập biên bản, ca sang Đã bàn giao; phiên vẫn SERVING, dòng món và hóa đơn không đổi (BR-F03) |
| 28 | Ca sau tiếp nhận yêu cầu chưa xử lý | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Biên bản có bàn, dòng món theo trạng thái (Sẵn sàng chưa mang, Đang làm, Đã gửi), hóa đơn chưa trả, chuyển khoản dư Chờ hoàn, yêu cầu hủy chờ xử lý (BR-F05); phucvu02 nhận ca khu vực 1 → biên bản xác nhận, phiên chuyển phụ trách (BR-F02); quản ca duyệt → ca Đã đóng. Khoản thu hộ, chênh lệch tiền của thu ngân đi theo chốt ca (UC-F03, kịch bản 31) |
| 29 | Mất mạng trong lúc gửi order | Bắt buộc | TV3 | | | | | |
| 30 | Gửi lại yêu cầu không tạo order trùng | Bắt buộc | TV3 | | | | | |
| 31 | Quản ca kiểm tra lịch sử hủy món, chênh lệch tiền | Bắt buộc (nhật ký); Nên có (chốt ca) | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Nhật ký: chỉ quản ca xem (phục vụ 403), có người thực hiện, người duyệt, giờ máy chủ, thiết bị, trước/sau, lý do; sửa bằng SQL bị trigger chặn (BR-G05, BR-G10). Chốt ca: dư 600.000đ > P09 không giải trình → 400, có giải trình → lưu, quản ca xem và duyệt (BR-F06, F07). Chưa đủ BR-F08: báo cáo chưa có hủy món, miễn tiền vì UC-C02 chưa cài |

## 4. Tổng hợp

Điền sau khi chạy xong (TV5).

| Tầng | Số kịch bản | Đạt | Không đạt | Chưa làm | Chỉ đặc tả |
| --- | --- | --- | --- | --- | --- |
| Bắt buộc | 20 | | | | – |
| Nên có | 9 | | | | – |
| Mở rộng | 2 | – | – | – | |

Kịch bản 31 tính vào Bắt buộc (phần nhật ký); phần chốt ca ghi trong cột Ghi chú.
