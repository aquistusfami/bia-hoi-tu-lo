# Đặc tả use case nhóm E+H – Kiểm đồ, tạm tính, thanh toán và thuế

| Use case | Tên | Tác nhân | NV | Tầng |
| --- | --- | --- | --- | --- |
| UC-E01 ★ | Kiểm đồ, lập tạm tính | Phục vụ, thu ngân (quản ca cùng quyền); quầy bia xác nhận đồ trả | NV13, NV26 | Bắt buộc |
| UC-E02 ★ | Thanh toán | Thu ngân (quản ca cùng quyền; phục vụ thu hộ nếu được cấp: chưa cài ở bản Bắt buộc, mục 4 điểm 9) | NV14 | Bắt buộc với tiền mặt, chuyển khoản; hỗn hợp: Nên có, ưu tiên 3; một phần: Nên có |
| UC-E03 | Tách hóa đơn | Thu ngân | NV27 | Nên có, ưu tiên 2 (theo món) |
| UC-E04 | Áp dụng giảm giá | Thu ngân, quản ca duyệt khi vượt P05 | NV28 | Nên có |
| UC-E05 | Điều chỉnh, hoàn tiền sau thanh toán | Thu ngân, quản ca duyệt | NV29 | Mở rộng (chỉ đặc tả) |
| UC-H01 | Quản lý thuế suất theo nhóm món, xem doanh thu theo nhóm thuế | Quản ca (quản lý) | – (nhóm H) | Bắt buộc |

Kịch bản nghiệm thu liên quan (docs/01 mục 10): 7, 12, 18–26. Biểu đồ: sẽ lưu ở `docs/uml/nhom-eh/`.

Quy ước chung cho cả nhóm:

- Đăng nhập (UC-G01) và đang trong một ca **Mở** (BR-F01) là tiền điều kiện của mọi use case nhân viên trong nhóm; riêng UC-H01 là use case quản trị của quản ca, không cần điều kiện ca (như nhóm F+G).
- Thời điểm lấy theo giờ máy chủ (BR-G10). Kiểm quyền ở backend theo ma trận phân quyền nhóm G (BR-G01). Quản ca có mọi quyền của các vai khác.
- Phiên phục vụ có vòng đời **Đang phục vụ → Chờ thanh toán → Đã thanh toán → Đã đóng** (`SessionStatus`: `SERVING`, `AWAITING_PAYMENT`, `PAID`, `CLOSED`). Nhóm E đưa phiên tới `PAID` (ngoại lệ khách bỏ về: UC-E02 A9 chuyển sang UC-F04 A3 để đóng phiên với khoản thất thu); đóng phiên thông thường là UC-F04 (TV2).
- Hóa đơn: **Mở → Trả một phần → Đã thanh toán** (`InvoiceStatus`: `OPEN`, `PARTIALLY_PAID`, `PAID`). Trạng thái *Đã điều chỉnh* thuộc UC-E05, tầng Mở rộng, chưa có trong mô hình.
- Giao dịch thanh toán: **Chờ xác nhận → Thành công / Thất bại** (`PaymentStatus`: `PENDING`, `SUCCEEDED`, `FAILED`). Tiền mặt và thẻ (ghi nhận) thành công ngay khi thu ngân ghi; chuyển khoản ở Chờ xác nhận cho tới khi thu ngân thấy tiền về (BR-E11).
- Mọi số tiền tính bằng đồng (số nguyên). Giá niêm yết đã gồm thuế (P14); quán tính thuế theo phương pháp khấu trừ (P15).
- Không có ghi nợ khách (BR-E16). Đặt cọc, hoàn tiền và hóa đơn điện tử thuộc tầng Mở rộng: chỉ nêu ở luồng thay thế, không cài đặt.
- Mỗi giao dịch thành công ghi **số tiền thực nhận** và tách thành **phần phân bổ vào hóa đơn** (không vượt còn phải trả lúc ghi) và **phần dư** (nếu có). Số đã thu của hóa đơn, điều kiện Đã thanh toán và doanh thu tính thuế chỉ dùng phần phân bổ; số thực nhận dùng để đối soát chốt ca (BR-F06). Tiền mặt dư trả ngay bằng tiền thối; chuyển khoản dư ghi phần dư **Chờ hoàn** (UC-E02 A1).

---

## 1. Đặc tả use case

### UC-E01 ★ Kiểm đồ, lập tạm tính

| Mục | Nội dung |
| --- | --- |
| Tên | Kiểm đồ, lập tạm tính (Check returns and prepare pre-bill) |
| Tác nhân chính | Phục vụ kiểm đồ tại bàn, thu ngân lập tạm tính tại quầy (quản ca làm được cả hai; thu ngân kiểm đồ hộ thì quản ca duyệt) |
| Tác nhân phụ | Quầy bia (xác nhận đồ trả, BR-C08) |
| Mục đích | Khi khách muốn thanh toán: chốt các món đã dùng, ghi đồ uống khách trả lại, rồi cho khách xem số tiền phải trả trước khi thu |
| Tiền điều kiện | Phiên đang phục vụ hoặc chờ thanh toán |
| Hậu điều kiện (thành công) | Phiên ở Chờ thanh toán; số đã trả của các dòng món cập nhật theo xác nhận của quầy bia; phiếu tạm tính hiển thị/in với thời điểm lập; mỗi lần in được đếm và ghi nhật ký |
| Hậu điều kiện (thất bại) | Số lượng dòng món không đổi; chưa có phiếu tạm tính |

#### Luồng sự kiện chính

1. Khách yêu cầu thanh toán. Nhân viên mở **phiên phục vụ** của bàn và chọn "Yêu cầu thanh toán".
2. Nếu phiên đang ở **Đang phục vụ**, hệ thống chuyển phiên sang **Chờ thanh toán** (BR-E01) và báo cho thu ngân.
3. Hệ thống kiểm tra các **dòng món** đã gửi mà chưa phục vụ đủ (Đã gửi, Đang làm, Sẵn sàng). Không còn dòng nào như vậy thì tiếp bước 4.
4. Hệ thống hiện danh sách **kiểm đồ**: mọi dòng món đã phục vụ còn phải trả tiền, kèm số đã phục vụ, số đã miễn, số đã trả (với két: số chai đã trả, kèm quy cách số chai/két) (BR-E02). Món gọi nhiều lần gộp thành một dòng, bên dưới ghi giờ gửi và số đã phục vụ của từng lượt gọi.
5. Nhân viên đưa khách xem hoặc in **phiếu kiểm đồ** (danh sách ở bước 4, không có giá và tiền), đọc từng món cho khách xác nhận, thu lại đồ chưa dùng và nhập số **đồ trả** cho từng dòng có đơn vị bán được trả (chai/lon nguyên nắp, hàng đóng gói chưa bóc, theo P07; dòng két nhập theo số chai trả lại), rồi chọn "Gửi quầy xác nhận". Không có đồ trả thì chọn "Đã kiểm đồ", hệ thống ghi như cuối bước 7 rồi sang bước 8.
6. Hệ thống gửi yêu cầu xác nhận tới màn hình quầy bia.
7. Quầy bia nhận lại đồ, xác nhận đúng số lượng. Hệ thống cộng số đã trả của dòng món (BR-C08): đơn vị thường cộng vào số đã trả `qtyReturned` (đếm theo đơn vị bán), dòng két cộng vào số chai đã trả `bottlesReturned`; nếu dòng không còn số lượng tính tiền (đơn vị thường trả hết phần chưa miễn, hoặc dòng két trả hết số chai đã phục vụ chưa miễn) thì chuyển sang **Đã trả**. Két Đã trả vẫn còn tiền khi giá két lớn hơn tổng giá hoàn các chai (BR-E04). Hết yêu cầu chờ thì hệ thống ghi phiên đã kiểm đồ (ai, lúc nào) và báo thu ngân (BR-E02).
8. Thu ngân mở bàn đã kiểm đồ thì vào thẳng bước này. Hệ thống tính **tạm tính** theo mục 2: từng dòng (món, đơn vị bán, số lượng tính tiền, đơn giá đã chốt lúc gọi, thành tiền), tổng tiền hàng, giảm giá (nếu đã có hóa đơn Mở/Trả một phần), thuế theo nhóm (tham khảo), số đã thu và **còn phải trả** (BR-E03, BR-E04, BR-E06, BR-H03).
9. Hệ thống hiện phiếu tạm tính; nhân viên in hoặc đưa màn hình cho khách xem. Khi bấm in, hệ thống tăng số lần in của phiên và ghi nhật ký người in, giờ in; từ lần thứ hai phiếu ghi "In lần N". Màn hình ghi rõ chưa thu tiền và thời điểm lập; bản in ghi "PHIẾU TẠM TÍNH", "CHƯA THANH TOÁN", thời điểm lập và "Giá đã gồm thuế GTGT", không in số thuế (BR-E05, BR-H03). Use case kết thúc; thu tiền theo UC-E02.

