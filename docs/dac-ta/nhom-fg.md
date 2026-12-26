# Đặc tả use case nhóm F+G – Ca làm việc, tài khoản và hệ thống

Người phụ trách: TV1 · Việc 5 (issue #5) · Theo mục 1 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

| Use case | Tên | Tác nhân | NV | Tầng |
| --- | --- | --- | --- | --- |
| UC-G01 | Đăng nhập bằng tài khoản hoặc PIN | Mọi nhân viên | – | Bắt buộc |
| UC-F01 | Nhận ca, nhận khu vực | Mọi nhân viên | NV01 | Bắt buộc |
| UC-F02 ★ | Bàn giao, kết thúc ca | Mọi nhân viên, quản ca duyệt | NV17 | Bắt buộc |
| UC-F03 | Chốt ca thu ngân, đối soát tiền | Thu ngân, quản ca duyệt | NV30 | Nên có |
| UC-G02 | Quản lý tài khoản, vai trò | Quản ca (quản lý) | – | Bắt buộc |
| UC-G03 | Quản lý tham số P (phần của TV1) | Quản ca (quản lý) | – | Bắt buộc |
| UC-G04 | Phê duyệt bằng PIN quản ca | Quản ca | NV10, NV11, NV15, NV17, NV28–NV30 | Bắt buộc |
| UC-G05 | Xem nhật ký thao tác | Quản ca | – | Bắt buộc |

Biểu đồ: [`uml/nhom-fg/usecase.puml`](../uml/nhom-fg/usecase.puml) (use case), [`activity-nhan-ca.puml`](../uml/nhom-fg/activity-nhan-ca.puml) (UC-F01), [`activity-ban-giao.puml`](../uml/nhom-fg/activity-ban-giao.puml) (UC-F02). Tài liệu phân tích và thiết kế UC-F02 (việc 6–7, issue #10 và #17): [`nhom-fg-phan-tich-thiet-ke.md`](nhom-fg-phan-tich-thiet-ke.md).

Quy ước chung cho cả nhóm:

- Hệ thống có 5 vai trò (`Role`); "quản lý" và "quản ca" là cùng vai trò `QUAN_CA` (ma trận phân quyền, `docs/02`).
- Đăng nhập (UC-G01) là tiền điều kiện của mọi use case nhân viên. Mọi use case nghiệp vụ còn yêu cầu nhân viên đang trong một ca đã nhận (BR-F01). Riêng UC-F01, UC-G01 và các use case quản trị của quản ca không yêu cầu điều kiện này.
- Thời điểm lấy theo giờ máy chủ (BR-G10). Kiểm quyền ở backend (BR-G01).
- Ca có vòng đời **Mở → Đã bàn giao → Đã chốt** (`ShiftStatus`: `OPEN`, `HANDED_OVER`, `CLOSED`). Mỗi nhân viên một bản ghi ca (`Shift.staff`), có một quản ca chịu trách nhiệm (`Shift.supervisor`), phụ trách 0..n khu vực (`Shift covers Area`).

---

## UC-G01 – Đăng nhập bằng tài khoản hoặc PIN

Phần đăng nhập bằng mật khẩu giữ nguyên mẫu ([`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md), mục 1, luồng A1–A5) và đã chạy trong khung dự án. Dưới đây chỉ ghi phần bổ sung.

| Mục | Nội dung |
| --- | --- |
| Tên | Đăng nhập bằng tài khoản hoặc PIN |
| Tác nhân chính | Nhân viên (phục vụ, bếp, quầy bia, thu ngân, quản ca) |
| Mục đích | Xác thực danh tính; cho phép đổi người nhanh trên thiết bị dùng chung của quán bằng PIN |
| Tiền điều kiện | Tài khoản đã được cấp (UC-G02); muốn dùng PIN thì tài khoản đã có PIN |
| Hậu điều kiện (thành công) | Phiên đăng nhập gắn với tài khoản và vai trò; số lần sai về 0; mở giao diện theo vai trò; nếu chưa trong ca thì chuyển tới UC-F01 |
| Hậu điều kiện (thất bại) | Không tạo phiên; nhật ký ghi lần sai (BR-G05) |

**Luồng sự kiện chính** (đăng nhập bằng mật khẩu): như mẫu, bước 1–8. Bổ sung sau bước 8: nếu nhân viên chưa có ca đang mở, hệ thống mở màn hình Nhận ca (UC-F01). Quản ca cũng phải nhận ca, vì UC-F01 A3 và UC-G04 cần một quản ca đang trong ca.

**Luồng thay thế**

- **A1–A5**: như mẫu. Lần sai liên tiếp tính chung cho mật khẩu và PIN, ngưỡng theo P11.
- **A6 – Đăng nhập nhanh bằng PIN** (bước 1): trên thiết bị đã có người dùng trước, nhân viên chọn tên mình trong danh sách nhân viên và nhập PIN. Hệ thống kiểm PIN băm của tài khoản; đúng thì tạo phiên đăng nhập mới thay phiên cũ (bước 7–8). Sai thì như A2: báo chung, tăng số lần sai, đủ P11 thì khóa tạm.
- **A7 – Tài khoản chưa có PIN** (A6): hệ thống báo "Tài khoản chưa có PIN, đăng nhập bằng mật khẩu", quay lại bước 1.
- **A8 – Tự khóa màn hình** (bất kỳ lúc nào sau khi đăng nhập): thiết bị không thao tác quá P10 thì khóa màn hình, giữ nguyên dữ liệu đang nhập. Người đang đăng nhập mở lại bằng PIN hoặc mật khẩu. Người khác mở thì đi theo A6 và phiên cũ kết thúc.
- **A9 – Đăng xuất**: nhân viên chọn "Đăng xuất"; phiên đăng nhập kết thúc. Đăng xuất không kết thúc ca (kết thúc ca là UC-F02).

**Yêu cầu đặc biệt**

- Mật khẩu và PIN lưu dạng băm có muối. Mỗi nhân viên một PIN riêng, không dùng chung (BR-G02).
- Khóa thiết bị sau P10, khóa tài khoản sau P11 lần sai (BR-G03). Đăng nhập sai ghi nhật ký (BR-G05).
- PIN không xuất hiện trong nhật ký hay trên màn hình.

---

## UC-F01 – Nhận ca, nhận khu vực

Biểu đồ hoạt động: [`activity-nhan-ca.puml`](../uml/nhom-fg/activity-nhan-ca.puml)

| Mục | Nội dung |
| --- | --- |
| Tên | Nhận ca, nhận khu vực (NV01) |
| Tác nhân chính | Nhân viên (phục vụ, bếp, quầy bia, thu ngân, quản ca) |
| Mục đích | Bắt đầu ca làm việc; phục vụ nhận khu vực bàn và các phiên đang mở từ ca trước |
| Tiền điều kiện | Nhân viên đã đăng nhập (UC-G01), chưa có ca đang mở |
| Hậu điều kiện (thành công) | Một ca **Mở** gắn nhân viên, quản ca phụ trách, khu vực đã chọn; các phiên đang mở trong khu vực chuyển phụ trách sang người nhận (BR-F02); biên bản bàn giao chờ nhận (nếu có) được xác nhận |
| Hậu điều kiện (thất bại) | Không tạo ca; nhân viên không thao tác nghiệp vụ được (BR-F01) |

**Luồng sự kiện chính** (nhân viên phục vụ)

1. Nhân viên chọn "Nhận ca".
2. Hệ thống kiểm tra đang có quản ca trong ca để chịu trách nhiệm (BR-F01).
3. Hệ thống hiển thị các khu vực kèm tình trạng: trống, chờ bàn giao (có biên bản chưa ai nhận), đang có người phụ trách.
4. Nhân viên chọn một hoặc nhiều khu vực trống hoặc chờ bàn giao.
5. Hệ thống hiển thị bản tin đầu ca của các khu vực đã chọn:
   - bàn đang phục vụ và phiên đang mở;
   - biên bản bàn giao chờ nhận;
   - món đã hết;
   - lịch đặt bàn trong ca.
6. Nhân viên kiểm tra và chọn "Xác nhận nhận ca".
7. Hệ thống tạo ca trạng thái **Mở**, ghi thời điểm bắt đầu, quản ca phụ trách và khu vực.
8. Nếu có biên bản bàn giao chờ nhận, hệ thống ghi ca nhận và thời điểm xác nhận vào biên bản (BR-F05).
9. Hệ thống chuyển phụ trách các phiên đang mở trong khu vực, và phiên ở khu vực khác ghi trong biên bản, sang nhân viên (BR-F02), ghi nhật ký.
10. Hệ thống mở màn hình sơ đồ bàn của khu vực. Use case kết thúc.

**Luồng thay thế**

- **A1 – Vai trò không phải phục vụ** (bước 3): bếp, quầy bia, thu ngân không nhận khu vực. Hệ thống bỏ qua bước 3–4, bản tin đầu ca chỉ có món đã hết (bếp, quầy) hoặc giao dịch chuyển khoản còn chờ (thu ngân).
- **A2 – Quản ca nhận ca** (bước 2): ca của quản ca có `supervisor` là chính mình. Quản ca có thể nhận thêm khu vực như phục vụ.
- **A3 – Chưa có quản ca trong ca** (bước 2): hệ thống báo "Chưa có quản ca nhận ca", kết thúc use case.
- **A4 – Khu vực đang có người phụ trách, chưa lập bàn giao** (bước 4): hệ thống không cho chọn, báo tên người đang phụ trách. Muốn nhận thì người đó phải bàn giao trước (UC-F02). Khu vực đang chờ bàn giao thì phải nhận đủ mọi khu vực của biên bản đó, nếu không hệ thống báo các khu vực còn thiếu.
- **A5 – Nhân viên đang có ca mở** (bước 1): hệ thống mở thẳng màn hình làm việc của ca hiện tại, không tạo ca mới. Biên bản bàn giao gửi cho nhân viên này được xác nhận theo UC-F02 A8.
- **A6 – Quản ca đổi khu vực trong ca**: quản ca chọn một ca đang mở, bỏ hoặc thêm khu vực (khu vực thêm phải trống). Phiên đang mở của khu vực chuyển sang người nhận như bước 9; hệ thống ghi nhật ký.

**Yêu cầu đặc biệt**

- Mỗi nhân viên tại một thời điểm có tối đa một ca đang mở. Một khu vực tại một thời điểm có tối đa một nhân viên phục vụ phụ trách.
- Chuyển phụ trách phiên gọi qua service của module Phiên & order, module Ca không ghi bảng phiên (kiến trúc gói).
- Bản tin đầu ca hiển thị dưới 2 giây.

---

## UC-F02 ★ – Bàn giao, kết thúc ca

Biểu đồ hoạt động: [`activity-ban-giao.puml`](../uml/nhom-fg/activity-ban-giao.puml). Use case chính của nhóm: phân tích và thiết kế đầy đủ tại [`nhom-fg-phan-tich-thiet-ke.md`](nhom-fg-phan-tich-thiet-ke.md) (việc 6–7, issue #10 và #17).

| Mục | Nội dung |
| --- | --- |
| Tên | Bàn giao, kết thúc ca (NV17) |
| Tác nhân chính | Nhân viên đang trong ca |
| Tác nhân phụ | Người nhận bàn giao (nhân viên ca sau), quản ca |
| Mục đích | Kết thúc ca kể cả khi khách vẫn đang ngồi, không để sót bàn, món, tiền |
| Tiền điều kiện | Nhân viên đang có ca **Mở** |
| Hậu điều kiện (thành công) | Có biên bản bàn giao (khi còn việc dở); ca chuyển **Đã bàn giao**, rồi **Đã chốt** khi quản ca duyệt; phiên, order, hóa đơn không đổi (BR-F03) |
| Hậu điều kiện (thất bại) | Ca vẫn **Mở**; phụ trách phiên không đổi |

**Luồng sự kiện chính**

1. Nhân viên chọn "Kết thúc ca".
2. Hệ thống tự lập biên bản bàn giao (BR-F05) gồm:
   - bàn đang phục vụ, gồm cả bàn khách đã chuyển sang khu vực khác mà nhân viên còn phụ trách (BR-D01);
   - order chờ làm;
   - món sẵn sàng chưa mang ra (dòng món mới xong một phần thì ghi riêng số đang làm và số chờ mang ra);
   - hóa đơn chưa trả;
   - yêu cầu đổi/hủy chưa xử lý;
   - phần chuyển khoản dư còn **Chờ hoàn** của giao dịch trong ca (BR-E09, UC-E02 A1);
   - khoản đã thu hộ, nếu nhân viên được cấp quyền thu hộ.
3. Hệ thống hiển thị biên bản. Biên bản có mục cần bàn giao nên nhân viên phải chọn người nhận (BR-F04): một nhân viên khác hoặc quản ca.
4. Nhân viên nhập ghi chú (nếu có) và chọn "Gửi bàn giao".
5. Hệ thống lưu biên bản, chuyển ca sang **Đã bàn giao**, ghi giờ kết thúc. Phiên, order, hóa đơn giữ nguyên (BR-F03).
6. Người nhận xác nhận đã nhận biên bản. Nhân viên ca sau xác nhận khi nhận ca (UC-F01, bước 8); nhân viên đang có ca mở xác nhận theo A8. Quản ca xác nhận trên màn hình của mình.
7. Hệ thống chuyển phụ trách các phiên đang mở sang người nhận (BR-F02).
8. Quản ca duyệt kết thúc ca.
9. Hệ thống ghi người duyệt, chuyển ca sang **Đã chốt**, ghi nhật ký. Use case kết thúc.

**Luồng thay thế**

- **A1 – Không còn việc dở** (bước 3): biên bản trống, không cần người nhận. Hệ thống chuyển ca sang **Đã bàn giao** (bước 5) rồi tới bước 8.
- **A2 – Có thu hộ** (bước 3): nhân viên nhập số tiền mặt thu hộ đang giữ. Hệ thống tính chênh lệch = thực có − đã thu hộ theo sổ và ghi vào biên bản. Tiền nộp cho thu ngân hoặc quản ca theo biên bản.
- **A3 – Thu ngân kết thúc ca** (bước 1): khi đã cài UC-F03 (tầng Nên có), hệ thống chuyển sang UC-F03 và thu ngân chỉ kết thúc ca sau khi chốt ca. Khi chưa cài, thu ngân kết thúc ca theo luồng chính như nhân viên khác.
- **A4 – Người nhận chưa xác nhận** (bước 6): biên bản ở trạng thái chờ nhận, khu vực hiện "chờ bàn giao" trên sơ đồ. Trong lúc chờ, quản ca phụ trách các phiên đó. Quản ca có thể tự xác nhận nhận thay.
- **A5 – Quản ca từ chối duyệt** (bước 8): quản ca ghi lý do. Ca giữ **Đã bàn giao**. Nhân viên lập phần bổ sung đính kèm biên bản theo yêu cầu; biên bản đã xác nhận giữ nguyên. Quay lại bước 8.
- **A6 – Quản ca duyệt trên thiết bị của nhân viên** (bước 8): điểm mở rộng của UC-G04, quản ca nhập PIN. Hệ thống ghi riêng người duyệt và người thực hiện (BR-G04).
- **A7 – Hủy** (trước bước 5): nhân viên đóng biên bản; ca vẫn **Mở**, không ghi gì.
- **A8 – Người nhận đang có ca mở** (bước 6): hệ thống báo cho người nhận trên màn hình ca hiện tại. Người nhận xem và xác nhận; hệ thống ghi ca nhận và thời điểm xác nhận vào biên bản (BR-F05), thêm khu vực của biên bản vào ca đang mở, tiếp bước 7.

**Yêu cầu đặc biệt**

- Kết thúc ca không đóng phiên, không đổi order hay hóa đơn (BR-F03).
- Phục vụ còn phiên đang mở chỉ kết thúc ca khi đã bàn giao cho người nhận hoặc quản ca (BR-F04).
- Biên bản bàn giao lưu lâu dài, không sửa sau khi đã được xác nhận; chỉ được đính kèm phần bổ sung (A5). Ca đã chốt không sửa (BR-F09).
- Mục "tiền cọc" trong BR-F05 thuộc tầng Mở rộng, chưa có trong biên bản.

---

## UC-F03 – Chốt ca thu ngân, đối soát tiền

Tầng Nên có. Làm sau khi xong tầng Bắt buộc.

| Mục | Nội dung |
| --- | --- |
| Tên | Chốt ca thu ngân, đối soát tiền (NV30) |
| Tác nhân chính | Thu ngân |
| Tác nhân phụ | Quản ca (xác nhận chênh lệch, duyệt chốt ca) |
| Mục đích | Đối chiếu tiền thực có với số thu theo sổ của ca, ghi nhận mọi chênh lệch |
| Tiền điều kiện | Thu ngân đang có ca **Mở** |
| Hậu điều kiện (thành công) | Có bản chốt ca (`CashClosing`) gồm tiền thực đếm, số theo sổ từng phương thức, chênh lệch; ca **Đã chốt**, không sửa được (BR-F09) |
| Hậu điều kiện (thất bại) | Ca vẫn **Mở**, có thể tiếp tục thu tiền |

**Luồng sự kiện chính**

1. Thu ngân chọn "Chốt ca".
2. Hệ thống tính số thu theo sổ của từng phương thức (tiền mặt, chuyển khoản, thẻ) từ các giao dịch thanh toán gắn với ca (BR-F06).
3. Hệ thống hiển thị báo cáo chốt ca (BR-F08):
   - hủy món, giảm giá, miễn tiền trong ca;
   - giao dịch chuyển khoản còn **Chờ xác nhận**;
   - phần chuyển khoản dư còn **Chờ hoàn** hoặc quản ca đã đánh dấu "Đã hoàn ngoài hệ thống" trong ca, kèm mã tham chiếu (BR-E09, UC-E02 A1);
   - khoản thu hộ đã nộp theo biên bản bàn giao.
4. Thu ngân đếm và nhập tiền mặt thực có.
5. Hệ thống tính chênh lệch = thực đếm − sổ sách (BR-F06). Chênh lệch bằng 0.
6. Thu ngân chọn "Gửi chốt ca"; hệ thống lưu bản chốt ca, chuyển ca sang **Đã bàn giao**.
7. Quản ca kiểm tra và duyệt, trên màn hình của mình hoặc bằng PIN trên thiết bị thu ngân (điểm mở rộng UC-G04); hệ thống ghi người xác nhận, chuyển ca sang **Đã chốt**, ghi nhật ký. Use case kết thúc.

**Luồng thay thế**

- **A1 – Chênh lệch khác 0, trong P09** (bước 5): hệ thống ghi nhận chênh lệch (BR-F07). Thu ngân có thể ghi giải trình; tiếp bước 6.
- **A2 – Chênh lệch vượt P09** (bước 5): hệ thống bắt buộc nhập giải trình, lập biên bản. Ở bước 7, quản ca xác nhận chênh lệch (BR-F07).
- **A3 – Còn giao dịch chuyển khoản chờ xác nhận** (bước 3): hệ thống cảnh báo, yêu cầu thu ngân xác nhận hoặc từ chối từng giao dịch trước khi chốt. Nếu tiền chưa về, giao dịch nằm trong báo cáo chốt ca để quản ca theo dõi.
- **A4 – Phát hiện sai sót sau khi chốt**: không sửa ca đã chốt. Khoản điều chỉnh ghi vào ca hiện tại (BR-F09).
- **A5 – Quản ca từ chối** (bước 7): ca về **Mở**, thu ngân đếm lại từ bước 4.

**Yêu cầu đặc biệt**

- Mọi chênh lệch khác 0 đều lưu, kể cả khi dương (BR-F07).
- Hoàn tiền (BR-F08) thuộc tầng Mở rộng; báo cáo chỉ có mục này khi tính năng được làm.

---

## UC-G02 – Quản lý tài khoản, vai trò

| Mục | Nội dung |
| --- | --- |
| Tên | Quản lý tài khoản, vai trò |
| Tác nhân chính | Quản ca (quản lý) |
| Mục đích | Cấp, sửa, khóa tài khoản nhân viên; gán vai trò; đặt lại mật khẩu, PIN |
| Tiền điều kiện | Quản ca đã đăng nhập |
| Hậu điều kiện (thành công) | Tài khoản được tạo hoặc cập nhật; thay đổi quyền ghi nhật ký kèm giá trị trước/sau (BR-G05) |
| Hậu điều kiện (thất bại) | Tài khoản không đổi |

**Luồng sự kiện chính** (tạo tài khoản)

1. Quản ca mở "Quản lý tài khoản"; hệ thống hiển thị danh sách tài khoản: tên đăng nhập, họ tên, vai trò, trạng thái.
2. Quản ca chọn "Thêm", nhập:
   - tên đăng nhập;
   - họ tên;
   - vai trò;
   - mật khẩu ban đầu;
   - PIN.
3. Hệ thống kiểm tra:
   - tên đăng nhập chưa tồn tại (không phân biệt hoa thường);
   - mật khẩu đủ định dạng; PIN gồm 4–6 chữ số (BR-G02).
4. Hệ thống lưu tài khoản với mật khẩu và PIN băm (BR-G02), trạng thái **Hoạt động**, ghi nhật ký. Use case kết thúc.

**Luồng thay thế**

- **A1 – Dữ liệu không hợp lệ** (bước 3): hệ thống báo lỗi từng ô, quay lại bước 2.
- **A2 – Đổi vai trò**: quản ca chọn tài khoản, đổi vai trò. Hệ thống lưu, ghi nhật ký "đổi quyền" với vai trò trước/sau. Quyền mới áp từ thao tác tiếp theo của nhân viên.
- **A3 – Vô hiệu hóa / kích hoạt lại**: quản ca đổi trạng thái tài khoản. Tài khoản bị vô hiệu hóa không đăng nhập được (UC-G01, A4). Không xóa tài khoản, vì nhật ký và giao dịch cần giữ người thực hiện.
- **A4 – Mở khóa tạm**: quản ca mở khóa tài khoản đang bị khóa do sai mật khẩu/PIN; số lần sai về 0.
- **A5 – Đặt lại mật khẩu hoặc PIN**: quản ca nhập giá trị mới; hệ thống lưu dạng băm, ghi nhật ký (không ghi giá trị).
- **A6 – Tự hạ quyền hoặc tự vô hiệu hóa** (A2, A3): hệ thống từ chối nếu đó là tài khoản quản ca hoạt động cuối cùng.

**Yêu cầu đặc biệt**

- Chỉ vai trò quản ca thực hiện được, kiểm ở backend (BR-G01).
- Mỗi nhân viên một tài khoản, không dùng chung (BR-G02).

---

## UC-G03 – Quản lý tham số P (phần của TV1)

UC-G03 trên biểu đồ tổng thể là "Quản lý danh mục và tham số", chia cho TV2 (khu vực, bàn), TV3 (thực đơn, đơn vị bán), TV1 (tham số P). Thuế suất (P13) quản lý ở UC-H01 của TV4.

| Mục | Nội dung |
| --- | --- |
| Tên | Quản lý tham số P |
| Tác nhân chính | Quản ca (quản lý) |
| Mục đích | Xem và sửa các tham số chính sách P01–P20 lưu trong bảng cấu hình |
| Tiền điều kiện | Quản ca đã đăng nhập |
| Hậu điều kiện (thành công) | Giá trị mới có hiệu lực cho thao tác sau đó, không áp ngược (BR-G09); nhật ký ghi trước/sau (BR-G05) |
| Hậu điều kiện (thất bại) | Tham số không đổi |

**Luồng sự kiện chính**

1. Quản ca mở "Tham số"; hệ thống hiển thị danh sách tham số: mã, tên, giá trị hiện tại.
2. Quản ca chọn một tham số, nhập giá trị mới và lý do.
3. Hệ thống kiểm tra giá trị đúng kiểu và miền của tham số (ví dụ số phút > 0).
4. Hệ thống lưu giá trị mới, ghi nhật ký "đổi tham số" với giá trị trước/sau và lý do.
5. Hệ thống báo đã lưu. Use case kết thúc.

**Luồng thay thế**

- **A1 – Giá trị không hợp lệ** (bước 3): hệ thống báo lỗi, quay lại bước 2.
- **A2 – Tham số do use case khác quản lý** (bước 2): P13 (thuế suất) chỉ xem, sửa tại UC-H01.

**Yêu cầu đặc biệt**

- Thay đổi không áp ngược vào order đã gọi hay hóa đơn đã lập (BR-G09).
- Backend đọc tham số qua `ParamService`, không đặt cứng trong code.

---

## UC-G04 – Phê duyệt bằng PIN quản ca

Use case mở rộng («extend») của UC-C02 (hủy món từ Sẵn sàng trở đi, miễn tiền), UC-E04 (giảm giá vượt P05), UC-E05 (điều chỉnh, hoàn tiền), UC-F02 (duyệt kết thúc ca) và UC-F03 (duyệt chốt ca thu ngân).

| Mục | Nội dung |
| --- | --- |
| Tên | Phê duyệt bằng PIN quản ca |
| Tác nhân chính | Quản ca |
| Mục đích | Cho phép một thao tác vượt quyền của nhân viên ngay trên thiết bị đang dùng |
| Tiền điều kiện | Một use case gốc đang ở điểm mở rộng "cần quản ca duyệt"; quản ca đang trong ca |
| Hậu điều kiện (thành công) | Thao tác gốc được thực hiện; nhật ký ghi riêng người thực hiện và người duyệt (BR-G04) |
| Hậu điều kiện (thất bại) | Thao tác gốc không thực hiện; use case gốc quay lại bước trước điểm mở rộng |

**Luồng sự kiện chính**

1. Use case gốc yêu cầu duyệt. Hệ thống hiển thị hộp duyệt gồm:
   - thao tác;
   - đối tượng (bàn, món, hóa đơn);
   - số tiền;
   - lý do nhân viên đã nhập.
2. Quản ca chọn tên mình và nhập PIN.
3. Hệ thống kiểm tra:
   - tài khoản có vai trò quản ca, đang hoạt động, không bị khóa;
   - PIN đúng.
4. Quản ca chọn "Duyệt".
5. Hệ thống thực hiện thao tác gốc, ghi nhật ký với người thực hiện, người duyệt, thiết bị, trước/sau, lý do. Use case gốc tiếp tục.

**Luồng thay thế**

- **A1 – Sai PIN** (bước 3): hệ thống báo sai, tăng số lần sai của tài khoản quản ca; đủ P11 thì khóa tạm (BR-G03), ghi nhật ký. Quay lại bước 2.
- **A2 – Quản ca từ chối** (bước 4): quản ca chọn "Từ chối", có thể ghi lý do. Thao tác gốc không thực hiện; hệ thống ghi nhật ký lần từ chối.
- **A3 – Tự duyệt hoàn tiền** (bước 3): nếu thao tác là hoàn tiền cho giao dịch do chính quản ca này thu, hệ thống từ chối và yêu cầu quản ca khác (BR-G04).
- **A4 – Hủy**: nhân viên đóng hộp duyệt; thao tác gốc không thực hiện, không ghi nhật ký.

**Yêu cầu đặc biệt**

- Kiểm quyền và PIN ở backend trong cùng yêu cầu thực hiện thao tác, không tin cờ "đã duyệt" từ giao diện (BR-G01).
- Phiên đăng nhập trên thiết bị không đổi sang quản ca; PIN chỉ dùng cho một lần duyệt.

---

## UC-G05 – Xem nhật ký thao tác

| Mục | Nội dung |
| --- | --- |
| Tên | Xem nhật ký thao tác |
| Tác nhân chính | Quản ca |
| Mục đích | Tra cứu ai làm gì, lúc nào, trên thiết bị nào, trước/sau ra sao, để giải quyết khiếu nại và đối soát |
| Tiền điều kiện | Quản ca đã đăng nhập |
| Hậu điều kiện | Không thay đổi dữ liệu |

**Luồng sự kiện chính**

1. Quản ca mở "Nhật ký"; hệ thống hiển thị nhật ký trong ca hiện tại, mới nhất trước.
2. Quản ca lọc theo:
   - khoảng thời gian;
   - người thực hiện hoặc người duyệt;
   - loại thao tác;
   - đối tượng (bàn, phiên, hóa đơn).
3. Hệ thống hiển thị kết quả theo trang.
4. Quản ca chọn một dòng; hệ thống hiển thị chi tiết: giá trị trước/sau, lý do, thiết bị. Use case kết thúc.

**Luồng thay thế**

- **A1 – Không có kết quả** (bước 3): hệ thống báo "Không có thao tác phù hợp".

**Yêu cầu đặc biệt**

- Nhật ký chỉ ghi thêm, không sửa hay xóa từ giao diện lẫn CSDL (BR-G05; trigger `audit_log_append_only`).
- Số điện thoại khách trong nhật ký hiển thị dạng che (BR-G06).

