# Đặc tả use case nhóm Đặt bàn và bàn (TV2)

Việc 5 (#6) · TV2 · Hạn 03/12/2026 · Cập nhật 04/12/2026 · Theo mục 1 của mẫu `04-mau-use-case-dang-nhap.md`

## 0. Phạm vi và quy ước

TV2 phụ trách 9 use case của nhóm A (đặt bàn, đón khách), D (chuyển, ghép, tách bàn) và F (kết thúc phiên, dọn bàn). ★ là use case chính, sẽ vẽ đủ biểu đồ ở việc 6–7 (A04, D01); các use case còn lại chỉ cần đặc tả như dưới đây.

| Mã | Use case | NV | Tác nhân chính | Tầng | Quy tắc chính |
| --- | --- | --- | --- | --- | --- |
| UC-A01 | Tiếp nhận đặt bàn | NV18 | Phục vụ, thu ngân | Nên có, ưu tiên 1 | BR-A01–A04 |
| UC-A02 | Thay đổi, hủy đặt bàn | NV19 | Phục vụ, thu ngân | Nên có | BR-A02, A03, A05, A06 |
| UC-A03 | Xử lý khách đặt đến muộn, không đến | NV20 | Phục vụ, quản ca | Nên có | BR-A07, P01 |
| UC-A04 ★ | Đón khách, mở phiên | NV02 | Phục vụ | Bắt buộc | BR-A04, A08–A11, D09 |
| UC-D01 ★ | Chuyển bàn | NV23 | Phục vụ, thu ngân | Bắt buộc | BR-D01, D02, D09 |
| UC-D02 | Ghép bàn, gộp phiên | NV24 | Phục vụ, thu ngân | Nên có, ưu tiên 4 | BR-D03–D06 |
| UC-D03 | Tách phiên | NV25 | Phục vụ, thu ngân | Mở rộng (chỉ đặc tả) | BR-D07, D08 |
| UC-F04 | Kết thúc phiên | NV15 | Phục vụ, thu ngân | Bắt buộc | BR-E14, E16 |
| UC-F05 | Dọn bàn | NV16 | Phục vụ, thu ngân | Bắt buộc | BR-F10 |

**Điều kiện chung cho mọi use case dưới đây** (không nhắc lại ở từng bảng): nhân viên đã đăng nhập (UC-G01), đang trong một ca đã nhận (BR-F01) và có quyền thao tác theo ma trận phân quyền, kiểm ở backend (BR-G01). Mọi mốc thời gian lấy theo đồng hồ máy chủ (BR-G10).

**Trạng thái dùng trong đặc tả** (theo mục 6 tổng quan): Bàn = Trống, Có khách, Chờ dọn (và Ngừng sử dụng do quản lý đặt). Đặt bàn = Đã đặt, Đã nhận khách, Đã hủy, Không đến. Phiên phục vụ = Đang phục vụ, Chờ thanh toán, Đã thanh toán, Đã đóng.

**Cách đọc:** chữ **in đậm** trong luồng chính là danh từ sẽ thành lớp thực thể ở bước phân tích; A1, A2… là luồng thay thế, ghi bước bị rẽ nhánh; mã BR, P, NFR lấy đúng từ tab Quy tắc nghiệp vụ và tổng quan.

**Tên lớp theo `CLAUDE.md` (PR #47):** Đặt bàn = `Reservation` (trong đặc tả này gọi là “lượt đặt bàn”), Bàn = `Table`, Phiên phục vụ = `ServiceSession`, Bàn của phiên = `SessionTable` (có giờ vào/ra bàn), Nhật ký thao tác = `AuditLog` (BR-G05). “Bàn giữ của lượt đặt” là liên kết nhiều–nhiều giữa `Reservation` và `Table`, chưa phải lớp riêng; tên bảng nối chốt ở ERD (việc 8, #15).

## 1. UC-A01 Tiếp nhận đặt bàn (NV18)

| Mục | Nội dung |
| --- | --- |
| Tên | Tiếp nhận đặt bàn |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có mọi quyền của hai vai này) |
| Mục đích | Ghi nhận lượt hẹn của một khách hoặc một đoàn và giữ bàn cho đúng khung giờ |
| Tiền điều kiện | Điều kiện chung; khu vực và bàn đã được khai báo với sức chứa |
| Hậu điều kiện (thành công) | Một **lượt đặt bàn** ở trạng thái Đã đặt được lưu, giữ một hoặc nhiều bàn trong khung giờ; trạng thái hiện tại của các bàn không đổi (BR-A04) |
| Hậu điều kiện (thất bại) | Không tạo lượt đặt, không bàn nào bị giữ |

### Luồng sự kiện chính

1. Khách gọi điện, nhắn Zalo hoặc đến quán; nhân viên chọn “Đặt bàn mới”, hệ thống hiển thị biểu mẫu đặt bàn.
2. Nhân viên nhập **tên người đặt**, **số điện thoại**, **số khách**, **giờ đến** và ghi chú (tùy chọn); báo khách rằng số điện thoại chỉ dùng để liên hệ về lượt đặt và bị xóa sau thời hạn lưu (P12).
3. Hệ thống kiểm tra bốn thông tin bắt buộc đã đủ và hợp lệ (BR-A01).
4. Hệ thống tính **khung giờ giữ bàn** = [giờ đến, giờ đến + P02 + P03) và liệt kê các **bàn** chưa bị giữ cho lượt đặt khác có khung giờ chồng nhau (BR-A03).
5. Nhân viên chọn một hoặc nhiều bàn, hoặc nhận gợi ý của hệ thống, sao cho tổng **sức chứa** ≥ số khách (BR-A02).
6. Hệ thống kiểm tra lại BR-A02, BR-A03, lưu **lượt đặt bàn** ở trạng thái Đã đặt và giữ các bàn đã chọn trong khung giờ; trạng thái hiện tại của bàn không đổi (BR-A04).
7. Hệ thống báo đặt thành công và hiển thị tóm tắt (tên, số điện thoại, giờ, các bàn) để nhân viên đọc lại cho khách. Use case kết thúc.

### Luồng thay thế

- **A1 – Thiếu hoặc sai thông tin** (bước 3): hệ thống báo rõ ô còn thiếu hoặc không hợp lệ (ví dụ số khách không phải số nguyên dương, giờ đến đã qua), quay lại bước 2.
- **A2 – Không còn bàn trống trong khung giờ** (bước 4): hệ thống đề xuất giờ gần nhất còn bàn hoặc kết hợp nhiều bàn; nhân viên đổi giờ, đổi số khách rồi quay lại bước 2, hoặc dừng và báo khách không nhận được.
- **A3 – Sức chứa chưa đủ** (bước 5): hệ thống báo tổng sức chứa đang thiếu bao nhiêu chỗ, yêu cầu chọn thêm bàn, quay lại bước 5.
- **A4 – Bàn vừa bị giữ bởi lượt đặt khác** (bước 6, hai nhân viên đặt cùng lúc): hệ thống báo bàn không còn, làm mới danh sách, quay lại bước 4. Không lưu lượt đặt nào trùng khung giờ.
- **A5 – Hủy**: nhân viên đóng biểu mẫu, use case kết thúc, không lưu gì.

### Yêu cầu đặc biệt

- Lượt đặt có đủ tên, số điện thoại, số khách, giờ đến (BR-A01); không giữ cùng một bàn cho hai lượt có khung giờ chồng nhau, khung giờ tính theo P02 (240 phút) và P03 (30 phút) (BR-A03); tổng sức chứa các bàn giữ ≥ số khách (BR-A02).
- Lịch đặt không khóa bàn từ đầu ngày: bàn chỉ không xếp cho khách vãng lai từ P04 trước giờ đặt (BR-A04).
- Chỉ thu tên và số điện thoại; số điện thoại mã hóa trong CSDL, người không có quyền đặt bàn hoặc quản ca thấy dạng che (BR-G06); tự xóa sau P12 = 90 ngày, tên giữ dạng viết tắt (BR-G07).
- Đặt cọc thuộc tầng Mở rộng (BR-A12), không có trong use case này.
- Kịch bản nghiệm thu 3 (đoàn 30 người đặt nhiều bàn).

**Thuật ngữ chính (Glossary):** Lượt đặt bàn, Khung giờ giữ bàn, Sức chứa, Bàn giữ, Tham số P02/P03/P04/P12.

## 2. UC-A02 Thay đổi, hủy đặt bàn (NV19)

| Mục | Nội dung |
| --- | --- |
| Tên | Thay đổi, hủy đặt bàn |
| Tác nhân chính | Nhân viên phục vụ, thu ngân |
| Mục đích | Sửa giờ, số khách, bàn giữ của một lượt đặt, hoặc hủy lượt đặt và trả lại bàn |
| Tiền điều kiện | Điều kiện chung; lượt đặt tồn tại và đang ở trạng thái Đã đặt |
| Hậu điều kiện (thành công) | Lượt đặt được cập nhật và vẫn thỏa BR-A02, BR-A03; hoặc chuyển sang Đã hủy và các bàn giữ được giải phóng ngay |
| Hậu điều kiện (thất bại) | Lượt đặt giữ nguyên như trước |

### Luồng sự kiện chính (thay đổi)

1. Nhân viên mở danh sách **lượt đặt bàn** và tìm theo tên, số điện thoại hoặc giờ đến (số điện thoại hiện đầy đủ cho người có quyền đặt bàn, BR-G06).
2. Hệ thống hiển thị chi tiết lượt đặt đã chọn.
3. Nhân viên chọn “Sửa” và đổi **giờ đến**, **số khách**, danh sách **bàn giữ** hoặc ghi chú.
4. Hệ thống kiểm tra lại tổng **sức chứa** ≥ số khách (BR-A02) và không chồng khung giờ với lượt đặt khác, bỏ qua chính lượt đang sửa (BR-A03, BR-A05).
5. Hệ thống lưu thay đổi, cập nhật các bàn giữ và báo thành công. Use case kết thúc.

### Luồng thay thế

- **A1 – Không tìm thấy lượt đặt** (bước 1): hệ thống báo không có kết quả, nhân viên đổi từ khóa hoặc thoát.
- **A2 – Lượt đặt không còn ở trạng thái Đã đặt** (bước 2): lượt đã ở trạng thái Đã nhận khách, Đã hủy hoặc Không đến thì hệ thống chỉ cho xem, không cho sửa hay hủy.
- **A3 – Không đạt kiểm tra** (bước 4): hệ thống đề xuất bàn hoặc giờ khác (BR-A05); nhân viên chọn đề xuất rồi quay lại bước 4, hoặc giữ nguyên lượt đặt cũ.
- **A4 – Hủy đặt** (bước 3): nhân viên chọn “Hủy đặt”, chọn lý do và xác nhận; hệ thống đổi lượt đặt sang Đã hủy, giải phóng ngay các bàn giữ và không xóa bản ghi (BR-A06). Use case kết thúc.
- **A5 – Đã quá giờ đến cộng P01** (bước 2): hệ thống chuyển nhân viên sang UC-A03 để xử lý khách đến muộn hoặc không đến.

### Yêu cầu đặc biệt

- Đổi giờ hoặc số khách phải kiểm lại BR-A02 và BR-A03 (BR-A05); hủy thì giải phóng bàn ngay, không xóa bản ghi (BR-A06).
- Số điện thoại che hoặc hiện theo quyền (BR-G06).
- Kịch bản nghiệm thu 5 (khách thay đổi số người trước khi đến).

**Thuật ngữ chính:** Lượt đặt bàn, Bàn giữ, Trạng thái lượt đặt (Đã đặt, Đã nhận khách, Đã hủy, Không đến).

## 3. UC-A03 Xử lý khách đặt đến muộn, không đến (NV20)

| Mục | Nội dung |
| --- | --- |
| Tên | Xử lý khách đặt đến muộn, không đến |
| Tác nhân chính | Nhân viên phục vụ, quản ca |
| Mục đích | Giữ bàn một thời gian hợp lý cho khách đến muộn, quá hạn thì ghi Không đến và trả bàn cho khách khác |
| Tiền điều kiện | Điều kiện chung; có lượt đặt ở trạng thái Đã đặt đã quá giờ đến |
| Hậu điều kiện (thành công) | Lượt đặt chuyển sang Không đến và các bàn giữ được giải phóng, hoặc được gia hạn giữ bàn một lần |
| Hậu điều kiện (thất bại) | Lượt đặt giữ nguyên, bàn vẫn bị giữ cho tới khi nhân viên xử lý |

### Luồng sự kiện chính

1. Hệ thống phát hiện **lượt đặt bàn** đang Đã đặt mà **giờ đến** + P01 đã qua, khách chưa được đón; hệ thống báo cho nhân viên phụ trách khu vực và quản ca (BR-A07).
2. Nhân viên mở lượt đặt, xem tên, số điện thoại, các bàn giữ.
3. Nhân viên liên hệ khách (gọi điện hoặc nhắn tin, ngoài hệ thống) nhưng khách không đến hoặc không liên lạc được.
4. Nhân viên chọn “Không đến” và xác nhận.
5. Hệ thống đổi lượt đặt sang **Không đến**, ghi người xác nhận và thời điểm, các **bàn giữ** hết bị giữ và xếp được cho khách khác (BR-A07). Use case kết thúc.

### Luồng thay thế

- **A1 – Khách báo sẽ đến muộn** (bước 3): nhân viên chọn “Gia hạn”; hệ thống giữ bàn thêm một khoảng P01 và đặt lại mốc cảnh báo. Chỉ gia hạn được một lần (BR-A07); quá hạn lần hai chỉ còn “Không đến”.
- **A2 – Khách đến trong lúc chờ** (bước 3): nhân viên chuyển sang UC-A04 để đón khách đã đặt và mở phiên.
- **A3 – Khách gọi hủy** (bước 3): nhân viên chuyển sang UC-A02, luồng hủy đặt (A4 của UC-A02), bỏ qua A5.
- **A4 – Nhân viên chưa xử lý** (bước 1): hệ thống tiếp tục nhắc; bàn vẫn bị giữ cho tới khi nhân viên xác nhận, không tự giải phóng.

### Yêu cầu đặc biệt

- Thời gian giữ bàn khi khách đến muộn là P01 (mặc định 20 phút); hệ thống chỉ báo, nhân viên là người xác nhận (BR-A07).
- Tiền cọc của khách không đến xử lý theo chính sách quán (BR-A12, tầng Mở rộng, chỉ nêu trong báo cáo).
- Kịch bản nghiệm thu 4.

**Thuật ngữ chính:** Lượt đặt bàn, P01 (thời gian giữ bàn), Không đến, Gia hạn.

## 4. UC-A04 ★ Đón khách, mở phiên (NV02)

| Mục | Nội dung |
| --- | --- |
| Tên | Đón khách, mở phiên |
| Tác nhân chính | Nhân viên phục vụ (thu ngân, quản ca có quyền tương tự) |
| Mục đích | Xếp khách vào bàn và mở một **phiên phục vụ** để bắt đầu gọi món |
| Tiền điều kiện | Điều kiện chung; nhân viên đang phụ trách khu vực; sơ đồ bàn có dữ liệu |
| Hậu điều kiện (thành công) | Một **phiên phục vụ** ở trạng thái Đang phục vụ được tạo, gắn với một hoặc nhiều bàn, có số khách (≥ 1) và nhân viên phụ trách; các bàn sang Có khách; nếu khách đã đặt thì lượt đặt sang Đã nhận khách; hệ thống sinh mã QR của phiên (BR-B12, khi cài NV31) |
| Hậu điều kiện (thất bại) | Không có phiên mới, trạng thái các bàn giữ nguyên |

### Luồng sự kiện chính (khách vãng lai)

1. Khách đến quán; nhân viên chọn “Đón khách” trên **sơ đồ bàn**, hệ thống hiển thị các **bàn** theo khu vực kèm trạng thái.
2. Nhân viên nhập **số khách** (≥ 1) và hỏi nhu cầu về vị trí.
3. Hệ thống lọc các bàn Trống, không bị giữ cho lượt đặt sắp tới (từ P04 trước giờ đặt, BR-A04) và đủ **sức chứa**, rồi đề xuất.
4. Nhân viên chọn bàn phù hợp (một bàn, hoặc nhiều bàn liền kề nếu đoàn đông).
5. Hệ thống kiểm tra mọi bàn đã chọn đang Trống (BR-A10) và chưa thuộc phiên đang mở nào (BR-D09).
6. Nhân viên xác nhận mở phiên.
7. Hệ thống tạo **phiên phục vụ** Đang phục vụ, ghi số khách, các bàn, nhân viên phụ trách và giờ mở; chuyển các bàn sang **Có khách**; sinh mã QR của phiên.
8. Hệ thống mở màn hình bàn của phiên để nhân viên gọi món (UC-B01). Use case kết thúc.

### Luồng thay thế

- **A1 – Khách đã đặt bàn** (bước 1–3): nhân viên chọn “Khách đã đặt”, tìm **lượt đặt bàn** theo tên, số điện thoại hoặc giờ; hệ thống hiển thị các bàn giữ. Nếu các bàn đang Trống thì nhân viên xác nhận, rồi tiếp tục từ bước 5; phiên nhận đủ các bàn giữ và lượt đặt sang **Đã nhận khách** (BR-A09).
- **A2 – Khách đặt đến sớm** (A1): bàn giữ đang Trống thì dùng bàn giữ; đang có khách hoặc Chờ dọn thì hệ thống đề xuất bàn Trống khác đủ sức chứa (BR-A08).
- **A3 – Khách đông hơn sức chứa** (bước 3, 4): hệ thống đề xuất thêm bàn Trống liền kề vào phiên (BR-A11, BR-D03); không đủ bàn thì chuyển sang A4.
- **A4 – Hết bàn phù hợp** (bước 3): hệ thống báo khách chờ hoặc từ chối; không mở phiên trên bàn đang có khách hoặc đang được giữ (BR-A04, BR-A11, BR-D09). Use case kết thúc, không tạo phiên.
- **A5 – Bàn vừa được người khác mở** (bước 5, hai thiết bị cùng chọn một bàn): hệ thống báo bàn đã có phiên, làm mới sơ đồ, quay lại bước 3.
- **A6 – Số khách không hợp lệ** (bước 2): hệ thống yêu cầu nhập số khách ≥ 1 (BR-A10), quay lại bước 2.
- **A7 – Hủy**: nhân viên đóng màn hình đón khách, use case kết thúc, không ghi gì.

### Yêu cầu đặc biệt

- Chỉ mở phiên trên bàn Trống; mọi phiên ghi số khách ≥ 1 và nhân viên phụ trách (BR-A10). Mỗi bàn tại một thời điểm thuộc tối đa một phiên đang mở (BR-D09), kiểm ở backend để hai nhân viên không mở trùng.
- Bàn đã đặt không xếp cho khách vãng lai từ P04 = 60 phút trước giờ đặt (BR-A04).
- Đón khách đã đặt thì phiên nhận đủ các bàn giữ (BR-A09).
- Phản hồi ≤ 1 giây (NFR02); chữ ≥ 16px, nút ≥ 44px, trạng thái bàn phân biệt bằng cả màu và chữ (NFR09); sơ đồ bàn cập nhật theo thời gian thực khi trạng thái bàn đổi.
- Kịch bản nghiệm thu 1, 2 và 5 (đón khách, hết bàn, khách đông hơn).

**Thuật ngữ chính:** Phiên phục vụ, Bàn, Sơ đồ bàn, Sức chứa, Số khách, Lượt đặt bàn, Khách vãng lai, Nhân viên phụ trách.

## 5. UC-D01 ★ Chuyển bàn (NV23)

| Mục | Nội dung |
| --- | --- |
| Tên | Chuyển bàn |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có quyền tương tự) |
| Mục đích | Chuyển khách của một phiên sang bàn khác mà giữ nguyên toàn bộ order, không để bếp/quầy làm trùng |
| Tiền điều kiện | Điều kiện chung; có phiên đang mở (chưa Đã đóng) gắn với bàn nguồn |
| Hậu điều kiện (thành công) | Phiên gắn sang **bàn đích** (Có khách); **bàn nguồn** sang Chờ dọn; order và dòng món giữ nguyên; bếp/quầy nhận vị trí mới của các dòng món chưa phục vụ; mã QR và người phụ trách phiên giữ nguyên, kể cả khi bàn đích ở khu vực khác (BR-B12, BR-D01); nhật ký (`AuditLog`) ghi người chuyển, thời điểm, thiết bị, bàn cũ và mới, lý do (BR-G05) |
| Hậu điều kiện (thất bại) | Phiên vẫn ở bàn nguồn, không có thay đổi nào |

