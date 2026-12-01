# Phân công công việc

5 thành viên, quy trình RUP rút gọn lặp theo tuần. **Hoàn thành toàn bộ trước 13/12/2026**, hạn nộp 18/12/2026; 14–17/12 chỉ dành để rà soát, sửa lỗi và tập demo. Tên TV1–TV5 là tạm thời, nhóm thay bằng tên thật.

## Nguyên tắc chia việc

- **Chia theo lát cắt dọc:** mỗi người nhận một nhóm nghiệp vụ và làm trọn từ đặc tả use case → phân tích → thiết kế → code → kiểm thử cho phần đó, giống mẫu use case Đăng nhập. Ai cũng có phần vẽ UML, thiết kế và code, không ai chỉ viết báo cáo.
- **Mỗi người thêm một việc dùng chung** (kiến trúc, CSDL, thời gian thực, giao diện, kiểm thử) để các phần ghép lại không vênh.
- **Phần dùng chung làm trước, cả nhóm cùng chốt:** danh sách use case, biểu đồ use case, mô hình miền, kiến trúc, tech stack. Chưa chốt thì chưa tách việc.
- **Cân khối lượng:** nhóm nào nhiều nghiệp vụ phức tạp thì ít việc dùng chung hơn.

## Vai trò và phần phụ trách

| Thành viên | Nhóm nghiệp vụ (làm trọn phân tích → code) | Việc dùng chung | Giao diện phụ trách |
| --- | --- | --- | --- |
| **TV1 – Trưởng nhóm, kiến trúc** | F + G: ca, bàn giao, chốt ca thu ngân, phân quyền, đăng nhập (đã có mẫu) – NV01, NV17, NV30 | Chủ trì biểu đồ use case tổng thể và kiến trúc gói/tầng; dựng khung dự án, repo, Docker; ghép báo cáo cuối | Đăng nhập, giao/nhận ca, quản trị tài khoản |
| **TV2 – Đặt bàn và bàn** | A + D: đặt bàn, đón khách, mở phiên, chuyển/ghép/tách bàn, dọn bàn – NV02, NV15, NV16, NV18–NV20, NV23–NV25 | Biểu đồ trạng thái Bàn, Đặt bàn, Phiên; danh mục khu vực và bàn | Sơ đồ bàn, lịch đặt bàn |
| **TV3 – Gọi món và bếp/quầy** | B: tư vấn, gọi món, gọi thêm, gửi bếp/quầy, chế biến, báo hết món – NV03–NV05, NV09, NV12, NV21, NV22, NV31 | Cơ chế thời gian thực (WebSocket), chống order trùng; danh mục thực đơn và đơn vị bán | Màn hình gọi món, màn hình bếp và quầy bia |
| **TV4 – Thanh toán** | E + H: kiểm đồ, tạm tính, tách bill, thanh toán một phần/hỗn hợp, giảm giá, hoàn tiền, thuế – NV13, NV14, NV26–NV29 | Biểu đồ trạng thái Hóa đơn; công thức tính tiền và thuế | Màn hình thu ngân, phiếu tạm tính, hóa đơn |
| **TV5 – Phục vụ, CSDL, kiểm thử** | C: phục vụ món, chăm sóc bàn, đổi/hủy/trả món, xử lý sự cố – NV06–NV08, NV10, NV11 | Giữ mô hình miền và CSDL chung (ERD, lược đồ, migration, dữ liệu mẫu); biểu đồ trạng thái Dòng món; điều phối kiểm thử 31 kịch bản | Thao tác phục vụ, đổi/hủy món trên màn hình bàn |

**Gợi ý xếp người:** TV1 cho người nắm tổng thể và code chắc nhất; TV3 cho người quen frontend và xử lý bất đồng bộ; TV4 cho người cẩn thận với số liệu; TV5 cho người vững CSDL. Nếu nhóm lệch, TV2 và TV5 có thể đổi nhóm nghiệp vụ cho nhau.

## Kế hoạch theo tuần

| Giai đoạn | Pha RUP | Mục tiêu |
| --- | --- | --- |
| 30/11–02/12 | Elaboration (dùng chung) | Chốt use case, mô hình miền, kiến trúc, tech stack; khung dự án và đăng nhập chạy được |
| 03/12–06/12 | Elaboration (từng người) | Đặc tả, phân tích, thiết kế use case chính; CSDL chạy được; bắt đầu code luồng chính song song từ 04/12 |
| 07/12–10/12 | Construction vòng 1 | Đủ tầng "Bắt buộc"; 10/12 demo nội bộ luồng đón khách → thanh toán |
| 11/12–13/12 | Construction vòng 2 + Transition | Một số mục "Nên có" ưu tiên, kiểm thử, ghép báo cáo, kịch bản demo |
| 14/12–17/12 | Dự phòng | Rà soát báo cáo, sửa lỗi, tập demo; nộp 18/12 |

**Rút phạm vi để kịp 13/12:**

- Cài đặt: đủ tầng "Bắt buộc". Tầng "Nên có" chỉ làm theo thứ tự ưu tiên: đặt bàn cơ bản → tách hóa đơn theo món → thanh toán hỗn hợp → ghép bàn → theo dõi order tại bàn qua QR; hết giờ thì dừng. Bỏ toàn bộ tầng "Mở rộng" (chỉ nêu trong báo cáo).
- Phân tích thiết kế: vẽ đủ biểu đồ cho 1–2 use case chính mỗi người; các use case còn lại chỉ cần đặc tả ngắn.
- Viết báo cáo dần theo từng bước, không dồn về cuối.