#### Luồng thay thế

- **A1 – Còn món chưa phục vụ** (bước 3; BR-E01): hệ thống liệt kê các dòng đó và chưa cho lập tạm tính. Nhân viên phục vụ nốt (UC-C01) hoặc hủy theo trạng thái (UC-C02), rồi quay lại bước 3.
- **A2 – Không còn món phải trả tiền** (bước 4; mọi món đã hủy, miễn, trả hết hoặc đã thu tiền; két trả hết chai mà còn chênh lệch giá thì vẫn phải kiểm): bỏ qua kiểm đồ, sang bước 8.
- **A3 – Đồ trả không hợp lệ** (bước 5): với đơn vị thường, số trả vượt `số đã phục vụ − số đã trả − số được miễn`; với đơn vị két, tổng số chai trả vượt `(số đã phục vụ − số được miễn) × số chai/két`; hoặc đơn vị bán không được trả (bia hơi đã rót, món đã chế biến, P07): hệ thống báo lỗi, quay lại bước 5.
- **A4 – Quầy bia xác nhận số khác** (bước 7): quầy bia nhập số thực nhận (nhỏ hơn số nhân viên ghi); hệ thống chỉ ghi số quầy xác nhận và báo nhân viên. Tiếp bước 8.
- **A5 – Quầy bia chưa xác nhận** (bước 7): hệ thống chưa lập tạm tính, hiện "Chờ quầy bia xác nhận đồ trả". Nhân viên có thể rút yêu cầu trả (khách giữ lại đồ) rồi sang bước 8. Hóa đơn đã lập mà chưa thu tiền thì cũng đợi quầy xác nhận xong mới thu hoặc xác nhận chuyển khoản (UC-E02).
- **A6 – Két bán giá riêng** (bước 7–8; BR-E04): chai trả lại từ dòng đơn vị "két" được trừ theo giá hoàn mỗi chai khai báo trên đơn vị bán "két", không theo giá lẻ (xem mục 2.2).
- **A7 – Khách gọi thêm sau khi có tạm tính** (kịch bản 22; BR-B01, BR-E05): gọi món theo UC-B01; phiên về Đang phục vụ, phiếu tạm tính đã in hết hiệu lực. Dấu đã kiểm đồ bị xóa (BR-E02), lần yêu cầu thanh toán sau làm lại từ bước 1. Phiên nhận món mang nhầm hoặc nhận phiên gộp cũng phải kiểm lại.
- **A8 – Dòng món thay đổi sau khi in** (BR-E05): có hủy, đổi, miễn tiền hay trả đồ sau thời điểm lập phiếu thì màn hình thu ngân đánh dấu phiếu đã in "hết hiệu lực"; thanh toán luôn theo số tính lại.
- **A9 – Xem lại tạm tính**: nhân viên chọn "Tạm tính" khi phiên đang Chờ thanh toán; hệ thống tính lại từ bước 8. Xem trên màn hình không tính là một lần in.
- **A11 – Khách không đồng ý số lượng trên phiếu kiểm đồ** (bước 5): nhân viên dò từng lượt gọi cùng khách. Món mang nhầm hoặc ghi nhầm xử lý theo UC-C02 (BR-C09, BR-C10), rồi quay lại bước 4.
- **A10 – Thu ngân kiểm đồ hộ phục vụ** (bước 5; BR-E02): thu ngân chọn quản ca, quản ca nhập PIN (UC-G04) rồi bấm "Đã kiểm đồ"; hệ thống ghi thu ngân là người kiểm, quản ca là người duyệt. Thiếu hoặc sai PIN thì không ghi, phiên vẫn chưa kiểm đồ.

#### Yêu cầu đặc biệt

- Quyền "Kiểm đồ với khách": phục vụ, quản ca, thu ngân khi quản ca duyệt; "Lập tạm tính": phục vụ, thu ngân, quản ca; "Xác nhận đồ trả": quầy bia, quản ca (ma trận nhóm G, BR-G01).
- Phiếu tạm tính chỉ để xem, không thu tiền, không tạo hóa đơn (BR-E05). In lại không cần quản ca duyệt. Trình duyệt không cho biết giấy đã ra hay chưa, nên hệ thống đếm lần bấm in.
- Phiếu kiểm đồ in bao nhiêu lần cũng được, không đếm, vì không có số tiền.
- Đơn giá lấy theo giá chốt trên dòng món lúc gọi (BR-B02), không theo bảng giá hiện tại.
- Thuế tạm tính lấy theo thuế suất tại thời điểm lập phiếu, chỉ hiện trên màn hình để tham khảo; thuế chính thức chốt khi hóa đơn sang Đã thanh toán (BR-H02).
- Yêu cầu xác nhận đồ trả tới quầy bia theo thời gian thực; thao tác phản hồi ≤ 1 giây (NFR02).
- Chữ ≥ 16px, nút ≥ 44px (NFR09).

**Thuật ngữ chính:** Phiên phục vụ, Dòng món, Kiểm đồ, Đồ trả, Số lượng tính tiền, Phiếu kiểm đồ, Phiếu tạm tính, Còn phải trả.

### UC-E02 ★ Thanh toán

| Mục | Nội dung |
| --- | --- |
| Tên | Thanh toán (Take payment) |
| Tác nhân chính | Thu ngân (quản ca cùng quyền; phục vụ thu hộ nếu được cấp: chưa cài ở bản Bắt buộc, mục 4 điểm 9)|
| Tác nhân phụ | Quản ca (nhận cảnh báo chuyển khoản chậm, xử lý khách bỏ về) |
| Mục đích | Thu tiền của khách cho một hóa đơn bằng tiền mặt, chuyển khoản hoặc thẻ, ghi đúng giao dịch vào ca của người thu |
| Tiền điều kiện | Phiên ở Chờ thanh toán, không còn món chưa phục vụ và đã hoàn tất kiểm đồ nếu có (UC-E01) |
| Hậu điều kiện (thành công) | Hóa đơn sang Đã thanh toán, thuế suất và tiền thuế từng nhóm được chốt; giao dịch gắn với ca của người thu (BR-F06); khi mọi hóa đơn của phiên đã thanh toán thì phiên sang Đã thanh toán, bàn vẫn Có khách (BR-E14) |
| Hậu điều kiện (thất bại) | Hóa đơn và các giao dịch thành công trước đó giữ nguyên; không có giao dịch trùng |