### Luồng sự kiện chính

1. Nhân viên chọn **bàn** đang Có khách trên **sơ đồ bàn** rồi chọn “Chuyển bàn”; hệ thống hiển thị **phiên phục vụ** của bàn đó (số khách, các dòng món đang chờ).
2. Hệ thống liệt kê các bàn Trống, không bị giữ cho lượt đặt sắp tới (BR-D01, BR-A04) và đủ **sức chứa** cho số khách.
3. Nhân viên chọn **bàn đích** và chọn lý do chuyển.
4. Hệ thống kiểm tra bàn đích vẫn Trống và chưa thuộc phiên nào (BR-D09).
5. Nhân viên xác nhận chuyển.
6. Hệ thống gắn phiên sang bàn đích, đổi bàn đích sang **Có khách** và bàn nguồn sang **Chờ dọn** (BR-D01); không tạo lại order, các dòng món chưa phục vụ được cập nhật vị trí mới (BR-D02).
7. Hệ thống thông báo vị trí mới cho bếp/quầy (BR-D02), ghi **nhật ký thao tác** (BR-G05) và cập nhật sơ đồ bàn. Use case kết thúc.

### Luồng thay thế

- **A1 – Không có bàn đích phù hợp** (bước 2): hệ thống báo không còn bàn Trống đủ sức chứa; use case kết thúc, phiên ở lại bàn cũ.
- **A2 – Nhân viên chọn bàn đang có khách** (bước 3): hệ thống từ chối và không bao giờ gộp tự động (BR-D04); gợi ý dùng UC-D02 nếu muốn ghép hoặc gộp.
- **A3 – Bàn đích đang được giữ cho lượt đặt sắp tới** (bước 3): hệ thống từ chối kèm giờ đặt (BR-D01, BR-A04); nhân viên chọn bàn khác.
- **A4 – Bàn đích vừa bị người khác dùng** (bước 4, hai nhân viên cùng thao tác): hệ thống báo, làm mới danh sách, quay lại bước 2 (BR-D09).
- **A5 – Phiên có nhiều bàn** (bước 1): nhân viên chọn bàn nguồn cần chuyển; chỉ bàn đó rời phiên sang bàn đích, các bàn còn lại giữ nguyên trong phiên.
- **A6 – Phiên đã đóng hoặc bàn không có phiên** (bước 1): hệ thống không cho chuyển.
- **A7 – Hủy**: nhân viên đóng màn hình, use case kết thúc, không ghi gì.

