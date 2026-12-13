# Kiểm thử theo 31 kịch bản nghiệm thu

Người điều phối: TV5 · Việc 13 (issue #37) · Hạn 12/12/2026 · Cập nhật: 12/12/2026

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
| 1 | Khách đến trực tiếp khi còn bàn | Bắt buộc | TV2 |  |  |  |  |  |
| 2 | Khách đến khi hết bàn | Bắt buộc | TV2 |  |  |  |  |  |
| 3 | Đoàn 30 người đặt nhiều bàn | Nên có | TV2 | | 13/12/2026 | MÃ_COMMIT | Chưa làm | Module đặt bàn chưa cài đặt (reservation.module.ts rỗng); chỉ có đặc tả UC-A01–A03 |
| 4 | Khách đặt bàn đến muộn hoặc không đến | Nên có | TV2 | | 13/12/2026 | MÃ_COMMIT | Chưa làm | Như kịch bản 3 (BR-A07) |
| 5 | Khách thay đổi số người | Nên có | TV2 | | 13/12/2026 | MÃ_COMMIT | Chưa làm | Chưa có đặt bàn và thêm bàn vào phiên đang mở; mở phiên nhiều bàn (UC-A04 A3) đã có |
| 6 | Hai nhân viên cùng gọi món cho một bàn | Bắt buộc | TV3 |  |  |  |  |  |
| 7 | Một món chỉ phục vụ được một phần | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Đạt | Ngô chiên 3: làm 1, phục vụ 1; `POST /order-lines/{id}/cancel-requests` 2 phần "Hết món" → bếp `POST /cancel-requests/{id}/station-response` dừng 2 → Đã phục vụ 1, đã hủy 2; tạm tính chỉ tính 1 phần (BR-C01, BR-C03, BR-E03) |
| 8 | Khách gọi thêm bia nhiều lần | Bắt buộc | TV3 |  |  |  |  |  |
| 9 | Khách đổi món đang chế biến | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Không đạt | Đạt: Đang làm, bếp dừng 1/2 → phần còn lại hỏi khách (`/decision`) → quản ca duyệt (`/approval`); Sẵn sàng → quản ca duyệt, không duyệt thì vẫn phục vụ, tính tiền (BR-C04, BR-C06). Chưa đạt: dòng cũ không liên kết dòng mới (BR-C05, `replacesId` chưa cài). #100 |
| 10 | Bếp/quầy báo hết món sau khi đã nhận order | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Không đạt | Đạt ở API: `PATCH /menu-items/{id}/availability` → gọi mới 409 (BR-B03), trả danh sách dòng đã gửi chưa làm (BR-B10), hủy "Hết món" được (BR-C03). Chưa đạt: màn phục vụ chưa hiện danh sách dòng bị ảnh hưởng. #100 |
| 11 | Nhân viên mang nhầm món | Bắt buộc | TV5 | API | 12/12/2026 | 4ba145d | Không đạt | Đạt: không ghi phục vụ cho món mang nhầm, hủy "Phục vụ nhầm" (quản ca duyệt), gọi lại cho bếp làm (BR-C09); miễn tiền qua `POST /order-lines/{id}/waive` (BR-C10). Chưa đạt: chưa chuyển được phần đã dùng sang phiên của bàn nhận nhầm. #100 |
| 12 | Khách trả lại bia chưa mở | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `return-request.service.spec.ts`, `billing-calculator.spec.ts` V4, V5 (BR-C08, BR-E03, BR-E04) |
| 13 | Khách quét QR xem món; QR phiên đã đóng | Nên có | TV3 |  |  |  |  |  |
| 14 | Khách chuyển bàn khi món đang chế biến | Bắt buộc | TV2 |  |  |  |  |  |
| 15 | Ghép nhiều bàn cho một đoàn | Nên có | TV2 | | 13/12/2026 | MÃ_COMMIT | Chưa làm | Ghép thêm bàn vào phiên đang mở chưa cài đặt; mở phiên trên nhiều bàn một lúc đã có (POST /api/sessions) |
| 16 | Hai nhóm đang ăn muốn gộp chung | Nên có | TV2 | | 13/12/2026 | MÃ_COMMIT | Chưa làm | Gộp phiên chưa cài đặt (BR-D04–D06) |
| 17 | Một nhóm tách thành hai nhóm | Mở rộng | TV2 | Đặc tả | 13/12/2026 | MÃ_COMMIT | Chỉ đặc tả | Đặc tả tách phiên trong nhom-adf.md (BR-D07, BR-D08), không cài đặt |
| 18 | Kiểm đồ và điều chỉnh trước khi tính tiền | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Không đạt | Màn thanh toán chưa gắn kiểm đồ, tạm tính lập được khi còn đồ trả chờ (BR-E02); đã sửa ở #94 (đã merge), chờ chạy lại |
| 19 | Một khách thanh toán trước rồi rời bàn | Nên có | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts` A3: thu một phần, phiên không đóng (BR-E08); tách hóa đơn theo món chờ #95 |
| 20 | Chia đều hoặc tách bill theo món | Nên có | TV4 |  | 12/12/2026 | 06d4af3 | Chưa làm | Tách theo món trong #95 (chờ merge); chia đều chưa làm (#34) |
| 21 | Thanh toán kết hợp tiền mặt và chuyển khoản | Nên có | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts` V7, `billing-calculator.spec.ts` (BR-E09, BR-E11) |
| 22 | Khách gọi thêm sau khi nhận phiếu tạm tính | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `order.service.spec.ts` (BR-B01, BR-E05) |
| 23 | Chuyển khoản chưa thành công; khách bỏ về | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Không đạt | Đạt phần chuyển khoản Chờ xác nhận, Thất bại, quá P08. Thiếu: mã QR trên màn thu ngân; đóng phiên thất thu (UC-F04 A3, BR-E16) |
| 24 | Hai thu ngân thao tác trên cùng hóa đơn | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts`: 409 `INVOICE_CHANGED`, chống trùng (BR-E12) |
| 25 | Thanh toán xong chưa rời bàn, gọi thêm | Bắt buộc | TV4 | Unit | 12/12/2026 | 06d4af3 | Đạt | `payment.services.spec.ts`, `order.service.spec.ts` (BR-B01, BR-E14, BR-E15) |
| 26 | Phát hiện sai hóa đơn sau khi thanh toán | Mở rộng | TV4 | Đặc tả | 12/12/2026 | 06d4af3 | Chỉ đặc tả | `docs/dac-ta/nhom-eh.md` UC-E05 |
| 27 | Nhân viên hết ca nhưng khách vẫn đang ăn | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | CSDL seed mới, phiên 1 bàn A01 còn món và hóa đơn OPEN. phucvu01 gửi bàn giao không chọn người nhận → 400 (BR-F04); chọn phucvu02 → lập biên bản, ca sang Đã bàn giao; phiên vẫn SERVING, dòng món và hóa đơn không đổi (BR-F03). Lệnh: `POST /api/shifts/current/handover`, `POST /api/shifts/:id/approve`. |
| 28 | Ca sau tiếp nhận yêu cầu chưa xử lý | Bắt buộc | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Biên bản có bàn, dòng món theo trạng thái (Sẵn sàng chưa mang, Đang làm, Đã gửi), hóa đơn chưa trả, chuyển khoản dư Chờ hoàn, yêu cầu hủy chờ xử lý (BR-F05); phucvu02 nhận ca khu vực 1 → biên bản xác nhận, phiên chuyển phụ trách (BR-F02); quản ca duyệt → ca Đã đóng. Khoản thu hộ, chênh lệch tiền của thu ngân đi theo chốt ca (UC-F03, kịch bản 31). Lệnh: `GET /api/handovers/pending`, `POST /api/shifts`, `POST /api/handovers/:id/confirm`, `POST /api/shifts/:id/approve`. |
| 29 | Mất mạng trong lúc gửi order | Bắt buộc | TV3 |  |  |  |  |  |
| 30 | Gửi lại yêu cầu không tạo order trùng | Bắt buộc | TV3 |  |  |  |  |  |
| 31 | Quản ca kiểm tra lịch sử hủy món, chênh lệch tiền | Bắt buộc (nhật ký); Nên có (chốt ca) | TV1 | API | 10/12/2026 | 6d38f62 | Đạt | Nhật ký: chỉ quản ca xem (phục vụ 403), có người thực hiện, người duyệt, giờ máy chủ, thiết bị, trước/sau, lý do; sửa bằng SQL bị trigger chặn (BR-G05, BR-G10). Chốt ca: dư 600.000đ > P09 không giải trình → 400, có giải trình → lưu, quản ca xem và duyệt (BR-F06, F07). Chưa đủ BR-F08: báo cáo chưa có hủy món, miễn tiền vì UC-C02 chưa cài. Lệnh: `GET /api/audit`, `POST /api/shifts/current/cash-closing`, `GET /api/shifts/:id/cash-closing`. |

## 4. Tổng hợp

Điền sau khi chạy xong (TV5).

| Tầng | Số kịch bản | Đạt | Không đạt | Chưa làm | Chỉ đặc tả |
| --- | --- | --- | --- | --- | --- |
| Bắt buộc | 20 | 8 | 5 | 0 | – |
| Nên có | 9 | 2 | 0 | 1 | – |
| Mở rộng | 2 | – | – | – | 1 |

Kịch bản 31 tính vào Bắt buộc (phần nhật ký); phần chốt ca ghi trong cột Ghi chú.

Chưa có kết quả (tính đến 12/12): 1–5, 14–17 (TV2); 6, 8, 13, 29, 30 (TV3).