#### Luồng sự kiện chính (một hóa đơn, trả đủ một lần)

1. Thu ngân mở phiên ở Chờ thanh toán, chọn "Thanh toán".
2. Hệ thống lập **hóa đơn** (kiểu tách: không tách) gồm mọi dòng món có số lượng tính tiền > 0 (hoặc thành tiền > 0) chưa thuộc hóa đơn đã thanh toán, hoặc mở hóa đơn đang **Mở** / **Trả một phần** được chọn của phiên. Hệ thống hiện số phải trả, số đã thu, còn phải trả.
3. Thu ngân chọn **phương thức**: tiền mặt.
4. Thu ngân nhập số tiền khách đưa.
5. Hệ thống kiểm tra số tiền đưa ≥ còn phải trả, tính **tiền thối** = số đưa − còn phải trả (BR-E09).
6. Thu ngân xác nhận. Hệ thống ghi **giao dịch thanh toán** thành công với số tiền bằng còn phải trả (kèm tiền khách đưa, tiền thối), gắn người thu và ca của người thu, thời điểm theo giờ máy chủ (BR-G10); giao dịch mang mã chống trùng và phiên bản hóa đơn (BR-E12).
7. Tổng **phần phân bổ** của các giao dịch thành công bằng số phải trả: hệ thống chuyển hóa đơn sang **Đã thanh toán**, ghi thời điểm này và chốt thuế suất và tiền thuế từng nhóm theo đó (BR-H02, BR-H03).
8. Mọi hóa đơn của phiên đã thanh toán: hệ thống chuyển phiên sang **Đã thanh toán**; bàn vẫn Có khách cho tới khi nhân viên xác nhận khách rời (UC-F04, BR-E14).
9. Hệ thống in hóa đơn (phiếu thanh toán) gồm thông tin người bán (P19), mã hóa đơn, thời điểm lập, dòng món (tên, đơn vị, số lượng, đơn giá, thành tiền), giảm giá (nếu có), giá chưa thuế, thuế suất, tiền thuế từng nhóm, tổng tiền, phương thức, tiền thối. Use case kết thúc.

#### Luồng thay thế

- **A1 – Chuyển khoản** (bước 3; kịch bản 23; BR-E11):
  1. Thu ngân nhập số tiền cần chuyển (mặc định bằng còn phải trả). Hệ thống sinh mã QR chuyển khoản (chuẩn VietQR) cho hóa đơn, tới tài khoản của quán theo P20, ghi sẵn số tiền và nội dung là mã hóa đơn; tạo giao dịch chuyển khoản ở **Chờ xác nhận**.
  2. Khách chuyển tiền. Thu ngân kiểm tra tiền đã về tài khoản quán (ứng dụng ngân hàng, loa báo), đối chiếu số tiền và nội dung; không dựa vào ảnh chụp của khách.
  3. Thu ngân chọn "Đã nhận tiền" và nhập **số tiền thực nhận** (mặc định bằng số trên mã QR). Hệ thống chuyển giao dịch sang Thành công, ghi đủ số thực nhận và tách: phần phân bổ = min(số thực nhận, còn phải trả); phần dư = số thực nhận − phần phân bổ.
    - Tổng phần phân bổ bằng số phải trả thì tiếp bước 7; nhỏ hơn thì hóa đơn sang **Trả một phần** (theo A4).
    - Có phần dư (BR-E09): hóa đơn vẫn sang Đã thanh toán theo phần phân bổ; phần dư ghi trên giao dịch ở trạng thái **Chờ hoàn**, không tính vào doanh thu hay thuế; hệ thống báo quản ca và ghi nhật ký. Ví dụ: hóa đơn 100.000đ, khách chuyển 120.000đ → giao dịch thực nhận 120.000đ, phân bổ 100.000đ, dư 20.000đ Chờ hoàn; hóa đơn Đã thanh toán.
    - Phần dư được hoàn theo UC-E05 A3 (tầng Mở rộng). Bản cài đặt Bắt buộc chưa có UC-E05: phần dư Chờ hoàn hiện trong danh sách cần xử lý của quản ca, trong biên bản bàn giao và báo cáo chốt ca (BR-F05, BR-F08), cho tới khi quản ca hoàn tiền ngoài hệ thống và đánh dấu "Đã hoàn ngoài hệ thống" kèm mã tham chiếu chuyển trả và lý do (nhật ký ghi người thực hiện, BR-G05; đã chốt, mục 4 điểm 11).
  4. Quá P08 mà giao dịch vẫn Chờ xác nhận: hệ thống báo quản ca. Khách chuyển sang phương thức khác thì thu ngân đánh dấu giao dịch Thất bại và quay lại bước 3.
- **A2 – Thẻ** (bước 3): thu ngân quẹt thẻ trên máy POS của ngân hàng rồi ghi giao dịch thẻ với mã tham chiếu trên phiếu POS; giao dịch Thành công, tiếp bước 7 (hoặc A4 nếu trả một phần). Hệ thống không lưu số thẻ (BR-G08).
- **A3 – Tiền đưa không đủ** (bước 5): hệ thống báo thiếu; thu ngân nhập lại, hoặc ghi số đó như một phần (A4, A5).
- **A4 – Thanh toán hỗn hợp** (Nên có, ưu tiên 3; kịch bản 21; BR-E09): thu ngân ghi một giao dịch với số tiền nhỏ hơn còn phải trả; hệ thống cập nhật hóa đơn sang **Trả một phần**, hiện còn phải trả, quay lại bước 3 với phương thức khác. Giao dịch chuyển khoản còn Chờ xác nhận chưa tính vào số đã thu. Hóa đơn chỉ sang Đã thanh toán khi tổng phần phân bổ của các giao dịch thành công bằng số phải trả.
- **A5 – Thanh toán một phần, khách về trước** (Nên có; kịch bản 19; BR-E08): hóa đơn ở Trả một phần, phiên vẫn Chờ thanh toán cho những người ở lại; còn phải trả = phải trả − đã thu. Muốn khách đó trả đúng phần món của mình thì tách hóa đơn theo món trước (UC-E03).
- **A6 – Hai thu ngân cùng thao tác** (kịch bản 24; BR-E12): khi ghi giao dịch, phiên bản hóa đơn đã bị người khác thay đổi; hệ thống từ chối, báo "Hóa đơn vừa được thu ngân khác cập nhật", tải lại số còn phải trả, quay lại bước 2. Gửi lại cùng mã chống trùng (mất mạng, bấm hai lần) không tạo giao dịch thứ hai.
- **A7 – Dòng món thay đổi khi đang thanh toán** (BR-E05): có hủy, đổi, miễn tiền trên phiên sau khi lập hóa đơn mà hóa đơn chưa có giao dịch thành công: hệ thống tính lại số phải trả và báo thu ngân. Hóa đơn đã có giao dịch thành công thì chặn hủy/miễn tiền trừ khi quản ca duyệt và hoàn phần trả dư theo UC-E05 (xem mục 4, điểm 3).
- **A8 – Khách gọi thêm sau khi đã thanh toán** (kịch bản 25; BR-B01, BR-E15): phiên về Đang phục vụ; dòng mới thuộc một hóa đơn mới, hóa đơn đã thanh toán giữ nguyên. Lần thanh toán sau chỉ gồm các dòng mới.
- **A9 – Khách bỏ về không trả** (BR-E16): thu ngân báo quản ca, chuyển sang UC-F04 A3. Quản ca duyệt bằng PIN (UC-G04), ghi nhận sự cố, nhập lý do; phiên đóng với khoản **thất thu** bằng còn phải trả, ghi ở phiên; hóa đơn chưa trả xong chuyển sang Thất thu. Nhật ký ghi người thực hiện và người duyệt (BR-G04, BR-G05). Không có ghi nợ.
- **A10 – Khấu trừ cọc** (Mở rộng, chỉ đặc tả; BR-E10, BR-H11): tiền cọc của lượt đặt là một phương thức thanh toán trừ vào hóa đơn cuối của phiên, không giảm doanh thu tính thuế; cọc lớn hơn số phải trả thì hoàn phần chênh, quản ca duyệt.
- **A11 – Hóa đơn điện tử** (Mở rộng, chỉ đặc tả; BR-H08, BR-H09): khi P17 = Có, mỗi hóa đơn đã thanh toán gửi sang nhà cung cấp hóa đơn điện tử để lấy mã cơ quan thuế; gửi lỗi thì xếp hàng gửi lại và báo quản ca, không chặn thu tiền. Thông tin người mua chỉ nhập khi khách yêu cầu.
- **A12 – Hủy thao tác**: thu ngân đóng màn hình trước bước 6; không ghi giao dịch. Hóa đơn đang Mở hoặc Trả một phần giữ nguyên trạng thái để thanh toán sau.