### Yêu cầu đặc biệt

- Chỉ chuyển tới bàn Trống không bị giữ; bàn cũ sang Chờ dọn, không về Trống ngay (BR-D01); không tạo lại order, chỉ cập nhật vị trí (BR-D02); một bàn thuộc tối đa một phiên mở (BR-D09).
- Ghi nhật ký chỉ-ghi-thêm: ai, lúc nào, thiết bị, trước/sau, lý do (BR-G05).
- Bếp/quầy thấy vị trí mới trong ≤ 2 giây ở 95% lượt (NFR01); thao tác phản hồi ≤ 1 giây (NFR02).
- Kịch bản nghiệm thu 14 (chuyển bàn khi món đang chế biến).

**Thuật ngữ chính:** Phiên phục vụ, Bàn nguồn, Bàn đích, Chờ dọn, Nhật ký thao tác (`AuditLog`), Dòng món.

## 6. UC-D02 Ghép bàn, gộp phiên (NV24)

| Mục | Nội dung |
| --- | --- |
| Tên | Ghép bàn, gộp phiên |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có quyền tương tự); đại diện hai nhóm khách khi gộp |
| Mục đích | Thêm bàn Trống vào phiên đang có khách (đoàn mở rộng), hoặc gộp hai phiên đang phục vụ thành một |
| Tiền điều kiện | Điều kiện chung; có phiên đang mở |
| Hậu điều kiện (thành công) | Ghép: các bàn thêm sang Có khách, mọi bàn của phiên dùng chung order và hóa đơn. Gộp: order và khoản đã thanh toán của phiên bị gộp chuyển sang phiên còn lại, phiên bị gộp đóng với lý do “đã gộp”, lịch sử giữ nguyên |
| Hậu điều kiện (thất bại) | Phiên và bàn giữ nguyên |

