# Kiểm thử theo 31 kịch bản nghiệm thu

Người điều phối: TV5 · Việc 13 (issue #37) · Hạn 12/12/2026 · Cập nhật: 13/12/2026

Kịch bản và kết quả mong đợi: [`01-tong-quan-nghiep-vu.md`](01-tong-quan-nghiep-vu.md) mục 10 (đó là điều kiện đạt, file này không chép lại). Mỗi người chạy các kịch bản thuộc nhóm nghiệp vụ của mình và điền vào bảng ở mục 3.

## 1. Cách chạy

- **Môi trường:** `main` mới nhất, `docker compose up -d --build`, CSDL vừa seed (`npx prisma migrate reset` rồi `npx prisma db seed` nếu dữ liệu đã bẩn). Tài khoản mẫu và PIN quản ca: [`05-co-so-du-lieu.md`](05-co-so-du-lieu.md) mục 1.
- **Thiết bị:** kịch bản cần nhiều vai (phục vụ, bếp, thu ngân, quản ca) thì mở mỗi vai trên một trình duyệt hoặc cửa sổ ẩn danh riêng, để thấy cập nhật thời gian thực.
- **Cách kiểm:** `Thủ công` (bấm trên giao diện theo kịch bản), `API` (gọi REST, ghi lệnh vào ghi chú), `Unit`/`E2E` (ghi tên file test). Kịch bản tầng Mở rộng chỉ đối chiếu đặc tả.
- **Ghi kết quả:** `Đạt`, `Không đạt` (mở issue, ghi số issue vào cột Ghi chú), `Chưa làm` (tầng Nên có chưa cài đặt), `Chỉ đặc tả` (tầng Mở rộng). Ghi ngày chạy và mã commit của `main` lúc chạy.
- **Chạy lại:** lỗi đã sửa thì chạy lại kịch bản đó, ghi kết quả mới, giữ số issue cũ trong ghi chú.

### TV2 chạy lại ngày 16/12/2026

- **KB23 (#102)** — Trên `main` tại `29abb49`, `backend/test/kich-ban/kb23.mjs` đạt 19/19 bước. Bổ sung kiểm tra API VietQR thì đạt 20/20. Với hóa đơn 130.000đ đã thu 50.000đ, mã DEMO theo P20 ghi đúng 80.000đ và mã hóa đơn. Khi chuyển khoản còn chờ, hệ thống chặn đóng thất thu. Sau khi giao dịch thất bại, quản ca duyệt thất thu 80.000đ, giữ nguyên tiền mặt đã thu và bàn trở về Trống sau khi dọn. Chưa quét bằng ứng dụng ngân hàng.
- **KB1–5, 14–16 (#33, #36)** — Sau khi #139 và #140 vào `main` tại `a5dd229`, cả tám kịch bản đạt trên PostgreSQL 17.12 vừa seed. Để chạy lại, dùng CSDL riêng vì bài kiểm thử thay đổi dữ liệu. Từ `backend`, đặt `SEED_PASSWORD` theo lần seed và `TV2_ISOLATED=1`, rồi chạy `npm run test:e2e -- tv2`.

### TV4 chạy lại ngày 17/12/2026

- **KB20 (#34, #141)** — Trên `main` tại `4c7ae18`, `backend/test/kich-ban/kb20.mjs` đạt 15/15 bước trên PostgreSQL 17.10 vừa seed. Phiên 1.000.000đ (đồ ăn 600.000đ, bia rượu 400.000đ): tách theo món 550.000 + 450.000, mỗi chai bia thuộc đúng một hóa đơn, gán quá số lượng thì 400; gộp lại; theo số tiền 300.000 + 200.000 thì hóa đơn cuối nhận 500.000, nhập bằng cả tổng thì 400; chia đều 3 ra 334.000 + 333.000 + 333.000. Hóa đơn 1 thuế chia 200.400 (8%, thuế 14.844) và 133.600 (10%, thuế 12.145) theo tỷ lệ 6:4; đã thu thì gộp lại bị 409; thu đủ thì phiên Đã thanh toán, báo cáo thuế trong ngày có đủ 3 hóa đơn. Unit test cùng commit: `src/payment` 152/152, toàn backend 568/568. Chưa chạy trên giao diện thu ngân.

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

Kết quả mong đợi của kịch bản 12 và 18 được bổ sung ngày 25/12/2026 (trả hàng đóng gói, phiếu kiểm đồ, số lần in tạm tính). Hai dòng đó bên dưới là kết quả chạy lại sau khi cài.

| # | Kịch bản | Tầng | Người | Cách kiểm | Ngày | Commit | Kết quả | Ghi chú, issue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Khách đến trực tiếp khi còn bàn | Bắt buộc | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Mở bàn trống trả 201, phiên SERVING và bàn OCCUPIED. Bàn đã đặt trước 10 phút từ chối khách vãng lai (409), khắc phục lỗi BR-A04 ở #33. |
| 2 | Khách đến khi hết bàn | Bắt buộc | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Lấp đầy bàn trống, mở lại bàn đang phục vụ trả 409 và số phiên không tăng. |
| 3 | Đoàn 30 người đặt nhiều bàn | Nên có | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Đặt 8 bàn cho 30 khách, giữ đúng giờ hẹn và mã hóa SĐT. Đặt trùng hoặc nhận khách lần hai trả 409 (#33). |
| 4 | Khách đặt bàn đến muộn hoặc không đến | Nên có | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Mô phỏng quá hạn P01, gia hạn một lần, chặn gia hạn lần hai. Khi hết hạn mới, đánh dấu NO_SHOW và mở lại bàn (#33). |
| 5 | Khách thay đổi số người | Nên có | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Từ chối số khách vượt sức chứa (400) và đổi sang bàn đã đặt (409), giữ dữ liệu cũ. Đổi từ 2 lên 3 khách thành công (#33). |
| 6 | Hai nhân viên cùng gọi món cho một bàn | Bắt buộc | TV3 | API | 15/12/2026 | db2d468 | Đạt | `phucvu01` và `phucvu02` gửi order cho cùng phiên: hai order khác nhau, không order nào ghi đè (BR-B07) |
| 7 | Một món chỉ phục vụ được một phần | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Đạt | Ngô chiên 3: làm 1, phục vụ 1; `POST /order-lines/{id}/cancel-requests` 2 phần "Hết món" → bếp `POST /cancel-requests/{id}/station-response` dừng 2 → Đã phục vụ 1, đã hủy 2; tạm tính chỉ tính 1 phần (BR-C01, BR-C03, BR-E03) |
| 8 | Khách gọi thêm bia nhiều lần | Bắt buộc | TV3 | API | 15/12/2026 | db2d468 | Đạt | Gọi bia 4 lần trong một phiên: mỗi lần một order mới, đủ 5 phiếu ở quầy bia (BR-B04, BR-B05). Chưa đo "≤ 2 chạm" trên giao diện |
| 9 | Khách đổi món đang chế biến | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | Đang làm: bếp dừng 1/2 (`station-response`) → khách vẫn đổi (`/decision`) → quản ca duyệt (`/approval`) → dòng cũ Đã hủy 2; gọi món mới rồi `POST /order-lines/{id}/replaces`, dòng mới trỏ dòng cũ (BR-C04–C06). Thử cả trên giao diện. Lần 12/12 Không đạt (#100) |
| 10 | Bếp/quầy báo hết món sau khi đã nhận order | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | `PATCH /menu-items/{id}/availability` → trả dòng đã gửi chưa làm, gọi mới 409; hủy "Hết món", bếp xác nhận → Đã hủy (BR-B03, BR-B10, BR-C03). Giao diện: màn phục vụ tự hiện khung "Món vừa hết". Lần 12/12 Không đạt (#100) |
| 11 | Nhân viên mang nhầm món | Bắt buộc | TV5 | API | 13/12/2026 | 17f4297 | Đạt | Chưa dùng: hủy "Phục vụ nhầm" (quản ca duyệt), gọi lại và liên kết. Đã dùng, đồng ý trả: `POST /order-lines/{id}/misserved-transfer` → bàn đúng miễn 1, bàn nhầm thêm dòng Đã phục vụ cùng giá, liên kết dòng gốc. Không đồng ý: `POST /order-lines/{id}/waive` bằng PIN (BR-C05, BR-C09, BR-C10). Lần 12/12 Không đạt (#100) |
| 12 | Khách trả lại bia chưa mở, gói lạc chưa bóc | Bắt buộc | TV4 | Unit, API | 25/12/2026 | PR kiểm đồ sát thực tế | Đạt | `kb18.mjs`: két trả theo chai, lon Tiger gọi hai lượt, gói lạc chưa bóc đều trả được sau khi quầy bia xác nhận; đĩa lạc rang không trả được. Unit: `return-request.service.spec.ts`, `line-quantities.return.spec.ts`, `billing-calculator.spec.ts` V4, V5 (BR-C08, BR-E03, BR-E04). Lần 12/12 chỉ có chai, lon, két |
| 13 | Khách quét QR xem món; QR phiên đã đóng | Nên có | TV3 | API | 15/12/2026 | db2d468 | Đạt | `GET /api/qr/{token}` không cần đăng nhập, 200, không có tên khách hay nhân viên. Phiên đã thu tiền và đóng (`/close`) → 404 "phiên đã kết thúc" (BR-B12) |
| 14 | Khách chuyển bàn khi món đang chế biến | Bắt buộc | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Chuyển bàn khi đang chế biến, giữ order, kiểm tra thông báo đổi bàn cho bếp và quầy bia cùng nhật ký chuyển bàn. |
| 15 | Ghép nhiều bàn cho một đoàn | Nên có | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Ghép hai bàn trống giữ nguyên order. Nếu một bàn đang được giữ, trả 409 và không ghép dở dang (#36). |
| 16 | Hai nhóm đang ăn muốn gộp chung | Nên có | TV2 | E2E | 16/12/2026 | a5dd229 | Đạt | Chặn gộp khi chưa xác nhận hoặc có hóa đơn trả một phần. Gộp thành công chuyển bàn, đóng phiên nguồn và bảo toàn lịch sử thu (#36). |
| 17 | Một nhóm tách thành hai nhóm | Mở rộng | TV2 | Đặc tả | 15/12/2026 | db2d468 | Chỉ đặc tả | Thuộc phạm vi tầng Mở rộng, chỉ nêu trong báo cáo |
| 18 | Kiểm đồ và điều chỉnh trước khi tính tiền | Bắt buộc | TV4 | Unit, API | 25/12/2026 | PR kiểm đồ sát thực tế | Đạt | API trên CSDL thật 30/30 bước đạt (`backend/test/kich-ban/kb18.mjs`): yêu cầu thanh toán → Chờ thanh toán, trả dòng chưa phục vụ; tạm tính bị chặn khi còn món chưa phục vụ (409 `UNSERVED_LINES`) cho tới khi hủy món, và khi đồ trả chờ quầy bia (409 `RETURN_PENDING`); chưa kiểm đồ thì chưa lập được tạm tính, hóa đơn (409 `ITEMS_NOT_CHECKED`); kiểm đồ có mọi món, chỉ đơn vị có cờ được trả mới trả được, két nhập theo chai, trả quá số phục vụ → 400; thu ngân tự ghi đã kiểm → 403, có PIN quản ca thì ghi được; phục vụ không xác nhận thay quầy (403); tạm tính theo số quầy xác nhận (401.000đ), lập lại không đổi gì; in hai lần ra "In lần 2", mỗi lần một dòng nhật ký, in phiếu cũ sau khi gọi thêm thì 409 `PREBILL_STALE`; gọi thêm → phiên về Đang phục vụ, phiên bản dòng món tăng, tạm tính mới 448.000đ = hóa đơn (BR-E01–E05). Màn thanh toán gắn kiểm đồ từ #94 |
| 19 | Một khách thanh toán trước rồi rời bàn | Nên có | TV4 | Unit | 15/12/2026 | db2d468 | Đạt | `payment.services.spec.ts` A3: thu một phần, phiên không đóng (BR-E08); tách hóa đơn theo món chờ #95. Chạy lại 15/12 (`db2d468`): `vitest` payment, shift, order.service 146/146. |
| 20 | Chia đều hoặc tách bill theo món | Nên có | TV4 | Unit, API | 17/12/2026 | 4c7ae18 | Đạt | API trên CSDL thật 15/15 bước (`backend/test/kich-ban/kb20.mjs`): tách theo món, theo số tiền, chia đều 334.000 + 333.000 + 333.000, thuế chia theo tỷ lệ nhóm 6:4, đã thu thì không gộp lại, báo cáo thuế đủ hóa đơn (BR-E07, BR-H06). Unit: `invoice-math.spec.ts`, `billing-calculator.spec.ts`, `payment.services.spec.ts`. Lần 13/12 Chưa làm (chia đều chờ #34, cài ở #141) |
| 21 | Thanh toán kết hợp tiền mặt và chuyển khoản | Nên có | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts` V7, `billing-calculator.spec.ts` (BR-E09, BR-E11) |
| 22 | Khách gọi thêm sau khi nhận phiếu tạm tính | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `order.service.spec.ts` (BR-B01, BR-E05) |
| 23 | Chuyển khoản chưa thành công; khách bỏ về | Bắt buộc | TV4 | Unit, API | 16/12/2026 | 29abb49 | Đạt | Chạy lại trên main sau #110 và #116, CSDL seed mới. Đóng phiên thất thu: `backend/test/kich-ban/kb23.mjs` 19/19 bước đạt, 20/20 sau khi TV2 bổ sung kiểm tra VietQR (#102) (chuyển khoản Chờ xác nhận chưa tính vào đã thu, chặn thất thu khi còn chuyển khoản chờ, Thất bại, quản ca duyệt PIN, hóa đơn Thất thu giữ 50.000đ đã thu, bàn Chờ dọn rồi Trống; UC-F04 A3, BR-E16). Mã QR: thu ngân lấy được mã VietQR có số tiền và nội dung là mã hóa đơn (tài khoản thử theo P20), phục vụ bị chặn 403, giao dịch đã xác nhận thì không cấp mã nữa (409) |
| 24 | Hai thu ngân thao tác trên cùng hóa đơn | Bắt buộc | TV4 | Unit | 15/12/2026 | db2d468 | Đạt | `payment.services.spec.ts`: 409 `INVOICE_CHANGED`, chống trùng (BR-E12). Chạy lại 15/12 (`db2d468`): `vitest` payment, shift, order.service 146/146. |
| 25 | Thanh toán xong chưa rời bàn, gọi thêm | Bắt buộc | TV4 | Unit | 15/12/2026 | db2d468 | Đạt | `payment.services.spec.ts`, `order.service.spec.ts` (BR-B01, BR-E14, BR-E15). Chạy lại 15/12 (`db2d468`): `vitest` payment, shift, order.service 146/146. |
| 26 | Phát hiện sai hóa đơn sau khi thanh toán | Mở rộng | TV4 | Đặc tả | 12/12/2026 | 06d4af3 | Chỉ đặc tả | `docs/dac-ta/nhom-eh.md` UC-E05 |
| 27 | Nhân viên hết ca nhưng khách vẫn đang ăn | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | CSDL seed mới, phiên 1 (nay là bàn 1) còn món và hóa đơn OPEN. phucvu01 gửi bàn giao không chọn người nhận → 400 (BR-F04); chọn phucvu02 → lập biên bản, ca sang Đã bàn giao; phiên vẫn SERVING, dòng món và hóa đơn không đổi (BR-F03). Lệnh: `POST /api/shifts/current/handover`, `POST /api/shifts/:id/approve`. Chạy lại 15/12 (`db2d468`): `vitest` payment, shift, order.service 146/146. |
| 28 | Ca sau tiếp nhận yêu cầu chưa xử lý | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Biên bản có bàn, dòng món theo trạng thái (Sẵn sàng chưa mang, Đang làm, Đã gửi), hóa đơn chưa trả, chuyển khoản dư Chờ hoàn, yêu cầu hủy chờ xử lý (BR-F05); phucvu02 nhận ca khu vực 1 → biên bản xác nhận, phiên chuyển phụ trách (BR-F02); quản ca duyệt → ca Đã đóng. Khoản thu hộ, chênh lệch tiền của thu ngân đi theo chốt ca (UC-F03, kịch bản 31). Lệnh: `GET /api/handovers/pending`, `POST /api/shifts`, `POST /api/handovers/:id/confirm`, `POST /api/shifts/:id/approve`. |
| 29 | Mất mạng trong lúc gửi order | Bắt buộc | TV3 | API | 15/12/2026 | db2d468 | Đạt (API) | Gửi lại 5 lần song song cùng mã chống trùng: một order, một phiếu quầy (BR-B06). Phần "tự nối lại ≤ 10 giây": mã `realtime.ts` đặt tối đa 5 giây, chưa đo trên giao diện. Giao diện bản này tạo mã mới mỗi lần bấm Gửi nên bấm lại sau khi mất mạng vẫn có thể tạo order trùng; #133 đã sửa (giữ mã khi gửi lại), phần gửi lại trên giao diện chưa chạy lại |
| 30 | Gửi lại yêu cầu không tạo order trùng | Bắt buộc | TV3 | API | 15/12/2026 | db2d468 | Đạt | Gửi lại cùng mã: `reused: true`, vẫn một order (BR-B06). Giao diện: xem ghi chú kịch bản 29 |
| 31 | Quản ca kiểm tra lịch sử hủy món, chênh lệch tiền | Bắt buộc (nhật ký); Nên có (chốt ca) | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Nhật ký: chỉ quản ca xem (phục vụ 403), có người thực hiện, người duyệt, giờ máy chủ, thiết bị, trước/sau, lý do; sửa bằng SQL bị trigger chặn (BR-G05, BR-G10). Chốt ca: dư 600.000đ > P09 không giải trình → 400, có giải trình → lưu, quản ca xem và duyệt (BR-F06, F07). Chưa đủ BR-F08: báo cáo chưa có hủy món, miễn tiền vì UC-C02 chưa cài. Lệnh: `GET /api/audit`, `POST /api/shifts/current/cash-closing`, `GET /api/shifts/:id/cash-closing`. |

### Chạy lại nhóm F và G ngày 13/12/2026

Các dòng 27, 28 và 31 ở trên lưu lần kiểm tra API trước. Lần chạy mới trên bản TV1 cục bộ dựa trên `b87089a` và bản tích hợp thử đều đạt. Chạy `bash backend/test/check-shift.sh` từ gốc dự án sau khi cài phụ thuộc và tạo Prisma Client. Script tạo PostgreSQL 17 tạm, áp migration, nạp mẫu, chạy kiểm thử HTTP rồi dừng và xóa container tạm. Bài kiểm thử dùng chung một phiên A01 cho cả ba kịch bản.

| Mã | Kết quả E2E ngày 13/12 |
| --- | --- |
| 27 | Thiếu người nhận bị từ chối (400). Sau bàn giao và duyệt, trạng thái phiên, các order, dòng món và hóa đơn mẫu giữ nguyên. |
| 28 | Biên bản có món đang làm, món sẵn sàng, một yêu cầu hủy đang chờ và hóa đơn mở. Duyệt sớm bị từ chối (409). Phục vụ 02 nhận Tầng 1, phiên đổi người phụ trách, quản ca chốt thành công. |
| 31 | Phục vụ không đọc được nhật ký (403). Quản ca kiểm tra được người duyệt và lý do miễn tiền. Sổ thu ngân và chi tiết quản ca cùng ghi một phần hủy và một phần miễn tiền. Dư 600.000 đồng phải có giải trình. Thu ngân không được đọc bản chi tiết dành cho quản ca (403). |

Theo BR-F08, các khoản thu lấy theo mã ca thu ngân. Mục hủy và miễn tiền lấy theo thời gian tại quán từ lúc nhận đến trước lúc gửi chốt, do nhật ký dòng món không lưu mã ca thu ngân. Nếu hai thu ngân có ca trùng giờ, cùng một thao tác có thể xuất hiện ở cả hai danh sách. Các mục này chỉ dùng đối chiếu, không cộng trừ lần nữa vào tiền thu.

## 4. Tổng hợp

Ngày 16/12/2026, TV2 cập nhật KB1–5 và 14–16 trên `a5dd229`, KB23 trên `29abb49`. Ngày 17/12/2026, TV4 cập nhật KB20 trên `4c7ae18`. Các dòng khác giữ kết quả của nhóm trong #134.

| Tầng | Số kịch bản | Đạt | Không đạt | Chưa làm | Chỉ đặc tả |
| --- | --- | --- | --- | --- | --- |
| Bắt buộc | 20 | 20 | 0 | 0 | – |
| Nên có | 9 | 9 | 0 | 0 | – |
| Mở rộng | 2 | – | – | – | 2 |

Kịch bản 31 tính vào Bắt buộc (phần nhật ký); phần chốt ca ghi trong cột Ghi chú.

KB29 đạt ở mức API, phần giao diện ghi riêng tại bảng kết quả.

TV5 chạy bù ngày 15/12. Kết quả E2E sau khi merge thay thế các dòng TV2 của lần chạy đó.