#### Yêu cầu đặc biệt

- Quyền "Tách hóa đơn, thu tiền": thu ngân, quản ca; phục vụ chỉ thu hộ nếu được cấp (ma trận nhóm G, BR-G01). Khoản phục vụ thu hộ đưa vào biên bản bàn giao (BR-F05).
- Khóa lạc quan trên hóa đơn (cột phiên bản) và mã chống trùng trên giao dịch (BR-E12).
- Giao dịch chỉ lưu phương thức, số tiền, trạng thái, mã tham chiếu, thời điểm; không lưu số thẻ, số tài khoản của khách (BR-G08).
- Mỗi giao dịch gắn ca của người thu, để chốt ca thu ngân tính số thu theo từng phương thức (BR-F06).
- Thuế suất chốt theo thời điểm hóa đơn sang Đã thanh toán; hóa đơn trả đủ từ 00:00 ngày 01/01/2027 tính theo mức mới (BR-H02, kịch bản minh họa trong demo).
- Bia và đồ ăn ghi chung một hóa đơn (BR-H07).
- Hóa đơn đã thanh toán không sửa (BR-E15).

**Thuật ngữ chính:** Hóa đơn, Giao dịch thanh toán, Phương thức thanh toán, Còn phải trả, Tiền thối, Chờ xác nhận, Thất thu.

### UC-E03 Tách hóa đơn

| Mục | Nội dung |
| --- | --- |
| Tên | Tách hóa đơn (Split bill) |
| Tác nhân chính | Thu ngân (quản ca cùng quyền) |
| Mục đích | Chia nghĩa vụ thanh toán của phiên thành nhiều hóa đơn: theo món, chia đều, hoặc theo số tiền chỉ định |
| Tiền điều kiện | Phiên ở Chờ thanh toán; phần cần tách thuộc hóa đơn đang Mở chưa có giao dịch thành công hoặc đang chờ xác nhận |
| Hậu điều kiện (thành công) | Có n hóa đơn Mở; tổng số phải trả của các hóa đơn bằng số phải trả của phần đã tách (BR-E07) |
| Hậu điều kiện (thất bại) | Hóa đơn giữ nguyên như trước khi tách |

#### Luồng sự kiện chính (tách theo món – Nên có, ưu tiên 2)

1. Thu ngân chọn "Tách hóa đơn" → "Theo món" và nhập số hóa đơn muốn tách `n` (n ≥ 2).
2. Hệ thống hiện các dòng món có số lượng tính tiền > 0 chưa thuộc hóa đơn đã có giao dịch.
3. Thu ngân gán từng dòng (hoặc một phần số lượng của dòng; dòng két có trả lẻ theo chai giữ nguyên cả dòng vào một hóa đơn) vào từng hóa đơn.
4. Hệ thống kiểm tra mỗi đơn vị số lượng thuộc đúng một hóa đơn, mỗi hóa đơn sau tách có số phải trả > 0; phần chưa gán vào hóa đơn đầu tiên (BR-E07).
5. Hệ thống lập các **dòng hóa đơn**, tính số phải trả và thuế riêng cho từng hóa đơn theo dòng nó chứa (BR-H06). Mỗi hóa đơn thanh toán riêng theo UC-E02.

#### Luồng thay thế

- **A1 – Chia đều** (kịch bản 20): thu ngân nhập số người `n` (n ≥ 2). Mỗi hóa đơn = số phải trả / `n` làm tròn xuống đến 1.000đ, phần dư vào hóa đơn đầu (BR-E07). Thuế từng hóa đơn phân bổ theo tỷ lệ các nhóm thuế của phiên (BR-H06).
- **A2 – Theo số tiền chỉ định**: thu ngân nhập số tiền cho từng hóa đơn (hoặc nhập `n − 1` hóa đơn đầu, hóa đơn cuối nhận phần còn lại). Tổng khác số phải trả hoặc có hóa đơn ≤ 0 thì hệ thống báo lỗi. Thuế phân bổ như A1.
- **A3 – Hóa đơn đã có giao dịch thành công hoặc đang chờ xác nhận**: hệ thống không cho tách lại hóa đơn đó; chỉ hóa đơn đang Mở chưa có giao dịch (hoặc các dòng món mới chưa thuộc hóa đơn nào) mới tách được.
- **A4 – Gộp lại**: các hóa đơn tách đều còn Mở, chưa có giao dịch thành công hay chờ xác nhận thì thu ngân hủy tách, trở về một hóa đơn.

#### Yêu cầu đặc biệt

- Quyền "Tách hóa đơn, thu tiền": thu ngân, quản ca (ma trận nhóm G, BR-G01).
- Kiểu tách lưu ở hóa đơn (`Invoice.splitMode`: `NONE`, `BY_ITEM`, `EQUAL`, `BY_AMOUNT`).
- Tổng các hóa đơn luôn bằng số phải trả của phiên (BR-E07); kiểm thử tự động bắt buộc (NFR06).
- Mỗi hóa đơn tính thuế riêng theo dòng chứa (khi tách theo món) hoặc phân bổ theo tỷ lệ các nhóm thuế của phiên (khi chia đều / theo số tiền) (BR-H06).

**Thuật ngữ chính:** Tách hóa đơn, Dòng hóa đơn, Kiểu tách, Chia đều, Số tiền chỉ định.

### UC-E04 Áp dụng giảm giá

| Mục | Nội dung |
| --- | --- |
| Tên | Áp dụng giảm giá (Apply discount) |
| Tác nhân chính | Thu ngân (quản ca cùng quyền) |
| Tác nhân phụ | Quản ca (duyệt bằng PIN qua UC-G04 khi vượt P05) |
| Mục đích | Giảm tiền cho khách trên một hóa đơn, có lý do và đúng thẩm quyền |
| Tiền điều kiện | Hóa đơn đang Mở hoặc Trả một phần (BR-E08), không có giao dịch chuyển khoản đang chờ xác nhận |
| Hậu điều kiện (thành công) | Hóa đơn ghi số giảm, lý do, người duyệt (nếu có); số phải trả, còn phải trả và thuế tính lại; còn phải trả về 0 thì hóa đơn sang Đã thanh toán; nhật ký ghi thao tác |
| Hậu điều kiện (thất bại) | Hóa đơn không đổi |