### Luồng sự kiện chính (ghép thêm bàn vào phiên)

1. Nhân viên chọn **phiên phục vụ** đang mở và chọn “Ghép bàn”.
2. Hệ thống liệt kê các bàn Trống không bị giữ cho lượt đặt sắp tới.
3. Nhân viên chọn một hoặc nhiều **bàn** cần thêm và chọn lý do.
4. Hệ thống kiểm tra các bàn thêm đang Trống và chưa thuộc phiên nào (BR-D03, BR-D09).
5. Nhân viên xác nhận.
6. Hệ thống thêm các bàn vào phiên, đổi chúng sang **Có khách**; mọi bàn của phiên dùng chung **order** và **hóa đơn** (BR-D03); ghi **nhật ký thao tác** (BR-G05) và cập nhật sơ đồ bàn. Use case kết thúc.

### Luồng thay thế

- **A1 – Gộp hai phiên** (bước 1, nhân viên chọn “Gộp phiên”): (1) nhân viên chọn phiên bị gộp và phiên còn lại, cả hai đang phục vụ; (2) hệ thống kiểm tra không phiên nào có hóa đơn đang thanh toán dở (BR-D06), rồi hiển thị tóm tắt order và khoản đã thanh toán sẽ chuyển; (3) nhân viên và đại diện của hai nhóm khách cùng xác nhận (BR-D04); (4) hệ thống chuyển toàn bộ order và khoản đã thanh toán của phiên bị gộp sang phiên còn lại, cộng số khách của hai phiên, đóng phiên bị gộp với lý do “đã gộp” và giữ nguyên lịch sử (BR-D05), mã QR dùng mã của phiên còn lại (BR-B12), ghi nhật ký (BR-G05). Use case kết thúc.
- **A2 – Bàn thêm không Trống** (bước 4): hệ thống từ chối; không tự gộp khi chuyển vào bàn đang có khách (BR-D04); hướng dẫn dùng luồng A1 nếu hai nhóm muốn ngồi chung.
- **A3 – Có hóa đơn đang thanh toán dở** (A1, bước 2): hệ thống từ chối gộp (BR-D06), nhân viên chờ thanh toán xong hoặc hủy.
- **A4 – Một bên không đồng ý** (A1, bước 3): không gộp, use case kết thúc.
- **A5 – Phiên đã đóng** (bước 1): hệ thống không cho ghép hoặc gộp.
- **A6 – Hủy**: nhân viên đóng màn hình, không ghi gì.

