# Kiểm thử theo 31 kịch bản nghiệm thu

Người điều phối: TV5 · Việc 13 (issue #37) · Hạn 12/12/2026 · Cập nhật: 16/12/2026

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
| 1 | Khách đến trực tiếp khi còn bàn | Bắt buộc | TV2 | E2E | 16/12/2026 | edf0320 | Đạt | POST /api/sessions mở phiên 4 khách đúng người phụ trách, bàn Có khách. Số khách 0 trả 400. |
| 2 | Khách đến khi hết bàn | Bắt buộc | TV2 | E2E | 16/12/2026 | edf0320 | Đạt | Lấp các bàn trống rồi mở lại bàn có khách, API trả 409 và số phiên không đổi. |
| 3 | Đoàn 30 người đặt nhiều bàn | Nên có | TV2 | Đối chiếu main | 16/12/2026 | edf0320 | Chưa làm | Chưa có trên main. Xem kết quả tích hợp bên dưới. |
| 4 | Khách đặt bàn đến muộn hoặc không đến | Nên có | TV2 | Đối chiếu main | 16/12/2026 | edf0320 | Chưa làm | Chưa có trên main. Xem kết quả tích hợp bên dưới. |
| 5 | Khách thay đổi số người | Nên có | TV2 | Đối chiếu main | 16/12/2026 | edf0320 | Chưa làm | Chưa có trên main. Xem kết quả tích hợp bên dưới. |
| 6 | Hai nhân viên cùng gọi món cho một bàn | Bắt buộc | TV3 |  |  |  |  |  |
| 7 | Một món chỉ phục vụ được một phần | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Đạt | Ngô chiên 3: làm 1, phục vụ 1; `POST /order-lines/{id}/cancel-requests` 2 phần "Hết món" → bếp `POST /cancel-requests/{id}/station-response` dừng 2 → Đã phục vụ 1, đã hủy 2; tạm tính chỉ tính 1 phần (BR-C01, BR-C03, BR-E03) |
| 8 | Khách gọi thêm bia nhiều lần | Bắt buộc | TV3 |  |  |  |  |  |
| 9 | Khách đổi món đang chế biến | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | Đang làm: bếp dừng 1/2 (`station-response`) → khách vẫn đổi (`/decision`) → quản ca duyệt (`/approval`) → dòng cũ Đã hủy 2; gọi món mới rồi `POST /order-lines/{id}/replaces`, dòng mới trỏ dòng cũ (BR-C04–C06). Thử cả trên giao diện. Lần 12/12 Không đạt (#100) |
| 10 | Bếp/quầy báo hết món sau khi đã nhận order | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | `PATCH /menu-items/{id}/availability` → trả dòng đã gửi chưa làm, gọi mới 409; hủy "Hết món", bếp xác nhận → Đã hủy (BR-B03, BR-B10, BR-C03). Giao diện: màn phục vụ tự hiện khung "Món vừa hết". Lần 12/12 Không đạt (#100) |
| 11 | Nhân viên mang nhầm món | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | Chưa dùng: hủy "Phục vụ nhầm" (quản ca duyệt), gọi lại và liên kết. Đã dùng, đồng ý trả: `POST /order-lines/{id}/misserved-transfer` → bàn đúng miễn 1, bàn nhầm thêm dòng Đã phục vụ cùng giá, liên kết dòng gốc. Không đồng ý: `POST /order-lines/{id}/waive` bằng PIN (BR-C05, BR-C09, BR-C10). Lần 12/12 Không đạt (#100) |
| 12 | Khách trả lại bia chưa mở | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `return-request.service.spec.ts`, `billing-calculator.spec.ts` V4, V5 (BR-C08, BR-E03, BR-E04) |
| 13 | Khách quét QR xem món; QR phiên đã đóng | Nên có | TV3 |  |  |  |  |  |
| 14 | Khách chuyển bàn khi món đang chế biến | Bắt buộc | TV2 | E2E | 16/12/2026 | edf0320 | Đạt | A01 có món IN_PROGRESS. Chuyển sang bàn có khách trả 409. Chuyển thành công giữ nguyên order, dòng món, bàn cũ Chờ dọn, có nhật ký và thông báo tới gateway bếp, quầy. |
| 15 | Ghép nhiều bàn cho một đoàn | Nên có | TV2 | Đối chiếu main | 16/12/2026 | edf0320 | Chưa làm | Chưa có trên main. Xem kết quả tích hợp bên dưới. |
| 16 | Hai nhóm đang ăn muốn gộp chung | Nên có | TV2 | Đối chiếu main | 16/12/2026 | edf0320 | Chưa làm | Chưa có trên main. Xem kết quả tích hợp bên dưới. |
| 17 | Một nhóm tách thành hai nhóm | Mở rộng | TV2 | Đặc tả | 16/12/2026 | edf0320 | Chỉ đặc tả | Đối chiếu UC-D03, BR-D07–08. Mỗi phiên còn ít nhất một bàn, bảo toàn số lượng và phân bổ khoản đã thu theo đặc tả. |
| 18 | Kiểm đồ và điều chỉnh trước khi tính tiền | Bắt buộc | TV4 | Unit, API | 13/12/2026 | 62cfbce | Đạt | API trên CSDL thật 17/17 bước đạt (`backend/test/kich-ban/kb18.mjs`): yêu cầu thanh toán → Chờ thanh toán, trả dòng chưa phục vụ; tạm tính bị chặn khi còn món chưa phục vụ (409 `UNSERVED_LINES`) cho tới khi hủy món, và khi đồ trả chờ quầy bia (409 `RETURN_PENDING`); kiểm đồ chỉ có chai/lon/két, két nhập theo chai, trả quá số phục vụ → 400; phục vụ không xác nhận thay quầy (403); tạm tính theo số quầy xác nhận (380.000đ), lập lại không đổi gì; gọi thêm → phiên về Đang phục vụ, phiên bản dòng món tăng, tạm tính mới 390.000đ = hóa đơn (BR-E01–E05). Màn thanh toán gắn kiểm đồ từ #94 |
| 19 | Một khách thanh toán trước rồi rời bàn | Nên có | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts` A3: thu một phần, phiên không đóng (BR-E08); tách hóa đơn theo món chờ #95 |
| 20 | Chia đều hoặc tách bill theo món | Nên có | TV4 | Unit | 13/12/2026 | 62cfbce | Chưa làm | Tách theo món đã đạt (#95): `invoice-math.spec.ts`, `payment.services.spec.ts` (BR-E07, BR-H06). Chia đều chưa làm (#34) |
| 21 | Thanh toán kết hợp tiền mặt và chuyển khoản | Nên có | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts` V7, `billing-calculator.spec.ts` (BR-E09, BR-E11) |
| 22 | Khách gọi thêm sau khi nhận phiếu tạm tính | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `order.service.spec.ts` (BR-B01, BR-E05) |
| 23 | Chuyển khoản chưa thành công; khách bỏ về | Bắt buộc | TV4 | Unit, API | 13/12/2026 | 681c4b2 (#110) | Không đạt | API trên CSDL thật 19/19 bước đạt (`backend/test/kich-ban/kb23.mjs`, chi tiết `nhom-eh-phan-tich-thiet-ke.md` mục 10.4): chuyển khoản Chờ xác nhận chưa tính vào đã thu, Thất bại; khách bỏ về: quản ca duyệt PIN, hóa đơn Thất thu, phiên đóng với khoản thất thu, bàn Chờ dọn rồi Trống (UC-F04 A3, BR-E16). Còn thiếu: mã QR trên màn thu ngân, chờ tài khoản ngân hàng của quán (#102) |
| 24 | Hai thu ngân thao tác trên cùng hóa đơn | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts`: 409 `INVOICE_CHANGED`, chống trùng (BR-E12) |
| 25 | Thanh toán xong chưa rời bàn, gọi thêm | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts`, `order.service.spec.ts` (BR-B01, BR-E14, BR-E15) |
| 26 | Phát hiện sai hóa đơn sau khi thanh toán | Mở rộng | TV4 | Đặc tả | 12/12/2026 | 06d4af3 | Chỉ đặc tả | `docs/dac-ta/nhom-eh.md` UC-E05 |
| 27 | Nhân viên hết ca nhưng khách vẫn đang ăn | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | CSDL seed mới, phiên 1 bàn A01 còn món và hóa đơn OPEN. phucvu01 gửi bàn giao không chọn người nhận → 400 (BR-F04); chọn phucvu02 → lập biên bản, ca sang Đã bàn giao; phiên vẫn SERVING, dòng món và hóa đơn không đổi (BR-F03). Lệnh: `POST /api/shifts/current/handover`, `POST /api/shifts/:id/approve`. |
| 28 | Ca sau tiếp nhận yêu cầu chưa xử lý | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Biên bản có bàn, dòng món theo trạng thái (Sẵn sàng chưa mang, Đang làm, Đã gửi), hóa đơn chưa trả, chuyển khoản dư Chờ hoàn, yêu cầu hủy chờ xử lý (BR-F05); phucvu02 nhận ca khu vực 1 → biên bản xác nhận, phiên chuyển phụ trách (BR-F02); quản ca duyệt → ca Đã đóng. Khoản thu hộ, chênh lệch tiền của thu ngân đi theo chốt ca (UC-F03, kịch bản 31). Lệnh: `GET /api/handovers/pending`, `POST /api/shifts`, `POST /api/handovers/:id/confirm`, `POST /api/shifts/:id/approve`. |
| 29 | Mất mạng trong lúc gửi order | Bắt buộc | TV3 |  |  |  |  |  |
| 30 | Gửi lại yêu cầu không tạo order trùng | Bắt buộc | TV3 |  |  |  |  |  |
| 31 | Quản ca kiểm tra lịch sử hủy món, chênh lệch tiền | Bắt buộc (nhật ký); Nên có (chốt ca) | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Nhật ký: chỉ quản ca xem (phục vụ 403), có người thực hiện, người duyệt, giờ máy chủ, thiết bị, trước/sau, lý do; sửa bằng SQL bị trigger chặn (BR-G05, BR-G10). Chốt ca: dư 600.000đ > P09 không giải trình → 400, có giải trình → lưu, quản ca xem và duyệt (BR-F06, F07). Chưa đủ BR-F08: báo cáo chưa có hủy món, miễn tiền vì UC-C02 chưa cài. Lệnh: `GET /api/audit`, `POST /api/shifts/current/cash-closing`, `GET /api/shifts/:id/cash-closing`. |

### Chạy lại nhóm F và G ngày 13/12/2026

Các dòng 27, 28 và 31 ở trên lưu lần kiểm tra API trước. Lần chạy mới trên bản TV1 cục bộ dựa trên `b87089a` và bản tích hợp thử đều đạt. Chạy `bash backend/test/check-shift.sh` từ gốc dự án sau khi cài phụ thuộc và tạo Prisma Client. Script tạo PostgreSQL 17 tạm, áp migration, nạp mẫu, chạy kiểm thử HTTP rồi dừng và xóa container tạm. Bài kiểm thử dùng chung một phiên A01 cho cả ba kịch bản.

| Mã | Kết quả E2E ngày 13/12 |
| --- | --- |
| 27 | Thiếu người nhận bị từ chối (400). Sau bàn giao và duyệt, trạng thái phiên, các order, dòng món và hóa đơn mẫu giữ nguyên. |
| 28 | Biên bản có món đang làm, món sẵn sàng, một yêu cầu hủy đang chờ và hóa đơn mở. Duyệt sớm bị từ chối (409). Phục vụ 02 nhận Tầng 1, phiên đổi người phụ trách, quản ca chốt thành công. |
| 31 | Phục vụ không đọc được nhật ký (403). Quản ca kiểm tra được người duyệt và lý do miễn tiền. Sổ thu ngân và chi tiết quản ca cùng ghi một phần hủy và một phần miễn tiền. Dư 600.000 đồng phải có giải trình. Thu ngân không được đọc bản chi tiết dành cho quản ca (403). |

Theo BR-F08, các khoản thu lấy theo mã ca thu ngân. Mục hủy và miễn tiền lấy theo thời gian tại quán từ lúc nhận đến trước lúc gửi chốt, do nhật ký dòng món không lưu mã ca thu ngân. Nếu hai thu ngân có ca trùng giờ, cùng một thao tác có thể xuất hiện ở cả hai danh sách. Các mục này chỉ dùng đối chiếu, không cộng trừ lần nữa vào tiền thu.

### Nhóm A+D ngày 16/12/2026

Bảng trên ghi kết quả của `main` tại `edf0320`. TV2 chạy riêng các bước 1, 2 và 14 qua HTTP trên PostgreSQL 17 với dữ liệu mẫu. Phần kiểm tra bàn giữ cần #139. Các dòng “Chưa làm” phản ánh phạm vi của commit này.

**Bản tích hợp** gồm #139 (`d2af6db`), #140 (`f3332ff`) và bản sửa TV2 trong nhánh này. Một bài E2E chạy liên tiếp cả tám kịch bản trên CSDL mới. Ngoài các bước đã ghi ở bảng trên, mở phiên, chuyển và ghép vào bàn giữ đều trả 409. Kiểm thử React xác nhận khi bàn trống cuối cùng đang giữ, giao diện báo hết bàn phù hợp và khóa thao tác chọn bàn đó.

| Kịch bản | Kết quả trên bản tích hợp |
| --- | --- |
| 3 | Đặt 30 khách trên 8 bàn, trùng lịch trả 409. Nhận đủ bàn, trạng thái CHECKED_IN, không nhận lại. |
| 4 | Quá P01 có cảnh báo, chỉ gia hạn một lần. Hết hạn mới xác nhận NO_SHOW và mở lại bàn được. |
| 5 | PATCH từ chối vượt sức chứa (400) và trùng bàn (409), đổi 2 thành 3 khách thành công. Kiểm tra thêm bàn ở KB15. |
| 15 | Ghép 2 bàn cùng phiên, giữ order. Nếu một bàn đang giữ thì cả thao tác bị hủy. Không mở trùng bàn đã ghép. |
| 16 | Thiếu xác nhận trả 400, thanh toán dở trả 409. Khi gộp, chuyển bàn, order và hóa đơn, giữ giao dịch 50.000 đồng, đóng phiên nguồn với lý do MERGED. |

Chạy lại từ `backend` sau khi cài phụ thuộc và tạo Prisma Client. Dùng PostgreSQL 17 **riêng, trống** vì bài kiểm thử lấp đầy các bàn còn lại. Đặt `DATABASE_URL` trỏ tới CSDL tạm, đặt `SEED_PASSWORD` và `SEED_PIN`, chạy `npx prisma migrate deploy`, `npx prisma db seed`, rồi bật `TV2_ISOLATED=1` cho `npm run test:e2e -- tv2`. Mã nguồn ở [tv2.e2e-spec.ts](../backend/test/tv2.e2e-spec.ts).

Giới hạn kiểm thử. KB14 kiểm tra lệnh gửi qua RealtimeGateway, chưa quan sát hai thiết bị thật. KB5 chưa xác nhận gợi ý bàn liền kề trên giao diện. KB16 dùng hóa đơn và khoản thu dựng sẵn để kiểm tra chuyển dữ liệu. Sau khi nhóm gộp PR, chạy lại trên main để cập nhật mục 3.

## 4. Tổng hợp

Điền sau khi chạy xong (TV5).

| Tầng | Số kịch bản | Đạt | Không đạt | Chưa làm | Chỉ đặc tả |
| --- | --- | --- | --- | --- | --- |
| Bắt buộc | 20 | 15 | 1 | 0 | – |
| Nên có | 9 | 2 | 0 | 6 | – |
| Mở rộng | 2 | – | – | – | 2 |

Kịch bản 31 tính vào Bắt buộc (phần nhật ký); phần chốt ca ghi trong cột Ghi chú.

Chưa có kết quả (tính đến 16/12): 6, 8, 13, 29, 30 (TV3).