#### Luồng sự kiện chính

1. Thu ngân chọn "Giảm giá" trên hóa đơn, nhập mức giảm (theo % hoặc số tiền) và lý do.
2. Hệ thống quy ra số tiền giảm và kiểm tra số tiền giảm > 0, số phải trả sau giảm không nhỏ hơn số đã thu (BR-E06, BR-E08). Hóa đơn Mở chưa thu đồng nào thì số đã thu bằng 0.
3. Hệ thống kiểm tra số giảm nằm trong P05 (≤ 5% tổng tiền hàng của hóa đơn **và** ≤ 50.000đ).
4. Trong P05: hệ thống ghi giảm giá vào hóa đơn với lý do (BR-E13), phân bổ số giảm vào từng dòng theo tỷ lệ thành tiền để tính thuế từng nhóm (BR-H05), tính lại số phải trả và còn phải trả (= số phải trả − đã thu).
5. Hệ thống ghi nhật ký "giảm giá" với số trước/sau và lý do (BR-G05). Use case kết thúc.

#### Luồng thay thế

- **A1 – Vượt P05** (bước 3): tại điểm mở rộng *giảm giá vượt P05*, quản ca duyệt bằng PIN (UC-G04) hoặc tự thao tác khi đang đăng nhập với vai trò quản ca. Duyệt thì tiếp bước 4, ghi người duyệt vào hóa đơn và nhật ký (BR-G04); từ chối thì quay lại bước 1.
- **A2 – Thiếu lý do** (bước 1): hệ thống không cho lưu.
- **A3 – Số giảm không hợp lệ** (bước 2): số tiền giảm ≤ 0, hoặc lớn hơn số phải trả trước giảm trừ số đã thu (giảm thêm sẽ phải hoàn tiền, UC-E05 thuộc tầng Mở rộng), thì hệ thống báo lỗi, quay lại bước 1.
- **A4 – Bỏ giảm giá**: thu ngân xóa giảm giá trên hóa đơn Mở hoặc Trả một phần; hệ thống tính lại số phải trả, còn phải trả và ghi nhật ký.
- **A5 – Hóa đơn đang có chuyển khoản chờ xác nhận**: hệ thống không cho giảm hay bỏ giảm giá, vì số tiền khách đang chuyển phải khớp số phải trả (BR-E11). Thu ngân xác nhận hoặc hủy giao dịch đó trước.
- **A6 – Giảm hết phần còn phải trả** (bước 4): số giảm bằng số phải trả trước giảm trừ số đã thu thì còn phải trả về 0. Áp dụng cho cả hóa đơn Trả một phần lẫn hóa đơn Mở chưa thu đồng nào (giảm 100%, số phải trả về 0đ). Hệ thống chuyển hóa đơn sang Đã thanh toán như khi nhận giao dịch thành công cuối (chốt thuế suất theo thời điểm này, BR-H02) và kiểm đóng phiên (BR-E14).

#### Yêu cầu đặc biệt

- Quyền: giảm trong P05 – thu ngân, quản ca; vượt P05 – quản ca duyệt (ma trận nhóm G). Kiểm PIN và quyền ở backend trong cùng yêu cầu (BR-G01).
- Giảm giá là giảm giá của quán, không phải khoản giảm thuế; thuế tính trên thành tiền sau giảm (BR-H03, BR-H05).
- Ngưỡng P05 luôn tính trên tổng tiền hàng của hóa đơn (chia đều / theo số tiền thì là số đã chốt cho hóa đơn), kể cả khi hóa đơn đã thu một phần.

**Thuật ngữ chính:** Giảm giá, Ngưỡng P05, Phê duyệt bằng PIN, Phân bổ giảm giá.

### UC-E05 Điều chỉnh, hoàn tiền sau thanh toán (Mở rộng, chỉ đặc tả)

| Mục | Nội dung |
| --- | --- |
| Tên | Điều chỉnh, hoàn tiền sau thanh toán (Adjust and refund) |
| Tác nhân chính | Thu ngân |
| Tác nhân phụ | Quản ca (duyệt bằng PIN, UC-G04) |
| Mục đích | Sửa sai sót trên hóa đơn đã thanh toán mà không sửa hóa đơn gốc |
| Tiền điều kiện | Hóa đơn ở Đã thanh toán (kể cả hóa đơn có giao dịch chuyển khoản còn phần dư Chờ hoàn, UC-E02 A1) |
| Hậu điều kiện (thành công) | Có chứng từ điều chỉnh liên kết hóa đơn gốc; khoản hoàn ghi nhận vào ca hiện tại; hóa đơn gốc sang Đã điều chỉnh |
| Hậu điều kiện (thất bại) | Hóa đơn gốc không đổi |

#### Luồng sự kiện chính

1. Thu ngân tìm hóa đơn đã thanh toán, chọn "Điều chỉnh", nhập dòng sai, số tiền điều chỉnh và lý do.
2. Hệ thống lập chứng từ điều chỉnh liên kết hóa đơn gốc; hóa đơn gốc giữ nguyên nội dung (BR-E15).
3. Tại điểm mở rộng *lập chứng từ điều chỉnh* (điều chỉnh, hoàn tiền), quản ca duyệt bằng PIN (UC-G04).
4. Có hoàn tiền thì hoàn qua phương thức gốc khi có thể (BR-E15); hệ thống ghi giao dịch hoàn vào ca hiện tại (BR-F09) và nhật ký với người thực hiện, người duyệt (BR-G04, BR-G05). Use case kết thúc.

#### Luồng thay thế

- **A1 – Quản ca tự duyệt hoàn tiền cho giao dịch mình thu** (kịch bản 26): hệ thống từ chối, cần quản ca khác (BR-G04).
- **A2 – Hóa đơn điện tử đã có mã**: không hủy; lập hóa đơn điều chỉnh hoặc thay thế liên kết hóa đơn gốc (BR-H10).
- **A3 – Hoàn phần chuyển khoản dư** (BR-E09): vào từ UC-E02 A1 khi hóa đơn đã ở Đã thanh toán và giao dịch có phần dư Chờ hoàn. Hóa đơn không sai nên không lập chứng từ điều chỉnh; quản ca duyệt (UC-G04), hệ thống ghi giao dịch hoàn đúng bằng phần dư qua phương thức gốc, liên kết giao dịch gốc, chuyển phần dư sang Đã hoàn. Quản ca không tự duyệt hoàn khoản do chính mình thu (BR-G04).

#### Yêu cầu đặc biệt

- Thuộc tầng Mở rộng (chỉ đặc tả trong báo cáo, không cài đặt trong phạm vi đồ án).
- Quyền "Điều chỉnh, hoàn tiền": quản ca duyệt bằng PIN (ma trận nhóm G); kiểm quyền ở backend (BR-G01).
- Hóa đơn gốc đã thanh toán không được sửa (BR-E15); quản ca không được tự duyệt hoàn tiền cho giao dịch do chính mình thu (BR-G04).

**Thuật ngữ chính:** Chứng từ điều chỉnh, Hoàn tiền, Hóa đơn gốc, Hóa đơn điện tử điều chỉnh/thay thế.

### UC-H01 Quản lý thuế suất theo nhóm món, xem doanh thu theo nhóm thuế