### Yêu cầu đặc biệt

- Bàn thêm phải đang Trống; mọi bàn của phiên dùng chung order và hóa đơn (BR-D03); gộp cần xác nhận của nhân viên và đại diện hai nhóm, không gộp tự động (BR-D04); phiên bị gộp chuyển order và khoản đã trả rồi đóng với lý do “đã gộp” (BR-D05); không gộp khi có hóa đơn thanh toán dở (BR-D06); một bàn tối đa một phiên mở (BR-D09).
- Bảo toàn lịch sử order và giao dịch; việc gộp cập nhật nhiều bản ghi nên phải thực hiện trong một giao dịch CSDL (hoặc thành công hết hoặc không đổi gì).
- Tầng Nên có, ưu tiên 4. Kịch bản nghiệm thu 15 và 16.

**Thuật ngữ chính:** Ghép bàn, Gộp phiên, Phiên bị gộp, Hóa đơn thanh toán dở.

## 7. UC-D03 Tách phiên (NV25)

| Mục | Nội dung |
| --- | --- |
| Tên | Tách phiên |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có quyền tương tự) |
| Mục đích | Một nhóm khách đang ngồi chung tách thành hai nhóm, phân bổ bàn, món và nghĩa vụ thanh toán |
| Tiền điều kiện | Điều kiện chung; có phiên đang mở |
| Hậu điều kiện (thành công) | Một **phiên mới** được tạo với các bàn và dòng món đã chọn; tổng số lượng của hai phiên bằng trước khi tách; khoản đã thanh toán ở lại phiên gốc |
| Hậu điều kiện (thất bại) | Không tạo phiên mới, phiên gốc giữ nguyên |

