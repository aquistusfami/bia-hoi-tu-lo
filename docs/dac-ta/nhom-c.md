# Nhóm C – Phục vụ, đổi, hủy món (TV5)

Cập nhật: 05/12/2026

Làm theo mẫu [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md). File này là mục 1 (đặc tả, việc 5, issue #9). Phân tích và thiết kế (mục 2–5, việc 6–7, issue #14 và #21) nằm tại [`nhom-c-phan-tich-thiet-ke.md`](nhom-c-phan-tich-thiet-ke.md).

| Use case | Nghiệp vụ | Tầng | Biểu đồ |
| --- | --- | --- | --- |
| UC-C01 ★ Phục vụ món | NV07 | Bắt buộc | [`usecase.puml`](../uml/nhom-c/usecase.puml), [`act_c01.puml`](../uml/nhom-c/act_c01.puml) |
| UC-C02 ★ Đổi, hủy món, xử lý sự cố món | NV06, NV10, NV11 | Bắt buộc | [`usecase.puml`](../uml/nhom-c/usecase.puml), [`act_c02.puml`](../uml/nhom-c/act_c02.puml) |

Kịch bản nghiệm thu liên quan (docs/01 mục 10): 7, 9, 10, 11.

Phạm vi issue #9 (NV06–NV08, NV10, NV11) so với use case:

- NV06, NV10, NV11 thuộc UC-C02; NV07 thuộc UC-C01.
- **NV08 Chăm sóc bàn không có use case**: thay đá, gạt tàn, dọn rác, hỏi hài lòng làm tay, không ghi vào hệ thống và không tạo dòng món; đồ tính tiền (khăn lạnh, đá thêm nếu quán tính) gọi như món qua UC-B01 (BR-C11; docs/01 mục 5, ghi chú dưới ma trận use case).
- **Trả món**: trả chai/lon chưa mở, hàng đóng gói chưa bóc thuộc NV26, đặc tả ở UC-E01 Kiểm đồ (TV4, BR-C08). Nhóm C chỉ xử lý trả lại món do lỗi hoặc mang nhầm (UC-C02, A7, A8).

## 1. Đặc tả use case

### UC-C01 Phục vụ món

| Mục | Nội dung |
| --- | --- |
| Tên | Phục vụ món (Serve items) |
| Tác nhân chính | Phục vụ (quản ca cũng làm được) |
| Mục đích | Ghi nhận món đã mang ra bàn theo từng lượt và số lượng, để biết món nào đã tới khách và tính tiền đúng |
| Tiền điều kiện | Nhân viên đã đăng nhập và đang trong ca đã nhận (BR-F01); phiên đang phục vụ hoặc chờ thanh toán; có dòng món còn phần đã chuẩn bị chưa phục vụ |
| Hậu điều kiện (thành công) | Số đã phục vụ của dòng món tăng đúng số vừa mang ra; dòng phục vụ đủ thì sang Đã phục vụ; màn hình phục vụ, sơ đồ bàn và trang QR của phiên cập nhật |
| Hậu điều kiện (thất bại) | Số lượng của dòng món không đổi |

#### Luồng sự kiện chính

1. Bếp hoặc quầy bia báo một phần **dòng món** đã xong (UC-B02); hệ thống báo cho **nhân viên phụ trách** của **phiên phục vụ** (BR-B09).
2. Nhân viên mang món ra **bàn** và mở phiên của bàn đó trên thiết bị.
3. Hệ thống hiện các dòng món của phiên còn phần đã chuẩn bị chưa phục vụ, kèm số lượng đang chờ.
4. Nhân viên chọn dòng món, nhập **số lượng** vừa phục vụ (mặc định bằng số đang chờ) và chọn "Đã phục vụ".
5. Hệ thống kiểm tra số đã phục vụ sau khi cộng không vượt số đã chuẩn bị (BR-C01).
6. Hệ thống cộng số đã phục vụ của dòng món. Nếu đã phục vụ đủ số còn hiệu lực (số đã gọi − số đã hủy), dòng món sang Đã phục vụ (BR-C02).
7. Hệ thống cập nhật màn hình phục vụ, sơ đồ bàn và trang QR của phiên. Use case kết thúc.

#### Luồng thay thế

- **A1 – Phục vụ một phần** (bước 4): nhân viên nhập ít hơn số đang chờ; dòng món giữ trạng thái Sẵn sàng với phần còn lại. Lượt mang tiếp lặp lại use case (kịch bản 7).
- **A2 – Vượt số đã chuẩn bị** (bước 5): hệ thống báo "Số phục vụ vượt số bếp/quầy đã báo xong", quay lại bước 4.
- **A3 – Món chỉ phục vụ được một phần vì hết món hoặc lỗi** (bước 3): nhân viên chuyển sang UC-C02 (A6, A7) để hủy hoặc đổi phần còn lại; phần đã phục vụ giữ nguyên (BR-C03).
- **A4 – Mang nhầm bàn** (bước 2): nhân viên chuyển sang UC-C02 (A8).
- **A5 – Dữ liệu đã thay đổi** (bước 4): dòng món vừa bị hủy hoặc phiên vừa chuyển bàn bởi người khác; hệ thống báo và tải lại danh sách, quay lại bước 3.
- **A6 – Hủy thao tác**: nhân viên đóng màn hình trước bước 4; không ghi gì.

#### Yêu cầu đặc biệt

- Quyền "Phục vụ món": phục vụ, quản ca (ma trận phân quyền, nhóm G); kiểm quyền ở backend (BR-G01).
- Thời điểm phục vụ lấy theo giờ máy chủ (BR-G10).
- Thao tác phản hồi ≤ 1 giây (NFR02); món sẵn sàng hiện trên thiết bị phục vụ theo thời gian thực.
- Chữ ≥ 16px, nút ≥ 44px; trạng thái món phân biệt bằng cả màu và chữ (NFR09).

**Thuật ngữ chính:** Phiên phục vụ, Bàn, Dòng món, Số đã chuẩn bị, Số đã phục vụ, Nhân viên phụ trách.

### UC-C02 Đổi, hủy món, xử lý sự cố món

| Mục | Nội dung |
| --- | --- |
| Tên | Đổi, hủy món, xử lý sự cố món (Change, cancel items and handle incidents) |
| Tác nhân chính | Phục vụ; thu ngân và quản ca cũng hủy, đổi được món chưa làm (ma trận phân quyền, nhóm G) |
| Tác nhân phụ | Bếp, quầy bia (xác nhận dừng được món); quản ca (duyệt qua điểm mở rộng UC-G04) |
| Mục đích | Hủy hoặc đổi một phần hay cả dòng món theo yêu cầu của khách hoặc khi có sự cố (hết món, lỗi chất lượng, mang nhầm), giữ nguyên lịch sử và tính tiền đúng |
| Tiền điều kiện | Nhân viên đã đăng nhập và đang trong ca đã nhận (BR-F01); phiên đang phục vụ hoặc chờ thanh toán |
| Hậu điều kiện (thành công) | Số đã hủy hoặc số được miễn của dòng món cập nhật đúng; yêu cầu hủy lưu lý do, người yêu cầu, người xác nhận, người duyệt; nếu đổi món thì có dòng mới liên kết dòng cũ; nhật ký ghi thao tác; phiếu tạm tính cũ (nếu có) hết hiệu lực |
| Hậu điều kiện (thất bại) | Dòng món không đổi; yêu cầu hủy bị từ chối vẫn được lưu với trạng thái Từ chối (khách giữ món) hoặc Không duyệt (quản ca không duyệt) |

#### Luồng sự kiện chính (khách hủy hoặc đổi món đã gửi, bếp/quầy chưa làm)

1. Khách yêu cầu hủy hoặc đổi món. Nhân viên mở phiên, chọn **dòng món**, chọn "Hủy" hoặc "Đổi".
2. Nhân viên nhập số lượng và chọn **lý do** từ danh sách (BR-C06); nếu đổi thì chọn món mới.
3. Hệ thống kiểm tra trạng thái của dòng món (BR-C04): dòng đang ở Đã gửi.
4. Hệ thống tạo **yêu cầu hủy** ở trạng thái Chờ xác nhận và gửi tới màn hình của bếp hoặc quầy bia làm món đó.
5. Bếp/quầy xác nhận chưa làm và đồng ý hủy.
6. Hệ thống cộng số đã hủy của dòng món (không xóa dòng, BR-C07), lưu người yêu cầu và người xác nhận vào yêu cầu hủy, ghi **nhật ký** (BR-G05). Dòng hủy hết thì sang Đã hủy.
7. Nếu là đổi món, hệ thống tạo dòng món mới cho món khách chọn, liên kết với dòng cũ (BR-C05). Dòng mới vào order chưa gửi; nhân viên đọc lại cho khách rồi gửi theo UC-B01 (BR-B04).
8. Hệ thống cập nhật màn hình phục vụ, bếp/quầy và trang QR của phiên. Use case kết thúc.

#### Luồng thay thế

- **A1 – Dòng chưa gửi** (bước 3): nhân viên sửa hoặc xóa ngay, không cần xác nhận (BR-B04, BR-C04). Use case kết thúc.
- **A2 – Đang làm, dừng được** (bước 5): bếp/quầy xác nhận số lượng còn dừng được; tiếp bước 6 với số đó.
- **A3 – Đang làm, không dừng được** (bước 5; kịch bản 9): bếp/quầy báo không dừng được, hoặc chỉ dừng được một phần (phần dừng được hủy ngay như bước 6). Hệ thống báo nhân viên; nhân viên hỏi khách:
  - **A3.1 – Khách giữ món:** phần đó của yêu cầu chuyển Từ chối; món tiếp tục làm, phục vụ và tính tiền.
  - **A3.2 – Khách vẫn hủy hoặc đổi:** phần đó chuyển Chờ quản ca duyệt; tại điểm mở rộng *hủy món đã làm*, quản ca duyệt bằng PIN (UC-G04). Cùng dòng món còn phần chưa làm mà bếp/quầy chưa trả lời thì chờ trả lời rồi mới duyệt hủy. Duyệt: hủy, không tính tiền, tiếp bước 6. Không duyệt: yêu cầu chuyển Không duyệt; món tiếp tục làm, phục vụ và tính tiền như A3.1.
- **A4 – Sẵn sàng trở đi** (bước 3): yêu cầu chuyển thẳng Chờ quản ca duyệt, xử lý như A3.2 (BR-C04). Món đã phục vụ thì không hủy: chai/lon chưa mở, hàng đóng gói chưa bóc trả theo UC-E01 (BR-C08), món lỗi xử lý theo A7.
- **A5 – Bếp/quầy từ chối vì vừa làm xong** (bước 5): yêu cầu chuyển Chờ quản ca duyệt, như A4.
- **A6 – Hết món** (kịch bản 10): bếp/quầy báo hết món (UC-B03); hệ thống liệt kê các dòng đã gửi chưa làm của món đó (BR-B10). Nhân viên báo khách; phần chưa làm hủy với lý do "hết món" hoặc đổi sang món khác nếu khách đồng ý, tiếp bước 6–7; phần đã phục vụ giữ nguyên (BR-C03).
- **A7 – Món lỗi chất lượng** (NV11): nhân viên chọn sự cố "lỗi chất lượng" và một trong hai cách (BR-C10):
  - Làm lại: tạo dòng món mới cùng món, liên kết dòng lỗi (BR-C05), gửi bếp/quầy; dòng làm lại tính tiền bình thường. Phần lỗi của dòng cũ được miễn tiền như cách dưới (quản ca duyệt), để khách chỉ trả một lần.
  - Miễn tiền: nhập số lượng miễn; tại điểm mở rộng *miễn tiền*, quản ca duyệt bằng PIN (UC-G04); duyệt thì cộng số được miễn của dòng món, nhật ký ghi riêng người duyệt và người thực hiện (BR-G04).
- **A8 – Mang nhầm bàn** (kịch bản 11; BR-C09): phần mang nhầm không tính tiền cho phiên đúng (dòng gốc đã ghi phục vụ thì giữ số đó, phần nhầm ghi vào số được miễn); bếp/quầy làm lại cho phiên đúng bằng một dòng món mới liên kết dòng gốc (BR-C05). Phần mang nhầm:
  - chưa dùng: thu hồi, hoặc hủy với lý do "phục vụ nhầm";
  - đã dùng, khách bàn đó đồng ý trả: tạo dòng món mới ở phiên của bàn đó, cùng giá, liên kết dòng gốc, để tính tiền;
  - đã dùng, khách không đồng ý: miễn tiền như A7 (quản ca duyệt).
- **A9 – Quản ca chưa có mặt**: yêu cầu giữ trạng thái Chờ quản ca duyệt; món vẫn theo trạng thái hiện tại. Yêu cầu chưa xử lý được đưa vào biên bản bàn giao ca (BR-F05).
- **A10 – Hủy thao tác**: nhân viên đóng màn hình trước bước 4; không ghi gì.

#### Yêu cầu đặc biệt

- Lý do chọn từ danh sách: khách đổi ý, hết món, ghi nhầm, lỗi chất lượng, phục vụ nhầm, khác (BR-C06).
- Không xóa dòng món đã gửi; hủy chỉ đổi số lượng và trạng thái (BR-C07).
- Nhật ký chỉ ghi thêm cho mọi hủy, đổi, miễn tiền: ai, lúc nào, thiết bị nào, trước/sau, lý do (BR-G05); người duyệt ghi riêng người đề nghị (BR-G04).
- Quyền theo ma trận nhóm G: hủy món chưa làm – phục vụ, thu ngân, quản ca, bếp/quầy xác nhận; hủy món đã làm, miễn tiền – quản ca duyệt bằng PIN. Kiểm quyền ở backend (BR-G01).
- Dòng món thay đổi thì phiếu tạm tính cũ hết hiệu lực (BR-E05).
- Yêu cầu hủy và kết quả xác nhận tới bếp/quầy và phục vụ theo thời gian thực; thao tác phản hồi ≤ 1 giây (NFR02); giờ theo máy chủ (BR-G10).

**Thuật ngữ chính:** Dòng món, Yêu cầu hủy, Lý do hủy, Số đã hủy, Số được miễn, Phê duyệt bằng PIN, Nhật ký thao tác.

### Quyết định đã chốt

TV1 đồng ý khi review PR #49 (03/12); đã đưa vào luồng ở trên.

1. **Làm lại món lỗi (A7):** dòng lỗi được miễn phần lỗi (quản ca duyệt, BR-C10), dòng làm lại tính tiền bình thường.
2. **Mang nhầm (A8):** làm lại cho phiên đúng và chuyển phần đã dùng sang bàn kia đều tạo dòng mới liên kết dòng gốc, không giảm số đã chuẩn bị hay đã phục vụ của dòng cũ.
3. **Đổi món (bước 7):** dòng mới vào order chưa gửi, đọc lại cho khách rồi gửi (BR-B04, UC-B01).