UC-G03 trên biểu đồ tổng thể là "Quản lý danh mục và tham số"; phần thuế suất (P13–P19) do TV4 làm ở đây. Gán món vào nhóm thuế và cờ "bia, rượu" nằm ở danh mục thực đơn (UC-G03, TV3; BR-H01).

| Mục | Nội dung |
| --- | --- |
| Tên | Quản lý thuế suất theo nhóm món, xem doanh thu theo nhóm thuế (Manage tax rates, tax revenue report) |
| Tác nhân chính | Quản ca (quản lý) |
| Mục đích | Khai báo thuế suất có thời hạn hiệu lực cho từng nhóm thuế, để hóa đơn tính đúng mức thuế tại thời điểm hóa đơn sang Đã thanh toán; xem doanh thu tách theo nhóm thuế để kế toán kê khai |
| Tiền điều kiện | Quản ca đã đăng nhập |
| Hậu điều kiện (thành công) | Thuế suất mới có hiệu lực từ ngày khai báo, mức bị thay (nếu có) kết thúc vào ngày trước ngày bắt đầu mới, mọi khoảng hiệu lực trước ngày đó giữ nguyên không áp ngược vào hóa đơn đã lập (BR-H13); nhật ký ghi trước/sau |
| Hậu điều kiện (thất bại) | Bảng thuế suất không đổi |

#### Luồng sự kiện chính (thêm thuế suất mới)

1. Quản ca mở "Thuế suất". Hệ thống hiện từng **nhóm thuế** với các **thuế suất**: mức, ngày bắt đầu, ngày kết thúc (nếu có), mức đang áp dụng hôm nay.
2. Quản ca chọn nhóm thuế, chọn "Thêm thuế suất", nhập mức (%), ngày bắt đầu hiệu lực, ngày kết thúc (tùy chọn) và lý do (ví dụ: "Đồ ăn, đồ uống không cồn: 10% từ 01/01/2027").
3. Hệ thống kiểm tra dữ liệu cơ bản: mức trong khoảng 0–100%; ngày bắt đầu từ ngày mai trở đi (thuế suất tính theo ngày, nên mức bắt đầu hôm nay sẽ áp ngược vào hóa đơn đã thanh toán trong ngày, BR-H13); ngày kết thúc (nếu có) không sớm hơn ngày bắt đầu.
4. Hệ thống lập **bảng hiệu lực dự kiến** của nhóm (chưa lưu):
    - Mức đang bao trùm ngày bắt đầu mới (bắt đầu trước ngày đó, chưa có ngày kết thúc hoặc kết thúc từ ngày đó trở đi) được đặt ngày kết thúc dự kiến = ngày bắt đầu mới - 1 ngày.
    - Nếu mức mới có ngày kết thúc mà mức bị thay vốn còn hiệu lực sau ngày đó, hệ thống thêm một mức nối tiếp cùng thuế suất cũ, từ ngày kết thúc mới + 1 ngày đến ngày kết thúc cũ (hoặc không có ngày kết thúc), để nhóm không bị hở thuế suất khi mức mới hết hạn.
    - Thêm mức mới vào bảng.
5. Hệ thống kiểm tra trên bảng dự kiến: không có hai mức của nhóm chồng khoảng hiệu lực; từ ngày bắt đầu của mức đầu tiên, mỗi ngày có đúng một mức (không hở); mọi khoảng trước ngày bắt đầu mới không đổi.
6. Hợp lệ thì hệ thống lưu trong **một giao dịch CSDL**: ngày kết thúc mới của mức bị thay, mức nối tiếp (nếu có) và mức mới. Lỗi ở bất kỳ phần nào thì không lưu gì.
7. Hệ thống ghi nhật ký "đổi tham số" (P13) với trước/sau của từng mức thay đổi và lý do (BR-G05, BR-H13). Use case kết thúc.

Ví dụ:

- Mức mới không có ngày kết thúc: Đồ ăn đang 8% từ 01/07/2025, không có ngày kết thúc; thêm 10% từ 01/01/2027 → mức 8% kết thúc 31/12/2026, lưu cùng lúc với mức 10%.
- Mức mới có ngày kết thúc: nhóm đang 10% từ 01/01/2027, không có ngày kết thúc; thêm 8% từ 01/02/2027 đến 30/06/2027 → 10% kết thúc 31/01/2027; 8% từ 01/02/2027 đến 30/06/2027; thêm mức 10% nối tiếp từ 01/07/2027, không có ngày kết thúc.

#### Luồng thay thế

- **A1 – Dữ liệu không hợp lệ** (bước 3 hoặc bước 5): hệ thống báo lỗi từng ô, không lưu gì, quay lại bước 2. Ví dụ: mức mới chồng lên một mức đã lên lịch trong tương lai → báo lỗi, hướng quản ca sửa mức đó theo A2.
- **A2 – Sửa thuế suất chưa có hiệu lực**: thuế suất có ngày bắt đầu sau hôm nay được sửa hoặc xóa (kiểm tra lại như bước 4–5). Thuế suất đã có hiệu lực thì không sửa trực tiếp; chỉ được kết thúc sớm gián tiếp khi thêm mức mới (bước 4), không đổi khoảng hiệu lực trước ngày bắt đầu mới (BR-H13).
- **A3 – Thêm nhóm thuế**: quản ca nhập tên nhóm và thuế suất đầu tiên; mỗi nhóm luôn có ít nhất một thuế suất.
- **A4 – Xem doanh thu theo nhóm thuế** (BR-H14):
  1. Quản ca chọn khoảng ngày (hoặc một ca).
  2. Hệ thống tổng hợp các hóa đơn Đã thanh toán có thời điểm sang Đã thanh toán trong khoảng đó, theo từng nhóm thuế và thuế suất: số lượng hóa đơn, thành tiền đã gồm thuế, giá chưa thuế, tiền thuế; dòng tổng cộng (phần thống kê hóa đơn điện tử đã gửi/chờ/lỗi chỉ áp dụng khi bật P17 ở tầng Mở rộng).
  3. Quản ca xem trên màn hình hoặc xuất file CSV cho kế toán.
- **A5 – Sửa P14–P19**: xem và sửa như UC-G03 (TV1); P15 chỉ có giá trị "khấu trừ" trong bản cài đặt (phương pháp tỷ lệ % / BR-H04 chỉ nêu ở phân tích, thiết kế); P18 (phụ thu) mặc định 0% (BR-H12).

#### Yêu cầu đặc biệt

- Chỉ quản ca/quản lý đổi P13–P19 (BR-H13, BR-G09); kiểm quyền ở backend (BR-G01).
- Không ghi cứng mức thuế trong mã; mọi mức lấy từ bảng thuế suất theo thời điểm (BR-H02).
- Dữ liệu mẫu: Đồ ăn, đồ uống không cồn 8% từ 01/07/2025 đến 31/12/2026, 10% từ 01/01/2027; Nước ngọt trên 5g đường/100ml 10%; Bia, rượu 10% (P13).

**Thuật ngữ chính:** Nhóm thuế, Thuế suất, Ngày hiệu lực, Doanh thu theo nhóm thuế.

---

## 2. Công thức tính tiền và thuế

Việc dùng chung của TV4. Đây là đặc tả cho hàm tính tiền ở module `payment`; mọi quy tắc ở đây phải có kiểm thử tự động (NFR06). Các ví dụ dưới dùng làm ca kiểm thử.

### 2.1 Thứ tự tính trên một hóa đơn