### Bảng theo dõi

Tiến độ thật cập nhật trên doc / GitHub Projects; bảng dưới là bản chụp lúc xuất.

| # | Việc | Người | Sản phẩm | Hạn | Tiến độ |
| --- | --- | --- | --- | --- | --- |
| 1 | Chốt tech stack; danh sách tác nhân và use case | Cả nhóm (TV1 chủ trì) | Danh sách use case theo nhóm A–H, ghi vào doc | 01/12/2026 | Chưa làm |
| 2 | Biểu đồ use case tổng thể; kiến trúc gói/tầng | TV1 | 2 biểu đồ PlantUML | 02/12/2026 | Chưa làm |
| 3 | Mô hình miền (lớp nghiệp vụ chính) | TV5 + TV1 | Biểu đồ lớp miền | 02/12/2026 | Chưa làm |
| 4 | Khung dự án: repo, Docker, đăng nhập chạy được | TV1 | Repo GitHub, chạy được bằng một lệnh | 02/12/2026 | Chưa làm |
| 5 | Đặc tả use case nhóm mình (theo mẫu Đăng nhập) | Mỗi người | Đặc tả luồng chính, luồng thay thế | 03/12/2026 | Chưa làm |
| 6 | Phân tích 1–2 use case chính: lớp biên/điều khiển/thực thể, tuần tự, VOPC | Mỗi người | Biểu đồ phân tích | 05/12/2026 | Chưa làm |
| 7 | Thiết kế use case và lớp; biểu đồ trạng thái phụ trách | Mỗi người | Tuần tự thiết kế, lớp thiết kế, statechart | 06/12/2026 | Chưa làm |
| 8 | ERD, lược đồ quan hệ, migration, dữ liệu mẫu | TV5 | Script tạo CSDL chạy được | 05/12/2026 | Chưa làm |
| 9 | Cơ chế WebSocket dùng chung | TV3 | Module thời gian thực các phần khác gọi được | 05/12/2026 | Chưa làm |
| 10 | Code tầng "Bắt buộc" phần mình | Mỗi người | Chức năng chạy được, đã merge | 10/12/2026 | Chưa làm |
| 11 | Demo nội bộ luồng đón khách → thanh toán | Cả nhóm | Danh sách lỗi cần sửa | 10/12/2026 | Chưa làm |
| 12 | Mục "Nên có" theo thứ tự ưu tiên | Người phụ trách mục đó | Chức năng chạy được, đã merge | 12/12/2026 | Chưa làm |
| 13 | Kiểm thử theo 31 kịch bản nghiệm thu | TV5 điều phối, mỗi người chạy kịch bản nhóm mình | Bảng kết quả kiểm thử | 12/12/2026 | Chưa làm |
| 14 | Hoàn thiện phần báo cáo nhóm nghiệp vụ của mình | Mỗi người | Mục báo cáo kèm biểu đồ | 12/12/2026 | Chưa làm |
| 15 | Ghép báo cáo, thống nhất thuật ngữ và mã NV | TV1 | Báo cáo hoàn chỉnh | 13/12/2026 | Chưa làm |
| 16 | Kịch bản demo và slide (đoàn khách đặt bàn → thanh toán) | Cả nhóm | Kịch bản demo, slide | 13/12/2026 | Chưa làm |

## Cách phối hợp

- **Họp ngắn 15 phút** vào thứ Hai, thứ Tư và thứ Sáu: mỗi người nói đã làm gì, sắp làm gì, đang vướng gì. Cuối tuần (Chủ nhật) demo nội bộ phần đã xong.
- **GitHub:** mỗi việc là một issue trên GitHub Projects; mỗi chức năng một nhánh `feature/<tên>`; merge vào `main` qua pull request, ít nhất một người khác review.
- **Review chéo theo cặp** vì phần việc phụ thuộc nhau: TV2 ↔ TV3 (phiên và order), TV4 ↔ TV5 (dòng món và tính tiền), TV1 review các thay đổi chạm kiến trúc hoặc CSDL chung.
- **Đổi mô hình chung** (lớp miền, bảng CSDL, giao diện module) phải báo cả nhóm và để TV5 hoặc TV1 cập nhật, không ai tự sửa một mình.
- **Biểu đồ:** vẽ bằng PlantUML, file `.puml` lưu trong thư mục `docs/uml/` của repo; cùng quy ước đặt tên và màu swimlane như mẫu NV05.
- **Báo cáo:** mỗi người viết phần nhóm nghiệp vụ của mình theo mẫu tài liệu Đăng nhập (đặc tả → phân tích → thiết kế → mã → kiểm thử); TV1 ghép và thống nhất.
- **Trễ việc:** đổi trạng thái sang "Trễ" và báo ngay trong nhóm, không để tới buổi họp; hai mốc kiểm tra quan trọng nhất là 06/12 (thiết kế xong) và 10/12 (demo nội bộ chạy được); trễ mốc nào thì cắt bớt mục "Nên có" ngay, không lấn vào thời gian dự phòng.

---
_Xuất từ Claude Doc: https://claude.ai/artifact/VugDxhqJsZEFfoRrGc3zCf (tab Phân công) — doc là bản gốc; sửa ở doc rồi xuất lại._