Tầng Mở rộng: chỉ đặc tả và kiểm trên đặc tả (kịch bản 17), không cài đặt.

### Luồng sự kiện chính

1. Nhân viên chọn **phiên phục vụ** và chọn “Tách phiên”; hệ thống hiển thị các bàn và dòng món (kèm số lượng) của phiên.
2. Nhân viên chọn các **bàn** và các **dòng món**, có thể chỉ một phần số lượng, sẽ chuyển sang phiên mới; nhập số khách của phiên mới.
3. Hệ thống kiểm tra tổng số lượng hai phiên bằng số lượng trước khi tách (BR-D07) và mỗi bàn chỉ thuộc một phiên (BR-D09).
4. Hệ thống hiển thị tóm tắt hai phiên; khoản đã thanh toán trước đó ở lại phiên gốc (BR-D08).
5. Nhân viên xác nhận.
6. Hệ thống tạo **phiên mới** Đang phục vụ, chuyển bàn và dòng món đã chọn sang, ghi lý do, **nhật ký thao tác** (BR-G05) và cập nhật sơ đồ bàn. Use case kết thúc.

### Luồng thay thế

- **A1 – Thu ngân chỉ định chuyển khoản đã trả** (bước 4): thu ngân chọn khoản đã thanh toán cần chuyển sang phiên mới (BR-D08), rồi tiếp tục bước 5.
- **A2 – Tổng số lượng không khớp** (bước 3): hệ thống chặn và báo chênh lệch, quay lại bước 2 (BR-D07).
- **A3 – Phiên gốc không còn bàn nào** (bước 3): hệ thống chặn; phiên gốc phải còn ít nhất một bàn.
- **A4 – Hủy**: nhân viên đóng màn hình, không ghi gì.

### Yêu cầu đặc biệt

- Tách theo bàn và dòng món, có thể tách một phần số lượng của một dòng; tổng số lượng hai phiên bằng trước khi tách (BR-D07); khoản đã thanh toán ở lại phiên gốc trừ khi thu ngân chỉ định chuyển (BR-D08); một bàn tối đa một phiên mở (BR-D09).
- Ghi nhật ký (BR-G05); phải bảo toàn lịch sử order và giao dịch của phiên gốc.

**Thuật ngữ chính:** Tách phiên, Phiên gốc, Phiên mới.