1. **Số lượng tính tiền và thành tiền dòng:**
   - Đơn vị thường (chai, lon, cốc, đĩa...): **Số lượng tính tiền** = `số đã phục vụ − số đã trả − số được miễn`, không âm (BR-E03). **Thành tiền dòng** = `số lượng tính tiền × đơn giá đã chốt lúc gọi` (BR-E03, BR-B02).
   - Đơn vị **két bán giá riêng** (có khai báo giá hoàn mỗi chai `refundPerBottle`, BR-E04): **Số lượng tính tiền** (tính theo két) = `số đã phục vụ − số được miễn`, không âm; `số chai đã trả` ≤ `số lượng tính tiền × số chai/két`; **Thành tiền dòng** = `số lượng tính tiền × đơn giá két − số chai đã trả × giá hoàn mỗi chai`, không âm (mục 2.2, V5).
2. **Phụ thu** (nếu `P18 > 0`; mặc định 0%): tính thành một dòng riêng có nhóm thuế (BR-H12).
3. **Tổng tiền hàng** = Σ thành tiền dòng (+ phụ thu nếu có).
4. **Giảm giá** của hóa đơn phân bổ vào từng dòng theo tỷ lệ thành tiền (BR-H05).
5. **Số phải trả** = `tổng tiền hàng − giảm giá − cọc khấu trừ`, không âm (BR-E06). Cọc thuộc tầng Mở rộng, bằng 0 trong bản cài đặt.
6. **Thuế từng nhóm** (khấu trừ, giá đã gồm thuế; BR-H03): gộp thành tiền sau giảm theo nhóm thuế, `tiền thuế = thành tiền × t / (1 + t)` làm tròn đến đồng; `giá chưa thuế = thành tiền − tiền thuế`. `t` lấy theo thời điểm hóa đơn sang Đã thanh toán (BR-H02).
7. **Còn phải trả** = `số phải trả − Σ phần phân bổ của các giao dịch thành công` (BR-E08). Phần dư của giao dịch không làm còn phải trả âm và không vào doanh thu tính thuế.

### 2.2 Ví dụ (dùng làm ca kiểm thử)

**V1 – Tách thuế khấu trừ** (ví dụ trong docs/02; thanh toán trước 01/01/2027): đồ ăn 600.000đ, bia 400.000đ.

| Nhóm | Thành tiền | Thuế | Giá chưa thuế |
| --- | --- | --- | --- |
| Đồ ăn 8% | 600.000 | 600.000 × 8/108 = 44.444 | 555.556 |
| Bia 10% | 400.000 | 400.000 × 10/110 = 36.364 | 363.636 |
| Khách trả | 1.000.000 | 80.808 | 919.192 |

**V2 – Cùng hóa đơn, thanh toán từ 01/01/2027** (BR-H02): đồ ăn 10% → thuế 54.545, giá chưa thuế 545.455; bia giữ nguyên. Khách vẫn trả 1.000.000đ.

**V3 – Giảm giá phân bổ** (BR-E13, BR-H05): hóa đơn V1, giảm 50.000đ (= 5% và = 50.000đ, nằm trong P05, thu ngân tự áp). Phân bổ: đồ ăn 30.000, bia 20.000. Đồ ăn 570.000 → thuế 42.222; bia 380.000 → thuế 34.545. Khách trả 950.000đ.

**V4 – Trả chai theo giá lẻ** (docs/01 mục 7): phục vụ 40 chai giá 15.000đ, khách trả 5 chai nguyên → 35 × 15.000 = 525.000đ.

**V5 – Két bán giá riêng** (BR-E04; số liệu giả định): két 20 chai giá 300.000đ, giá hoàn 14.000đ/chai. Phục vụ 2 két, trả 5 chai → 2 × 300.000 − 5 × 14.000 = 530.000đ (không trừ theo giá lẻ 15.000đ).

**V6 – Chia đều** (BR-E07): 1.000.000đ chia 3 → 333.333 làm tròn 333.000; dư 1.000 vào hóa đơn đầu: 334.000 + 333.000 + 333.000 = 1.000.000. Thuế hóa đơn đầu phân bổ theo tỷ lệ nhóm của phiên (60% đồ ăn, 40% bia): đồ ăn 200.400 → 14.844; bia 133.600 → 12.145 (BR-H06).

**V7 – Hỗn hợp** (BR-E09, BR-E11): hóa đơn 950.000đ.

| Bước | Giao dịch | Đã thu (chỉ tính Thành công) | Còn phải trả | Hóa đơn |
| --- | --- | --- | --- | --- |
| 1 | Tiền mặt 400.000, Thành công | 400.000 | 550.000 | Trả một phần |
| 2 | Chuyển khoản 550.000 (QR ghi sẵn 550.000), Chờ xác nhận | 400.000 | 550.000 | Trả một phần |
| 3 | Thu ngân thấy tiền về → Thành công | 950.000 | 0 | Đã thanh toán |

**V8 – Chuyển khoản dư** (BR-E09): hóa đơn 100.000đ, QR ghi 100.000đ, khách chuyển 120.000đ. Giao dịch Thành công: thực nhận 120.000, phân bổ 100.000, dư 20.000 Chờ hoàn. Hóa đơn Đã thanh toán; doanh thu tính thuế 100.000; chốt ca: chuyển khoản thực nhận 120.000, trong đó 20.000 chờ hoàn.

Nếu ở bước 1 khách đưa 1.000.000 tiền mặt cho cả hóa đơn: giao dịch ghi 950.000, tiền thối 50.000.

---

## 3. Vòng đời trạng thái (để vẽ statechart, việc 7)

| Đối tượng | Chuyển trạng thái | Sự kiện, điều kiện | Quy tắc |
| --- | --- | --- | --- |
| Phiên | Đang phục vụ → Chờ thanh toán | Yêu cầu thanh toán (UC-E01) | BR-E01 |
| Phiên | Chờ thanh toán → Đang phục vụ | Gọi thêm (UC-B01); tạm tính cũ hết hiệu lực | BR-B01, BR-E05 |
| Phiên | Chờ thanh toán → Đã thanh toán | Mọi hóa đơn của phiên Đã thanh toán | BR-E14 |
| Phiên | Chờ thanh toán → Đã đóng | Khách bỏ về không trả; quản ca ghi sự cố, đóng với thất thu (UC-F04 A3) | BR-E16 |
| Hóa đơn | Mở / Trả một phần → Thất thu | Phiên đóng với thất thu | BR-E16 |
| Hóa đơn | Mở → (xóa) | Phiên đóng khi không còn gì phải trả, hóa đơn chưa có giao dịch nào (UC-F04) | BR-E16 |
| Phiên | Đã thanh toán → Đang phục vụ | Gọi thêm khi khách chưa rời; dòng mới vào hóa đơn mới | BR-B01 |
| Hóa đơn | (tạo) → Mở | Thu ngân bắt đầu thanh toán hoặc tách hóa đơn | – |
| Hóa đơn | Mở → Trả một phần | Có giao dịch thành công, tổng < số phải trả | BR-E08, BR-E09 |
| Hóa đơn | Mở / Trả một phần → Đã thanh toán | Tổng phần phân bổ của giao dịch thành công = số phải trả; chốt thuế | BR-E09, BR-H02 |
| Hóa đơn | Đã thanh toán → Đã điều chỉnh | Chứng từ điều chỉnh được quản ca duyệt (Mở rộng) | BR-E15 |
| Giao dịch | Chờ xác nhận → Thành công | Thu ngân thấy tiền về | BR-E11 |
| Giao dịch | Chờ xác nhận → Thất bại | Khách không chuyển, đổi phương thức | BR-E11 |
| Phần dư của giao dịch | (tạo) → Chờ hoàn | Chuyển khoản thực nhận > còn phải trả | BR-E09 |
| Phần dư của giao dịch | Chờ hoàn → Đã hoàn | Hoàn theo UC-E05 A3 (Mở rộng) hoặc quản ca đánh dấu đã hoàn ngoài hệ thống | BR-E09, BR-E15 |
---

