# Đặc tả use case nhóm B – Gọi món và điều phối bếp/quầy

Người phụ trách: TV3 · Việc 5 (issue #7)
| Use case | Tên | Tác nhân | NV | Tầng |
| --- | --- | --- | --- | --- |
| UC-B01 ★ | Gọi món, gọi thêm, gửi bếp/quầy | Phục vụ (thu ngân, quản ca cùng quyền) | NV03, NV04, NV05, NV09 | Bắt buộc |
| UC-B02 ★ | Chế biến, cập nhật trạng thái món | Bếp, quầy bia | NV21 | Bắt buộc |
| UC-B03 | Báo hết món | Bếp, quầy bia | NV22, NV06 | Bắt buộc |
| UC-B04 | Theo dõi khu vực và món sẵn sàng | Phục vụ | NV12 | Bắt buộc |
| UC-B05 | Theo dõi order tại bàn qua QR | Khách hàng | NV31 | Nên có (ưu tiên 5) |
| UC-G03 | Quản lý danh mục thực đơn và đơn vị bán (phần của TV3) | Quản ca (quản lý) | – | Bắt buộc |

Biểu đồ: [`uml/nhom-b/groupB-usecase.puml`](../uml/nhom-b/groupB-usecase.puml) (use case), [`activity-goi-mon.puml`](../uml/nhom-b/activity-goi-mon.puml) & [`activity-gui-bep-quay.puml`](../uml/nhom-b/activity-gui-bep-quay.puml) (UC-B01), [`activity-che-bien.puml`](../uml/nhom-b/activity-che-bien.puml) (UC-B02), [`activity-bao-het-mon.puml`](../uml/nhom-b/activity-bao-het-mon.puml) (UC-B03), [`seq_analysis_b.puml`](../uml/nhom-b/seq_analysis_b.puml) (tuần tự phân tích), [`vopc_b.puml`](../uml/nhom-b/vopc_b.puml) (VOPC), [`seq_design_b.puml`](../uml/nhom-b/seq_design_b.puml) (tuần tự thiết kế).

Quy ước chung cho cả nhóm:

- Đăng nhập (UC-G01) và đang trong một ca **Mở** (BR-F01) là tiền điều kiện của mọi use case nhân viên trong nhóm B (riêng UC-B05 của khách hàng không cần đăng nhập theo BR-B12).
- Thu ngân và quản ca có đầy đủ quyền gọi món như nhân viên phục vụ (ma trận phân quyền, `docs/02`).
- Thời điểm lấy theo giờ máy chủ (BR-G10). Kiểm quyền ở backend (BR-G01).
- Một phiên phục vụ có nhiều lượt gọi (`Order`); mỗi lượt gọi gồm nhiều dòng món (`OrderLine`). Dòng món có vòng đời: **Chưa gửi → Đã gửi → Đang làm → Sẵn sàng → Đã phục vụ** (`OrderLineStatus`: `NOT_SENT`, `SENT`, `IN_PROGRESS`, `READY`, `SERVED`), ngoại lệ **Đã hủy** (`CANCELLED`) và **Đã trả** (`RETURNED`).
- Hệ thống không quản lý tồn kho; trạng thái món chỉ gồm **Còn món** và **Hết món** (BR-B11).

---

## UC-B01 ★ – Gọi món, gọi thêm, gửi bếp/quầy

Biểu đồ hoạt động: [`activity-goi-mon.puml`](../uml/nhom-b/activity-goi-mon.puml) và [`activity-gui-bep-quay.puml`](../uml/nhom-b/activity-gui-bep-quay.puml). Use case chính của nhóm: phân tích và thiết kế đầy đủ ở việc 6–7.

| Mục | Nội dung |
| --- | --- |
| Tên | Gọi món, gọi thêm, gửi bếp/quầy (NV03, NV04, NV05, NV09) |
| Tác nhân chính | Phục vụ (hoặc thu ngân, quản ca) |
| Tác nhân phụ | Bếp, quầy bia (nhận phiếu qua màn hình real-time / máy in) |
| Mục đích | Ghi nhận yêu cầu gọi món hoặc gọi thêm của khách theo đúng đơn vị bán, chốt giá và chuyển tự động tới bếp/quầy bia không trùng lặp |
| Tiền điều kiện | Nhân viên đã đăng nhập (UC-G01), đang trong ca **Mở** (BR-F01); bàn đã có phiên phục vụ chưa đóng (`Đang phục vụ`, `Chờ thanh toán` hoặc `Đã thanh toán` theo BR-B01) |
| Hậu điều kiện (thành công) | Một `Order` mới được lưu kèm mã chống trùng UUID; các `OrderLine` chuyển sang trạng thái **Đã gửi** với đơn giá đã chốt; nếu phiên đang `Chờ thanh toán` hoặc `Đã thanh toán` thì phiên về `Đang phục vụ` trong cùng lần ghi dữ liệu với order, không xử lý gì ở module Thanh toán; bếp và quầy bia nhận được phiếu tương ứng theo thời gian thực |
| Hậu điều kiện (thất bại) | Không tạo `Order` mới; không gửi phiếu xuống bếp/quầy; trạng thái phiên, tạm tính và hóa đơn giữ nguyên (kể cả khi nhân viên mở màn hình gọi món rồi thoát mà không gửi) |

**Luồng sự kiện chính**

1. Nhân viên chọn một bàn đang có phiên mở và bấm "Gọi món" (hoặc "Gọi thêm").
2. Hệ thống kiểm tra phiên chưa đóng (BR-B01) và hiển thị giao diện thực đơn. Bước này chỉ đọc: chưa đổi trạng thái phiên, chưa vô hiệu tạm tính, chưa mở hóa đơn.
3. Hệ thống hiển thị danh sách món (ưu tiên nhóm món mồi ra nhanh cho tư vấn NV03), đánh dấu khóa các món đang **Hết món** (BR-B03).
4. Nhân viên chọn món, chọn đơn vị bán (cốc, ca, chai, két, đĩa, nồi...), nhập số lượng ($> 0$) và ghi chú chế biến nếu có (BR-B02). Phục vụ có thể chọn nhanh ghi chú thường dùng theo bếp/quầy hoặc nhập tự do.
5. Hệ thống kiểm tra món vẫn còn phục vụ được, tạo dòng món ở trạng thái **Chưa gửi** và khóa đơn giá theo bảng giá tại thời điểm gọi (BR-B02, BR-G09).
6. Nhân viên lặp lại bước 4–5 cho đến khi đủ món khách yêu cầu; có thể sửa số lượng, ghi chú hoặc xóa tự do các dòng đang ở trạng thái **Chưa gửi** (BR-B04).
7. Nhân viên đọc lại toàn bộ danh sách món vừa chọn cho khách nghe và bấm xác nhận "Đã đọc lại" (BR-B04).
8. Nhân viên bấm "Gửi bếp / quầy" (client tự sinh và gửi kèm một mã chống trùng `Idempotency-Key` dạng UUID).
9. Hệ thống kiểm tra mã chống trùng chưa tồn tại (BR-B06) và phiên vẫn chưa đóng (BR-B01), rồi trong một giao dịch CSDL duy nhất: lưu `Order` (ghi người gửi, thời điểm gửi theo giờ máy chủ), chuyển toàn bộ dòng món sang trạng thái **Đã gửi**, tăng phiên bản dòng món của phiên (`line_version`, BR-E05) và, nếu phiên đang `Chờ thanh toán` hoặc `Đã thanh toán`, chuyển phiên về `Đang phục vụ` (A3, A4). Lỗi ở bất kỳ phần nào thì hoàn tác toàn bộ.
10. Sau khi giao dịch hoàn tất, hệ thống phát sự kiện `OrderSent` qua bus sự kiện. Module Điều phối bếp/quầy nhận sự kiện và tự động phân luồng từng dòng món tới nơi chuẩn bị khai báo trong thực đơn (Bếp hoặc Quầy bia) kèm thông tin bàn, giờ gửi, người gửi và ghi chú (BR-B05). Gửi order không tạo hóa đơn và không ghi gì sang module Thanh toán.
11. Hệ thống đẩy sự kiện `order.sent` qua WebSocket tới màn hình Bếp/Quầy bia và cập nhật trang QR theo dõi tại bàn của phiên (BR-B12). Use case kết thúc.

**Luồng thay thế**

- **A1 – Tư vấn món cho khách** (bước 3): khách phân vân chưa biết chọn gì, nhân viên lọc nhóm "Món ra nhanh / Gợi ý" (NV03). Hệ thống chỉ hiển thị các món đang **Còn món** và có cờ ra nhanh để nhân viên tư vấn.
- **A2 – Gọi nhanh lại món đã gọi trước đó** (bước 4): với phiên đã có lịch sử order (đặc biệt là bia hơi/bia chai), nhân viên bấm nút "+1" ngay trên danh sách món đã gọi của bàn (đạt chỉ tiêu NFR03: $\le 2$ chạm).
- **A3 – Gọi thêm khi phiên đang Chờ thanh toán** (bước 2 và 9): nhân viên gọi thêm sau khi đã in phiếu tạm tính. Bước 2–8 diễn ra bình thường và chưa đổi gì. Chỉ khi gửi order thành công (bước 9), hệ thống mới chuyển phiên từ **Chờ thanh toán** về **Đang phục vụ** cùng giao dịch với việc lưu order (BR-B01). Phiếu tạm tính cũ hết hiệu lực vì phiên bản dòng món của phiên đã thay đổi; module Thanh toán kiểm tra phiên bản này khi xem phiếu hoặc thu tiền và yêu cầu lập lại (BR-E05). Nếu nhân viên thoát mà không gửi, phiên và tạm tính cũ giữ nguyên.
- **A4 – Gọi thêm khi phiên Đã thanh toán nhưng khách chưa rời bàn** (bước 2 và 9): nhân viên gọi thêm đồ uống/món ăn. Chỉ khi gửi order thành công (bước 9), hệ thống mới chuyển phiên từ **Đã thanh toán** về **Đang phục vụ** cùng giao dịch với việc lưu order. Các dòng món mới chưa thuộc hóa đơn nào; module Thanh toán gom chúng vào một hóa đơn mới khi lập tạm tính hoặc thanh toán; hóa đơn cũ đã thanh toán được giữ nguyên (BR-B01, BR-E15). Gửi order không tạo hóa đơn; nếu nhân viên thoát mà không gửi, không có dòng món mới nào để gom.
- **A5 – Món vừa bị bếp/quầy báo hết trong lúc đang chọn** (bước 5 hoặc bước 9): hệ thống chặn thêm/gửi dòng món đó, báo "Món vừa hết", yêu cầu nhân viên xóa hoặc đổi món khác cho khách (BR-B03).
- **A6 – Hai nhân viên cùng gọi món cho một phiên** (bước 8–9): hai nhân viên thao tác đồng thời trên hai thiết bị khác nhau. Hệ thống lưu thành hai `Order` độc lập trong cùng phiên, không ghi đè lẫn nhau (BR-B07).
- **A7 – Mất mạng khi bấm gửi, thiết bị tự gửi lại** (bước 8–9): ứng dụng gửi lại yêu cầu kèm `Idempotency-Key` cũ. Hệ thống phát hiện mã đã tồn tại trong CSDL, trả về kết quả của `Order` đã lưu trước đó mà không tạo thêm order hay phiếu bếp trùng lặp (BR-B06, NFR04).
- **A8 – In phiếu giấy và in lại phiếu** (bước 10): nếu trạm có cấu hình máy in phiếu, hệ thống xuất lệnh in. Nếu nhân viên bấm "In lại phiếu" do kẹt giấy/mờ chữ, hệ thống in bản sao có đánh dấu "[IN LẠI]" và không tạo `Order` mới (BR-B06).
- **A9 – Chưa xác nhận đọc lại** (bước 8): nút gửi bị khóa hoặc bị backend từ chối nếu thiếu cờ xác nhận đã đọc lại (BR-B04).

**Yêu cầu đặc biệt**

- Hiệu năng: độ trễ từ lúc máy chủ nhận lệnh gửi đến khi hiện trên màn hình bếp/quầy phải $\le 2$ giây ở 95% lượt gửi (NFR01).
- Thao tác: chọn món mới $\le 3$ chạm trước bước đọc lại; gọi lại bia đã gọi $\le 2$ chạm bao gồm xác nhận (NFR03).
- Thay đổi bảng giá sau thời điểm gửi không làm thay đổi `unitPrice` của các `OrderLine` đã tạo (BR-B02, BR-G09).

---

## UC-B02 ★ – Chế biến, cập nhật trạng thái món

Biểu đồ hoạt động: [`activity-che-bien.puml`](../uml/nhom-b/activity-che-bien.puml). Use case chính của nhóm: phân tích và thiết kế đầy đủ ở việc 6–7.

| Mục | Nội dung |
| --- | --- |
| Tên | Chế biến, cập nhật trạng thái món (NV21) |
| Tác nhân chính | Nhân viên bếp, nhân viên quầy bia |
| Tác nhân phụ | Nhân viên phục vụ (nhận thông báo món sẵn sàng), Quản ca (nhận cảnh báo chậm) |
| Mục đích | Điều phối thứ tự chế biến tại bếp/quầy và thông báo tức thời cho phục vụ khi món hoàn thành |
| Tiền điều kiện | Nhân viên bếp/quầy đã đăng nhập (UC-G01), đang trong ca **Mở** (BR-F01); có dòng món ở trạng thái **Đã gửi** hoặc **Đang làm** thuộc trạm mình |
| Hậu điều kiện (thành công) | Dòng món cập nhật số lượng đã chuẩn bị và chuyển sang **Đang làm** hoặc **Sẵn sàng**; phục vụ và khách (qua QR) nhận cập nhật thời gian thực |
| Hậu điều kiện (thất bại) | Trạng thái và số lượng của dòng món bị lỗi không thay đổi |

**Luồng sự kiện chính**

1. Nhân viên bếp hoặc quầy bia mở màn hình điều phối của trạm (`KITCHEN` hoặc `BAR`).
2. Hệ thống hiển thị các dòng món ở trạng thái **Đã gửi** và **Đang làm**, gộp theo món: tổng số cần làm và tên món ở trên, bên dưới là các bàn đang chờ kèm số lượng, thời gian đã chờ. Món có bàn gửi sớm nhất đứng trước (BR-B08); phần có ghi chú riêng và phần đang làm tách thành mẻ riêng.
3. Nhân viên chọn món ở đầu hàng đợi và bấm "Bắt đầu" cho cả mẻ.
4. Hệ thống cập nhật trạng thái từng dòng món trong mẻ từ **Đã gửi** sang **Đang làm** (BR-B08) và phát WebSocket cập nhật trạng thái lên trang QR của phiên (BR-B12).
5. Sau khi chế biến/pha chế xong, nhân viên bấm "Xong" một lần cho cả mẻ.
6. Với từng dòng món trong mẻ, hệ thống cập nhật `qtyPrepared` bằng số lượng còn hiệu lực (`qtyOrdered - qtyCancelled`), chuyển trạng thái dòng món sang **Sẵn sàng** (BR-B08).
7. Hệ thống đẩy thông báo qua WebSocket tới nhân viên phục vụ phụ trách khu vực của từng bàn (BR-B09) và cập nhật trang QR của phiên. Use case kết thúc.

**Luồng thay thế**

- **A1 – Chuẩn bị và báo sẵn sàng từng phần** (bước 5–6): với mẻ có số lượng lớn (ví dụ 10 cốc bia hơi hoặc 3 đĩa đậu lướt ván), bếp/quầy làm xong trước một phần (ví dụ 5 cốc) và nhập số lượng hoàn thành là 5. Hệ thống chia số đã xong cho bàn gửi trước (BR-B08); với dòng món mới xong một phần, hệ thống cộng dồn `qtyPrepared`, giữ nguyên trạng thái **Đang làm** cho tới khi làm đủ số lượng còn hiệu lực mới chuyển **Sẵn sàng**, đồng thời vẫn báo phục vụ mang phần đã xong ra trước (BR-B08, BR-B09).
- **A2 – Món chờ quá thời gian quy định P06** (bất kỳ lúc nào khi dòng ở **Đã gửi** hoặc **Đang làm**): tác vụ quét định kỳ phát hiện thời gian từ lúc gửi (`sentAt`) đến hiện tại vượt quá tham số `P06` (mặc định 15 phút). Hệ thống đổi màu cảnh báo trên màn hình bếp/quầy và gửi thông báo chậm tới màn hình Quản ca, sơ đồ bàn đánh dấu bàn có món chậm (BR-B09).
- **A3 – Bếp/quầy làm nhanh, bấm "Xong ngay"** (bước 3–5): với món lấy ngay như đồ uống đóng chai/lon, nhân viên bỏ qua "Bắt đầu" và bấm "Xong ngay"; ở bếp phải chạm hai lần để tránh báo nhầm. Hệ thống chuyển thẳng dòng món từ **Đã gửi** sang **Sẵn sàng**, không ghi trạng thái **Đang làm** ở giữa (BR-B08). Mới xong một phần thì theo A1.
- **A4 – Chuyển bàn trong lúc món đang chế biến** (bước 2–5): khi phục vụ thực hiện chuyển bàn (UC-D01), hệ thống tự động cập nhật tên bàn mới trên phiếu của bếp/quầy và phát thông báo đổi bàn mà không tạo lại order (BR-D02).
- **A5 – Mất kết nối WebSocket và kết nối lại** (bước 2): khi mạng Wi-Fi chập chờn rồi có lại, màn hình bếp/quầy tự động gọi API tải lại toàn bộ danh sách phiếu đang mở từ CSDL để đảm bảo không sót phiếu (NFR04).
- **A6 – Lỗi giữa mẻ có nhiều bàn** (bước 4 hoặc 6; ví dụ một bàn vừa hủy món): hệ thống ghi lần lượt từng dòng món, dừng ở dòng bị lỗi và báo lý do. Các bàn đã ghi trước đó giữ nguyên, danh sách tải lại để bếp/quầy thấy đúng phần còn phải báo.
- **A7 – Báo xong nhầm** (sau bước 7 hoặc A1, A3): bếp/quầy chọn dòng món và số phần chưa mang ra cần đưa về **Đang làm** (mặc định là tất cả). Hệ thống từ chối nếu số đã báo xong vừa bị máy khác thay đổi, có yêu cầu hủy chờ xử lý hoặc số đã chuẩn bị vượt số còn hiệu lực. Hệ thống trừ số báo nhầm khỏi `qtyPrepared`, giữ `readyAt` nếu vẫn còn phần chờ mang ra, ghi nhật ký và báo phục vụ (BR-B08, BR-G05).

**Yêu cầu đặc biệt**

- Trình tự **Đã gửi → Đang làm → Sẵn sàng** (A3 được bỏ qua **Đang làm**). Chỉ sửa báo xong nhầm theo A7, không lùi phần đã mang ra (BR-B08).
- Giao diện tối ưu cho môi trường bếp/quầy: cỡ chữ $\ge 16\text{px}$, nút bấm $\ge 44\text{px}$, phân biệt trạng thái bằng cả màu sắc và nhãn chữ (NFR09).

---

## UC-B03 – Báo hết món

Biểu đồ hoạt động: [`activity-bao-het-mon.puml`](../uml/nhom-b/activity-bao-het-mon.puml).

| Mục | Nội dung |
| --- | --- |
| Tên | Cập nhật khả năng phục vụ món / Báo hết món (NV22, NV06) |
| Tác nhân chính | Nhân viên bếp, nhân viên quầy bia (hoặc quản ca) |
| Tác nhân phụ | Nhân viên phục vụ (nhận danh sách dòng món bị ảnh hưởng để báo khách) |
| Mục đích | Khóa ngay các món/đồ uống vừa hết nguyên liệu để phục vụ không gọi nhầm, đồng thời rà soát các order đã lỡ gửi trước đó |
| Tiền điều kiện | Nhân viên bếp/quầy đã đăng nhập (UC-G01), đang trong ca **Mở** (BR-F01) |
| Hậu điều kiện (thành công) | Món chuyển sang **Hết món** (hoặc **Còn món**); thực đơn trên toàn bộ thiết bị cập nhật tức thời; các dòng đã gửi chưa làm được liệt kê để xử lý theo NV06 |
| Hậu điều kiện (thất bại) | Trạng thái món không đổi |

**Luồng sự kiện chính**

1. Nhân viên bếp hoặc quầy bia mở bảng "Tình trạng thực đơn" trên màn hình trạm.
2. Hệ thống hiển thị danh sách món thuộc trạm kèm trạng thái hiện tại (**Còn món** / **Hết món**).
3. Nhân viên chọn món vừa hết nguyên liệu và gạt sang trạng thái **Hết món**.
4. Hệ thống cập nhật `MenuItem.available = false` (không trừ tồn kho - BR-B11), ghi nhật ký thao tác.
5. Hệ thống phát sự kiện WebSocket cập nhật thực đơn tới toàn bộ thiết bị phục vụ để khóa chọn mới (BR-B03).
6. Hệ thống tự động truy vấn các dòng món thuộc món vừa báo hết đang ở trạng thái **Đã gửi** (chưa bắt đầu làm) trên các phiên đang mở (BR-B10).
7. Nếu có dòng món bị ảnh hưởng, hệ thống hiển thị danh sách bàn và số lượng bị ảnh hưởng cho bếp/quầy và gửi cảnh báo tới phục vụ phụ trách các bàn đó để thực hiện đổi hoặc hủy món cho khách (chuyển sang UC-C02 / NV06 - BR-C03). Use case kết thúc.

**Luồng thay thế**

- **A1 – Báo có lại món** (bước 3): khi nguyên liệu đã được bổ sung, nhân viên bếp/quầy chọn món đang **Hết món** và gạt lại sang **Còn món**. Hệ thống cập nhật `MenuItem.available = true` và mở khóa gọi món trên toàn bộ thiết bị.
- **A2 – Không có dòng món nào đang chờ làm** (bước 7): hệ thống thông báo "Đã khóa món thành công, không có order nào đang chờ bị ảnh hưởng" và kết thúc.

**Yêu cầu đặc biệt**

- Không cài đặt chức năng nhập giới hạn số suất còn lại (thuộc tầng Mở rộng theo mục 8 của `docs/01`); hệ thống chỉ quản lý trạng thái nhị phân Còn món / Hết món (BR-B11).

---

## UC-B04 – Theo dõi khu vực và món sẵn sàng

| Mục | Nội dung |
| --- | --- |
| Tên | Theo dõi khu vực và món sẵn sàng (NV12) |
| Tác nhân chính | Nhân viên phục vụ |
| Mục đích | Giúp phục vụ quản lý nhiều bàn cùng lúc, nắm bắt ngay món nào đã chế biến xong để mang ra kịp thời |
| Tiền điều kiện | Phục vụ đã đăng nhập (UC-G01), đang trong ca **Mở** và đã nhận ít nhất một khu vực (UC-F01) |
| Hậu điều kiện (thành công) | Phục vụ nắm được danh sách món sẵn sàng và chuyển sang thao tác phục vụ món (UC-C01) |
| Hậu điều kiện (thất bại) | Không thay đổi dữ liệu |

**Luồng sự kiện chính**

1. Phục vụ mở màn hình tổng quan khu vực phụ trách (hoặc tab "Món chờ mang ra").
2. Hệ thống truy vấn và hiển thị danh sách các dòng món ở trạng thái **Sẵn sàng** (hoặc có phần `qtyPrepared > qtyServed`) thuộc các phiên trong khu vực của nhân viên và các phiên do chính nhân viên đó phụ trách nhưng đã chuyển bàn sang khu khác (BR-B09), sắp xếp theo thời gian báo sẵn sàng lâu nhất lên đầu.
3. Khi bếp/quầy báo sẵn sàng một món mới (UC-B02), hệ thống đẩy thông báo real-time qua WebSocket, phát âm báo/rung nhẹ và tự động cập nhật danh sách mà không cần tải lại trang (BR-B09).
4. Phục vụ đối chiếu bàn, nhận món tại quầy/bếp và bấm vào dòng món để chuyển sang ghi nhận đã phục vụ (UC-C01). Use case kết thúc.

**Luồng thay thế**

- **A1 – Lọc theo bàn cụ thể** (bước 2): phục vụ chọn một bàn trên sơ đồ để chỉ xem các món đang chờ làm và đã sẵn sàng của riêng bàn đó.
- **A2 – Không có món nào sẵn sàng** (bước 2): hệ thống hiển thị trạng thái trống "Hiện chưa có món sẵn sàng chờ mang ra".

**Yêu cầu đặc biệt**

- Chỉ hiển thị các bàn thuộc khu vực nhân viên đang phụ trách trong ca (trừ quản ca có thể xem toàn bộ quán).

---

## UC-B05 – Theo dõi order tại bàn qua QR

Tầng Nên có (ưu tiên 5). Làm sau khi hoàn thành các chức năng tầng Bắt buộc.

| Mục | Nội dung |
| --- | --- |
| Tên | Theo dõi order tại bàn qua QR (NV31) |
| Tác nhân chính | Khách hàng |
| Mục đích | Cho phép khách ngồi tại bàn tự kiểm tra danh sách món đã gọi và tiến độ chế biến theo thời gian thực |
| Tiền điều kiện | Bàn đang có phiên phục vụ mở và đã sinh mã QR phiên (UC-A04) |
| Hậu điều kiện (thành công) | Khách xem được danh sách món và trạng thái cập nhật real-time; dữ liệu hệ thống không bị thay đổi |
| Hậu điều kiện (thất bại) | Hiển thị thông báo mã QR không hợp lệ hoặc phiên đã kết thúc |

**Luồng sự kiện chính**

1. Khách hàng dùng camera điện thoại quét mã QR in trên phiếu tại bàn (hoặc mã QR nhân viên mở trên màn hình).
2. Trình duyệt mở đường dẫn công khai chứa mã ngẫu nhiên của phiên (`qrToken`).
3. Hệ thống kiểm tra `qrToken` hợp lệ và phiên chưa ở trạng thái **Đã đóng** (BR-B12).
4. Hệ thống hiển thị trang chỉ đọc gồm: tên bàn/khu vực, danh sách các món đã gọi, đơn vị bán, số lượng và trạng thái hiện tại (**Đã gửi**, **Đang làm**, **Sẵn sàng**, **Đã phục vụ**, **Đã hủy**).
5. Khi bếp/quầy hoặc phục vụ cập nhật trạng thái món, hệ thống đẩy sự kiện qua WebSocket cập nhật trực tiếp giao diện trên điện thoại khách (BR-B12). Use case kết thúc khi khách đóng trang.

**Luồng thay thế**

- **A1 – Phiên đã đóng hoặc mã QR không tồn tại** (bước 3): khi khách đã thanh toán và rời bàn (UC-F04), `qrToken` hết hiệu lực. Hệ thống hiển thị thông báo "Phiên phục vụ đã kết thúc" và không hiển thị dữ liệu món (BR-B12).
- **A2 – Chuyển bàn hoặc gộp phiên** (bước 3–5): nếu bàn chuyển sang vị trí mới (UC-D01), mã QR cũ vẫn giữ nguyên hiệu lực theo phiên; nếu hai phiên gộp lại (UC-D02), hệ thống dùng mã QR của phiên còn lại (BR-B12).

**Yêu cầu đặc biệt**

- Trang hoàn toàn chỉ đọc: không yêu cầu khách đăng nhập, không cho phép khách tự bấm gọi món hay hủy món trên giao diện này (BR-B12).
- Bảo mật thông tin: tuyệt đối không hiển thị họ tên, số điện thoại khách đặt bàn hay tên nhân viên phục vụ trên trang QR (BR-B12, BR-G06).

---

## UC-G03 – Quản lý danh mục thực đơn và đơn vị bán (phần của TV3)

UC-G03 trên biểu đồ tổng thể là "Quản lý danh mục và tham số", phân chia cho TV2 (khu vực, bàn), TV3 (thực đơn, đơn vị bán), TV1 (tham số P) và TV4 (nhóm thuế tại UC-H01).

| Mục | Nội dung |
| --- | --- |
| Tên | Quản lý danh mục thực đơn và đơn vị bán |
| Tác nhân chính | Quản ca (quản lý) |
| Mục đích | Thêm mới, cập nhật thông tin món ăn/đồ uống, nơi chế biến, nhóm thuế và bảng giá theo từng đơn vị bán |
| Tiền điều kiện | Quản ca đã đăng nhập (UC-G01) |
| Hậu điều kiện (thành công) | Món và đơn vị bán được lưu; thay đổi giá có hiệu lực cho các lượt gọi sau đó, không áp ngược vào order đã gọi (BR-G09); ghi nhật ký nếu có sửa giá (BR-G05) |
| Hậu điều kiện (thất bại) | Danh mục thực đơn không thay đổi |

**Luồng sự kiện chính** (thêm hoặc sửa món và đơn vị bán)

1. Quản ca mở mục "Quản lý thực đơn".
2. Hệ thống hiển thị danh sách món kèm trạm chế biến (`KITCHEN` / `BAR`), nhóm thuế, trạng thái phục vụ và các đơn vị bán đi kèm.
3. Quản ca chọn "Thêm món" (hoặc chọn một món có sẵn để sửa), nhập:
  - tên món;
  - trạm chế biến (`KITCHEN` hoặc `BAR` - BR-B05);
  - nhóm thuế (`taxGroupId` và cờ đồ uống có cồn `isAlcohol` - BR-H01);
  - cờ món ra nhanh (`quickServe` phục vụ tư vấn NV03);
  - danh sách đơn vị bán (`SaleUnit`): tên đơn vị (cốc, ca, lít, tháp, chai, két, đĩa, gói...), đơn giá bán đã gồm thuế (BR-B02, P14), được trả lại khi chưa dùng hay không (P07, BR-C08) và giá hoàn trả mỗi chai nếu là đơn vị "két" (BR-E04).
4. Hệ thống kiểm tra tính hợp lệ: tên món không trùng, có ít nhất một đơn vị bán, đơn giá $\ge 0$.
5. Hệ thống lưu thông tin món và đơn vị bán; nếu có thay đổi đơn giá của đơn vị bán cũ, hệ thống ghi nhật ký "sửa giá" kèm giá trước/sau và lý do (BR-G05). Use case kết thúc.

**Luồng thay thế**

- **A1 – Ngừng kinh doanh món** (bước 3): quản ca chuyển trạng thái kinh doanh của món sang "Ngừng bán" (khác với "Hết món" tạm thời trong ngày). Hệ thống ẩn món khỏi thực đơn gọi món nhưng vẫn giữ bản ghi trong CSDL để bảo toàn lịch sử các hóa đơn cũ.
- **A2 – Dữ liệu nhập không hợp lệ** (bước 4): hệ thống báo lỗi cụ thể từng trường (thiếu đơn vị bán, giá âm...) và quay lại bước 3.

**Yêu cầu đặc biệt**

- Chỉ vai trò `QUAN_CA` được phép thêm/sửa thực đơn và bảng giá, kiểm tra ở backend (BR-G01, BR-G09).
- Mọi thay đổi đơn giá chỉ áp dụng cho các dòng món được tạo sau thời điểm lưu, không làm thay đổi tiền của các `OrderLine` đã gọi trước đó (BR-G09).