## 8. UC-F04 Kết thúc phiên (NV15)

| Mục | Nội dung |
| --- | --- |
| Tên | Kết thúc phiên |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có quyền tương tự) |
| Mục đích | Đóng phiên và giải phóng bàn khi khách đã trả hết và đã rời đi; riêng trường hợp khách bỏ về chưa trả tiền chỉ được đóng theo luồng thất thu có quản ca duyệt (A3) |
| Tiền điều kiện | Điều kiện chung; phiên chưa đóng (nhánh bình thường yêu cầu phiên đã thanh toán đủ, BR-E14; ngoại lệ A3 áp dụng cho phiên còn phải trả) |
| Hậu điều kiện (thành công) | Phiên sang **Đã đóng**; mọi **bàn** của phiên sang **Chờ dọn** (không phải Trống); mã QR của phiên hết hiệu lực (BR-B12). Với ngoại lệ A3, phiên đóng kèm sự cố và khoản thất thu được ghi nhận (BR-E16) |
| Hậu điều kiện (thất bại) | Phiên giữ nguyên, bàn vẫn Có khách |

### Luồng sự kiện chính

1. Nhân viên chọn **phiên** cần kết thúc trên sơ đồ bàn và chọn “Kết thúc phiên”.
2. Hệ thống kiểm tra số phải trả còn lại bằng 0 và mọi **hóa đơn** đã thanh toán (BR-E14, BR-E16); nếu còn số phải trả thì rẽ sang A1 hoặc A3.
3. Hệ thống yêu cầu xác nhận khách đã rời bàn.
4. Nhân viên xác nhận khách đã rời.
5. Hệ thống xóa hóa đơn Mở chưa có giao dịch nào nếu còn (lập hóa đơn rồi mới miễn hoặc trả hết món, BR-E16) và ghi nhật ký, đổi phiên sang **Đã đóng**, chuyển mọi bàn của phiên sang **Chờ dọn** và vô hiệu hóa mã QR của phiên.
6. Hệ thống đưa các bàn vào danh sách chờ dọn (UC-F05) và cập nhật sơ đồ bàn. Use case kết thúc.

### Luồng thay thế

- **A1 – Còn số phải trả hoặc hóa đơn chưa thanh toán** (bước 2): hệ thống chặn, báo số tiền còn lại, hướng nhân viên về thanh toán (UC-E02). Phiên không đóng khi còn số phải trả > 0 (BR-E16), trừ ngoại lệ A3 khi khách đã bỏ về.
- **A2 – Khách chưa rời, gọi thêm** (bước 3): nhân viên không xác nhận; khi có món gọi thêm, phiên quay về Đang phục vụ và món mới thuộc hóa đơn mới (BR-B01, BR-E14).
- **A3 – Khách bỏ về không trả tiền** (bước 2, phiên còn phải trả > 0): đây là ngoại lệ duy nhất cho phép đóng phiên khi còn số phải trả. Nhân viên báo quản ca; quản ca xác nhận bằng PIN (UC-G04) và duyệt, ghi nhận sự cố; hệ thống đóng phiên với khoản thất thu bằng số còn phải trả, ghi ở phiên; hóa đơn chưa trả xong của phiên chuyển sang Thất thu (BR-E16) và chuyển các bàn sang Chờ dọn.
- **A4 – Hủy**: nhân viên đóng màn hình, không ghi gì.

### Yêu cầu đặc biệt

- Chỉ kết thúc khi hết nghĩa vụ thanh toán và khách đã rời, trừ ngoại lệ A3 (khách bỏ về): chỉ đóng theo luồng thất thu có quản ca duyệt, ghi nhận sự cố và khoản thất thu (BR-E16). Bàn sang Chờ dọn, không về Trống ngay (BR-E14).
- Không ghi nợ khách: khách bỏ về thì quản ca ghi sự cố và đóng phiên với khoản thất thu (BR-E16, BR-G04).
- Mã QR hết hiệu lực khi phiên đóng (BR-B12).
- Kịch bản nghiệm thu 25 (khách đã thanh toán nhưng chưa rời, gọi thêm).

**Thuật ngữ chính:** Phiên đã đóng, Chờ dọn, Thất thu, Hóa đơn.

## 9. UC-F05 Dọn bàn (NV16)

| Mục | Nội dung |
| --- | --- |
| Tên | Dọn bàn |
| Tác nhân chính | Nhân viên phục vụ, thu ngân (quản ca có quyền tương tự) |
| Mục đích | Xác nhận bàn đã được dọn để đưa bàn về Trống và xếp cho khách khác |
| Tiền điều kiện | Điều kiện chung; có **bàn** đang Chờ dọn |
| Hậu điều kiện (thành công) | Bàn sang **Trống**; ghi người xác nhận và thời điểm |
| Hậu điều kiện (thất bại) | Bàn vẫn Chờ dọn |

### Luồng sự kiện chính

1. Nhân viên mở danh sách các **bàn** Chờ dọn trong khu vực của mình trên sơ đồ bàn.
2. Nhân viên dọn bàn tại chỗ, rồi chọn bàn và chọn “Đã dọn xong”.
3. Hệ thống kiểm tra bàn đang Chờ dọn (BR-F10).
4. Hệ thống đổi bàn sang **Trống**, ghi người xác nhận và thời điểm, cập nhật sơ đồ bàn theo thời gian thực.
5. Nếu bàn có lượt đặt trong vòng P04 tới, sơ đồ hiển thị bàn Trống nhưng đang giữ cho lượt đặt đó (BR-A04). Use case kết thúc.