## 4. Điểm cần nhóm chốt

Quy tắc chưa nói rõ; ghi đề xuất ở đây, chưa tự đặt thành quy tắc (CLAUDE.md). Mục nào nhóm đồng ý thì đưa vào luồng ở trên và bỏ dấu "đề xuất".

Cập nhật 07/12: TV1 chốt điểm 1–3, 5–7, 9, 10 như ghi ở từng điểm; quy tắc liên quan đã sửa trong `docs/02` (BR-E07, BR-E08, BR-E16, BR-H02, BR-H05, BR-H06). Điểm 4 TV4, TV5 đã chốt ở #59.

1. **Phiếu tạm tính không thành lớp riêng** (mô hình miền không có). Đề xuất: tạm tính tính lại mỗi lần xem; phiếu in ghi thời điểm lập; "hết hiệu lực" (BR-E05) xác định bằng phiên bản dòng món: dùng `ServiceSession.lineVersion` (đã có, #56), tăng mỗi khi dòng món của phiên đổi; phiếu ghi `lineVersion` lúc lập, hóa đơn ghi `basedOnLineVersion` (bắt buộc, đã thêm ở #59) lúc tính số phải trả và được kiểm tra lại trước khi thu (chi tiết: `nhom-eh-phan-tich-thiet-ke.md`, mục 5.4). **Đã chốt:** đồng ý.
2. **Hóa đơn lập lúc nào.** Đề xuất: lập khi thu ngân bắt đầu thanh toán hoặc tách hóa đơn (UC-E02 bước 2, UC-E03), không lập lúc yêu cầu thanh toán. **Đã chốt:** đồng ý.
3. **Dòng món thay đổi khi hóa đơn đã Trả một phần** (ví dụ hủy món đã được quản ca duyệt sau khi khách trả một phần). Đề xuất: chặn hủy/miễn tiền trên dòng thuộc hóa đơn đã có giao dịch thành công, trừ khi quản ca duyệt; số phải trả tính lại, phần trả dư hoàn theo UC-E05. **Đã chốt khác đề xuất:** chặn hẳn hủy/miễn tiền trên dòng thuộc hóa đơn đã có giao dịch thành công; cần bớt cho khách thì dùng giảm giá (UC-E04, BR-E13). Lý do: hoàn tiền (UC-E05) thuộc tầng Mở rộng, không cài. Đã ghi vào BR-E08.
4. **Số đã trả của dòng "két"** (BR-E04): Đã chốt (#59): `OrderLine.qtyReturned` đếm theo đơn vị bán; số chai trả của dòng két ghi ở `OrderLine.bottlesReturned` (mặc định 0, không âm) và trừ theo giá hoàn mỗi chai. Ví dụ V5: phục vụ 2 két, trả 5 chai → `bottlesReturned` = 5, `qtyReturned` = 0.
5. **Làm tròn khi chia đều** (BR-E07): làm tròn xuống hay làm tròn gần nhất? Đề xuất làm tròn xuống đến 1.000đ để phần dư vào hóa đơn đầu luôn ≥ 0. **Đã chốt:** đồng ý, ghi vào BR-E07.
6. **Làm tròn khi phân bổ giảm giá và thuế** (BR-H05, BR-H06): phân bổ giảm giá và thuế ra từng dòng/hóa đơn có thể lệch 1đ so với tính trên cả phiên. Đề xuất: phần lệch dồn vào dòng (hoặc hóa đơn) có thành tiền lớn nhất. **Đã chốt:** đồng ý (bằng nhau thì dòng gọi trước), ghi vào BR-H05, BR-H06.
7. **Thuế suất khi hóa đơn trả một phần qua mốc 01/01/2027** (BR-H02): đề xuất chốt theo thời điểm hóa đơn sang Đã thanh toán. **Đã chốt:** đồng ý; BR-H02 sửa "thời điểm lập hóa đơn" thành "thời điểm hóa đơn sang Đã thanh toán". Số khách trả không đổi vì giá đã gồm thuế (BR-H03).
8. **Tiền thực nhận, phân bổ, tiền dư** (BR-E09): Đã cập nhật ở #56: `Payment` có `allocatedAmount` (phần trả hóa đơn), `excessAmount`, `excessStatus` (Chờ hoàn / Đã hoàn), `excessRefundRef`, `excessRefundReason` cho chuyển khoản dư, `tenderedAmount`, `changeAmount` cho tiền mặt; `Invoice` có `version` cho khóa lạc quan. `Payment.requestKey` – mã chống trùng yêu cầu ghi giao dịch (bắt buộc, unique, BR-E12), khác `reference` là mã tham chiếu giao dịch ngân hàng – đã thêm ở #59. Gửi lại cùng mã thì trả về giao dịch đã có, không tạo giao dịch thứ hai (như BR-B06).
9. **Phục vụ "thu hộ nếu được cấp"**: cấp quyền ở đâu (cờ trên tài khoản, UC-G02)? Chưa có trong ma trận; cần TV1 chốt. Đến lúc đó bản cài đặt chỉ cho thu ngân và quản ca thu tiền. **Đã chốt:** bản Bắt buộc không cài thu hộ, chỉ thu ngân và quản ca thu tiền. Khi làm thì cấp bằng cờ trên `Account` (UC-G02); `Handover.collectedOnBehalf` giữ, mặc định 0.
10. **Khách bỏ về** (BR-E16, A9 của UC-E02): ghi khoản thất thu ở phiên (lý do đóng phiên) hay ở hóa đơn? Cần TV2 (UC-F04) thống nhất. **Đã chốt:** ghi ở phiên, vì khách có thể bỏ về trước khi có hóa đơn (hóa đơn lập khi bắt đầu thanh toán, điểm 2). `closeReason` thành enum (đã gộp, thất thu), thêm số tiền thất thu trên phiên; hóa đơn chưa trả xong chuyển trạng thái Thất thu. Luồng duy nhất là UC-F04 A3; A9 chuyển sang đó. TV5 cập nhật mô hình miền và schema.
11. **Đánh dấu "Đã hoàn ngoài hệ thống"** cho phần chuyển khoản dư khi UC-E05 chưa cài (UC-E02 A1.3): đã chốt (TV1 đồng ý ở review #53, BR-E09 đã cập nhật). Quản ca có thao tác này; đưa phần dư Chờ hoàn vào biên bản bàn giao (BR-F05), báo cáo chốt ca (BR-F08).
12. **Giảm giá hóa đơn Trả một phần** (BR-E08 và UC-E04 mâu thuẫn, TV1 nêu ở review #141): BR-E08 cho bớt tiền hóa đơn đã thu bằng giảm giá, nhưng tiền điều kiện UC-E04 chỉ nhận hóa đơn Mở chưa có giao dịch, nên khách đã trả một phần không có cách nào được bớt. **Đã chốt (TV4, 17/12):** mở rộng UC-E04 cho hóa đơn Trả một phần, giữ BR-E08. Số giảm không vượt phần còn phải trả (không phát sinh hoàn tiền); còn chuyển khoản chờ xác nhận thì chưa giảm được (A5); giảm hết phần còn lại thì hóa đơn sang Đã thanh toán (A6).
