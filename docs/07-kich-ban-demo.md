# Kịch bản demo: đoàn khách đến quán → thanh toán → dọn bàn

Việc 16 (issue #39) · Cả nhóm · Hạn 13/12/2026 · Tập demo 14–17/12, nộp 18/12/2026

Khoảng **15 phút** chạy hệ thống, sau phần slide giới thiệu (5 phút). Một câu chuyện: một đoàn 14 người đến quán, ngồi 2 bàn, gọi món, gọi thêm, trả bớt bia, chia tiền, rồi về. Mỗi thành viên dẫn đoạn thuộc nhóm nghiệp vụ của mình.

## 1. Chuẩn bị

**Phiên bản:** `main` sau khi merge #95 (tách hóa đơn), #96 (sơ đồ bàn), #97 (giao diện POS), #99 (giao diện hủy món). PR nào chưa merge thì bỏ đoạn dùng PR đó, xem cột "Cần".

**Máy chủ (TV1):** một laptop chạy `docker compose up -d --build`, dữ liệu seed mới (`npx prisma migrate reset`, sau đó `npx prisma db seed`). Các máy khác vào cùng Wi-Fi hoặc hotspot qua `https://<IP máy chủ>`. Không cần Internet.

**Thiết bị và tài khoản** (mật khẩu `Bia@2026`; PIN quản ca: `docs/05-co-so-du-lieu.md` mục 1):

| Thiết bị | Tài khoản | Vai | Ai cầm |
| --- | --- | --- | --- |
| Điện thoại 1 | `phucvu02` | Phục vụ Tầng 2 (phục vụ đoàn) | TV2 |
| Tablet / laptop 2 | `bep01` | Bếp | TV3 |
| Tablet / laptop 3 | `quaybia01` | Quầy bia | TV3 |
| Laptop 4 | `thungan01` | Thu ngân | TV4 |
| Laptop máy chủ (chiếu) | `quanca01` | Quản ca | TV1 |
| Điện thoại 2 | (không đăng nhập) | Khách quét QR | TV5 |

Seed đã có ca của `phucvu01` (Tầng 1) và phiên A01 đang phục vụ. Đoàn dùng `phucvu02`, chưa có ca, để demo luôn bước nhận ca.

**Món của đoàn** (giá đã gồm thuế; đồ ăn, nước ngọt 8% tới 31/12/2026, bia rượu 10%):

| Món | Lần gọi | SL cuối | Thành tiền |
| --- | --- | --- | --- |
| Bia Hà Nội chai – két (20 chai, hoàn 19.000đ/chai) | lần 1 | 2 | 760.000 |
| Bia hơi – ca | lần 1: 3, lần 2: 2 | 5 | 300.000 |
| Coca-Cola – lon | lần 1 | 4 | 60.000 |
| Gà rang muối – đĩa | lần 1 | 2 | 300.000 |
| Lẩu riêu cua – nồi | lần 2 | 1 | 250.000 |
| Lạc rang – đĩa | lần 1 | 3 | 60.000 |

Tổng trước khi trả đồ: 1.730.000đ. Đoạn thanh toán (mục 2.6) dựa trên đúng các dòng này; đổi món thì báo TV4 tính lại số.

## 2. Kịch bản

Cột **Màn chiếu**: thiết bị đang chiếu lên máy chiếu. Người dẫn nói "Điểm cần nói", không đọc mã BR (mã BR để trả lời khi hội đồng hỏi).

### 2.1 Mở đầu: nhận ca, sơ đồ bàn (TV1, 1 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 1 | quanca01 | Đăng nhập, mở sơ đồ bàn | Mỗi vai một giao diện; quản ca thấy mọi khu vực. Bàn tô màu theo trạng thái, luôn kèm chữ (Trống, Có khách, Chờ dọn, Ngừng sử dụng: B04) | BR-G01 | #96, #97 |
| 2 | phucvu02 | Đăng nhập → **Nhận ca**, chọn khu **Tầng 2** | Chưa nhận ca thì không thao tác được trên bàn; phục vụ chỉ thấy khu mình phụ trách. Giờ lấy theo máy chủ, không theo điện thoại | BR-F01, BR-G10 | |

### 2.2 Đón đoàn, mở phiên (TV2, 1,5 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 3 | phucvu02 | Sơ đồ bàn → chọn **B01** và **B02** → số khách **14** → **Mở phiên** | Một phiên cho cả hai bàn, một hóa đơn chung. Hai bàn sang Có khách trên mọi máy | BR-A10, BR-D09 | #96 |
| 4 | (nói) | Bấm mở phiên trên B01 từ máy khác | Bàn đã có phiên thì bị chặn, không mở trùng | BR-D09 | |

### 2.3 Gọi món, bếp/quầy, khách theo dõi qua QR (TV3, 3 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 5 | phucvu02 | **Gọi món** → chọn phiên B01+B02 → thêm: két Bia Hà Nội 2, Bia hơi ca 3, Coca lon 4, Gà rang muối 2, Lạc rang 3 | Order nháp lưu trên máy chủ, mất mạng không mất. Thử thêm **Cá trắm nướng** → báo hết món, không gọi được | BR-B03 | |
| 6 | phucvu02 | Đánh dấu đã đọc lại order cho khách → **Gửi bếp/quầy** | Order tự tách: đồ uống sang quầy bia, đồ ăn sang bếp. Gửi lại do mạng chập chờn không tạo order trùng (mỗi lần gửi có mã chống trùng) | BR-B05, BR-B06 | |
| 7 | bep01, quaybia01 | Phiếu hiện ngay → **Bắt đầu làm** → **Làm xong** | Cập nhật tức thì qua WebSocket, không cần tải lại. Phiếu chờ quá P06 (15 phút) thì đổi màu cảnh báo | BR-C01, P06 | |
| 8 | Khách (điện thoại 2) | Quét mã QR của phiên → **Theo dõi món tại bàn** | Khách chỉ xem trạng thái món của bàn mình, không gọi món, không thấy giá của bàn khác. Mã không đoán được; phiên đóng thì mã hết hiệu lực | BR-B12 | |

### 2.4 Phục vụ, gọi thêm, đổi ý (TV5, 2,5 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 9 | phucvu02 | **Món sẵn sàng** → **Phục vụ món** từng dòng (gà rang muối mang 1 đĩa trước rồi 1 đĩa sau) | Phục vụ được từng phần; khách QR thấy món chuyển sang Đã phục vụ | BR-C01 | |
| 10 | phucvu02 | Gọi thêm: **Lẩu riêu cua 1**, **Bia hơi ca 2** → gửi; bếp, quầy làm xong; phục vụ | Gọi thêm vào cùng phiên, không tạo hóa đơn mới | BR-B01 | |
| 11 | phucvu02, bep01 | (Nếu #99 đã merge) gọi **Nem chua rán 1** → bếp bắt đầu làm → phục vụ **Yêu cầu hủy**, lý do "Khách đổi ý" → bếp dừng → quản ca **Duyệt hủy** bằng PIN | Món đang làm không xóa thẳng: bếp xác nhận dừng, quản ca duyệt, nhật ký ghi người duyệt. Dòng đã hủy không tính tiền | BR-C04, BR-C06 | #99 |

### 2.5 Chuyển bàn (TV2, 1 phút, tùy giờ)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 12 | phucvu02 | Phiên tôi phụ trách → **Chuyển** B02 sang **B03**, lý do "Bàn ồn hoặc hỏng" | Phiên, món, hóa đơn đi theo; B02 sang Chờ dọn; phiếu bếp/quầy hiện bàn mới. Lý do "Khác" bắt buộc ghi chú | BR-D01, BR-D02, BR-G05 | #96 |

Bỏ bước 12 nếu thiếu giờ; nếu làm thì ở 2.6 thay B02 bằng B03.

### 2.6 Kiểm đồ, tạm tính, thanh toán (TV4, 4–5 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 13 | phucvu02 | **Thanh toán** → bàn B01 → **Yêu cầu thanh toán** | Phiên sang Chờ thanh toán; còn món chưa mang ra thì hệ thống liệt kê, chưa cho tính tiền | BR-E01 | |
| 14 | phucvu02 | **Kiểm đồ trả lại**: két Bia Hà Nội trả **6 chai**, Coca trả **1 lon** → gửi quầy xác nhận | Chỉ nhận chai/lon còn nguyên nắp, bia hơi đã rót không trả. Quầy chưa xác nhận thì chưa có tạm tính | P07, BR-E02 | |
| 15 | quaybia01 | Yêu cầu trả đồ tự hiện → nhận đủ → **Xác nhận** | Màn phục vụ tự cập nhật, mở tạm tính | BR-C08 | |
| 16 | phucvu02 | Xem, **In tạm tính** | Tổng **1.601.000đ**: két trừ 6 chai × giá hoàn 19.000đ (không theo giá lẻ 20.000đ) = 646.000đ; Coca còn 3 lon. Thuế tham khảo: 8% trên 655.000đ = 48.519đ; 10% trên 946.000đ = 86.000đ. Phiếu ghi "CHƯA THU TIỀN" | BR-E03, BR-E04, BR-H03 | |
| 17 | thungan01 | Bàn B01 → **Tách hóa đơn theo món**, 2 hóa đơn; HĐ 2: Lẩu riêu cua 1, Bia hơi ca 2 | Hai người về trước trả phần mình. Xem trước: HĐ 1 = 1.231.000đ, HĐ 2 = 370.000đ, tổng không đổi. (Gán 1 két vào HĐ 2 → báo lỗi: két có trả chai phải để nguyên dòng) | BR-E07 | #95 |
| 18 | thungan01 | HĐ 2 → **Chuyển khoản** 370.000đ | Giao dịch Chờ xác nhận, nội dung là mã hóa đơn; chưa tính vào đã thu, không dựa vào ảnh chụp của khách | BR-E11 | |
| 19 | thungan01 | **Đã nhận tiền** → **In hóa đơn** | HĐ 2 Đã thanh toán; thuế tính riêng theo dòng của nó: 8% trên 250.000đ = 18.519đ, 10% trên 120.000đ = 10.909đ. Phiên vẫn Chờ thanh toán vì còn HĐ 1 | BR-H06, BR-E14 | #95 |
| 20 | thungan01 | HĐ 1 → Tiền mặt, khách đưa **500.000đ** → **Thu một phần** | Trả một phần: đã thu 500.000đ, còn 731.000đ | BR-E08, BR-E09 | |
| 21 | thungan01 | Chuyển khoản **731.000đ** → **Đã nhận tiền** → In hóa đơn | Hỗn hợp tiền mặt + chuyển khoản; HĐ 1 Đã thanh toán (8% trên 405.000đ = 30.000đ, 10% trên 826.000đ = 75.091đ). Mọi hóa đơn đã trả → phiên Đã thanh toán, **bàn vẫn Có khách** tới khi khách rời | BR-E09, BR-E14 | |

Điểm nhấn thêm nếu còn giờ (TV4):
- Hai thu ngân mở cùng HĐ 1, bấm thu gần như cùng lúc: người thứ hai bị chặn "Hóa đơn vừa được cập nhật", không ghi trùng (BR-E12, kịch bản 24).
- Sau bước 21, khách gọi thêm 2 cốc trà đá: phiên về Đang phục vụ; khi thu, món mới vào hóa đơn mới, hai hóa đơn đã trả giữ nguyên (BR-B01, BR-E15, kịch bản 25).

### 2.7 Khách về, dọn bàn, kết ca (TV2 → TV1, 2 phút)

| # | Ai | Thao tác | Điểm cần nói | BR | Cần |
| --- | --- | --- | --- | --- | --- |
| 22 | thungan01 hoặc phucvu02 | **Khách đã rời, đóng phiên** | B01, B02 sang Chờ dọn; mã QR của khách hết hiệu lực (khách tải lại trang thấy phiên đã đóng) | BR-E14, BR-F10, BR-B12 | #96 |
| 23 | phucvu02 | Bấm B01, B02 khi dọn xong | Bàn về Trống, nhận khách mới | BR-F10 | #96 |
| 24 | phucvu02 | **Kết thúc ca** → bàn giao, chọn người nhận `phucvu01` | Ca còn việc dở (phiên A01 của seed) thì biên bản liệt kê bàn, món, hóa đơn chưa trả cho người nhận; không chọn người nhận thì không gửi được | BR-F02–F05 | |
| 25 | quanca01 | **Nhật ký thao tác**: lọc theo ca | Mọi thao tác vừa rồi có người thực hiện, người duyệt, giờ máy chủ, thiết bị, trước/sau. Nhật ký chỉ ghi thêm, sửa bằng SQL cũng bị chặn | BR-G05, BR-G10 | |

## 3. Nếu sự cố khi demo

- **Mất Wi-Fi giữa chừng:** dùng hotspot điện thoại dự phòng (đã kết nối sẵn các máy). Order nháp không mất vì lưu trên máy chủ.
- **Một màn không tự cập nhật:** bấm Tải lại; sơ đồ bàn tự tải lại mỗi 15 giây.
- **Dữ liệu bẩn sau buổi tập:** `npx prisma migrate reset` rồi seed lại (khoảng 1 phút). Làm trước giờ demo, không làm khi đang chiếu.
- **NFR05 (nếu hội đồng hỏi):** tắt container backend rồi chạy lại; order đã gửi và giao dịch đã ghi vẫn còn.

## 4. Chưa có trong demo (nói ở slide "Giới hạn")

- Đặt bàn trước (UC-A01–A03): module đặt bàn chưa cài, chỉ có đặc tả và phân tích.
- Ghép bàn, gộp phiên đang dùng (UC-D02, #33, #36): chưa cài. Demo dùng mở một phiên cho nhiều bàn ngay từ đầu.
- Chia đều, chia theo số tiền (UC-E03 A1, A2), giảm giá có phê duyệt (UC-E04), mã QR chuyển khoản (#102, chờ chốt tài khoản ngân hàng), đóng phiên thất thu (UC-F04 A3, #102).
- Đổi món chưa liên kết dòng cũ với dòng mới; chuyển phần mang nhầm sang bàn nhận nhầm (#100).
- Tầng Mở rộng: tách phiên, đặt cọc, hoàn tiền, QR tự gọi món, hóa đơn điện tử, chạy offline.

## 5. Phân vai và tập

| Đoạn | Người dẫn | Thời lượng | Tập chạy thử |
| --- | --- | --- | --- |
| Slide giới thiệu | TV1 | 5 phút | |
| 2.1 Nhận ca, sơ đồ bàn | TV1 | 1 phút | |
| 2.2, 2.5, 2.7 (dọn bàn) | TV2 | 3,5 phút | |
| 2.3 Gọi món, bếp/quầy, QR | TV3 | 3 phút | |
| 2.4 Phục vụ, gọi thêm, hủy món | TV5 | 2,5 phút | |
| 2.6 Thanh toán | TV4 | 4–5 phút | |
| 2.7 Kết ca, nhật ký | TV1 | 1 phút | |

Mỗi người chạy đoạn của mình ít nhất một lần trên CSDL seed mới trước 16/12, ghi ngày vào cột "Tập chạy thử", sửa thao tác trong bảng nếu giao diện khác. Buổi tập cả nhóm: 16/12/2026.