### Luồng thay thế

- **A1 – Bàn không còn ở trạng thái Chờ dọn** (bước 3): bàn đã được dọn hoặc đang có khách; hệ thống báo và làm mới sơ đồ.
- **A2 – Bàn cần ngừng sử dụng** (bước 2): nhân viên báo quản lý; việc đặt trạng thái Ngừng sử dụng thuộc quản trị danh mục (UC-G03). Bàn còn lượt đặt thì hệ thống từ chối, phải đổi bàn cho lượt đặt đó trước (BR-A13).
- **A3 – Hủy**: nhân viên đóng màn hình, không ghi gì.

### Yêu cầu đặc biệt

- Bàn Chờ dọn chỉ về Trống khi nhân viên xác nhận đã dọn (BR-F10), không tự về Trống.
- Chăm sóc bàn khi khách đang ngồi (thay đá, dọn rác) làm tay, không ghi vào hệ thống (BR-C11); chỉ thao tác dọn khi bàn Chờ dọn mới ghi nhận.
- Sơ đồ bàn cập nhật theo thời gian thực, trạng thái phân biệt bằng cả màu và chữ (NFR09).

**Thuật ngữ chính:** Chờ dọn, Trống, Sơ đồ bàn.

## 10. Điểm cần thống nhất với nhóm

Cập nhật 04/12 theo review của TV1 trên PR #50: điểm 1 đã xong; điểm 2–7 đã thành bình luận trong tab Quy tắc nghiệp vụ của doc gốc, cả nhóm trả lời ở đó. TV2 vẫn viết theo giả định dưới đây cho tới khi nhóm chốt. Cập nhật 07/12: TV1 chốt điểm 2–8, đã đưa vào `docs/02` (BR-A07, BR-G05, BR-D01, BR-D05, BR-D07, BR-E16) và ma trận phân quyền.

1. **Ma trận phân quyền, dòng Dọn bàn và Kết thúc phiên: đã xong.** TV1 thêm dòng “Kết thúc phiên, dọn bàn” (phục vụ, thu ngân, quản ca đều được làm) trong #48; tác nhân UC-F04 và UC-F05 đã sửa cho khớp.
2. **Gia hạn giữ bàn bao lâu** (BR-A07): **đã chốt**, thêm một khoảng bằng P01 (20 phút), một lần.
3. **Danh sách lý do** cho hủy đặt bàn, chuyển, ghép, tách bàn (BR-G05): **đã chốt**, khách đổi ý, khách đông thêm, bàn ồn hoặc hỏng, nhầm khi ghi, khác (chọn "khác" thì phải nhập ghi chú).
4. **Gộp phiên: các bàn của phiên bị gộp** (BR-D05): **đã chốt**, chuyển sang phiên còn lại (BR-D09).
5. **Tách phiên** (BR-D07): **đã chốt**, phiên mới và phiên gốc đều phải còn ít nhất một bàn.
6. **Chuyển bàn khi phiên đã ở trạng thái Đã thanh toán nhưng khách chưa rời** (BR-D01): **đã chốt**, được phép; phiên giữ trạng thái Đã thanh toán.
7. **Phiên mở nhầm, số phải trả bằng 0** (BR-E16): **đã chốt**, kết thúc phiên bình thường, không cần quản ca duyệt, khi số phải trả = 0 và không còn dòng món chưa xử lý (BR-E01).
8. **UC-G04 «extend» UC-F04** (khách bỏ về, BR-E16): **đã chốt**. Đã thêm vào `docs/01`, biểu đồ use case tổng thể và ma trận phân quyền (dòng "Đóng phiên thất thu"). UC-F04 A3 là luồng duy nhất đóng phiên thất thu; UC-E02 A9 chuyển sang đây. Khoản thất thu ghi ở phiên (`closeReason` = thất thu, số tiền thất thu); hóa đơn chưa trả xong chuyển sang Thất thu (nhom-eh mục 4 điểm 10).

## 11. Việc tiếp theo của TV2

- **Sửa theo review #50 (04/12):** đổi tên file thành `docs/dac-ta/nhom-adf.md` (bỏ đuôi `.md` bị lặp), thêm biểu đồ use case `docs/uml/nhom-adf/usecase.puml` (mở đầu bằng `!include ../mau-dang-nhap/style.iuml`), sửa tác nhân UC-F04 và UC-F05.
- **05/12 (việc 6):** phân tích UC-A04 và UC-D01 (lớp biên/điều khiển/thực thể, tuần tự mức phân tích, trách nhiệm, VOPC) theo mục 2 của mẫu Đăng nhập; biểu đồ lưu ở `docs/uml/nhom-adf/`.
- **06/12 (việc 7):** thiết kế (tuần tự, lớp, ánh xạ CSDL) và biểu đồ trạng thái Bàn, Đặt bàn, Phiên; danh mục khu vực và bàn (UC-G03).
- **Review chéo** với TV3 cho phần Phiên và order (cặp TV2 ↔ TV3), nhánh `feature/dac-ta-tv2`, merge vào `main` qua pull request.
