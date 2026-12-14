# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Nhân viên một quán bia hơi, mỗi người một vai, dùng chung một ứng dụng web trên thiết bị của quán:
- **Phục vụ** (điện thoại, một tay, đi lại liên tục): đón khách mở phiên trên sơ đồ bàn, gọi món, mang món sẵn sàng ra bàn, chuyển bàn, đóng phiên, dọn bàn.
- **Bếp, quầy bia** (tablet đặt trên kệ, nhìn từ xa, tay ướt hoặc đeo găng): nhận phiếu, bắt đầu/xong món, báo hết món, trả lời yêu cầu hủy, xác nhận đồ trả.
- **Thu ngân** (máy tính hoặc tablet ở quầy): kiểm đồ, tạm tính, lập/tách hóa đơn, thu tiền mặt/chuyển khoản, chốt ca.
- **Quản ca** (mọi thiết bị): làm được việc của mọi vai, duyệt hủy món bằng PIN, duyệt kết thúc ca, quản lý thực đơn, tài khoản, tham số, xem nhật ký.

## Product Purpose
Hệ thống quản lý phục vụ bàn tại một nhà hàng bia hơi (bài tập lớn OOAD). Thay giấy ghi order và la hét giữa bàn, bếp, quầy: order tới bếp/quầy ngay qua WebSocket, mọi người thấy trạng thái bàn và món, thu tiền đúng và có nhật ký. Thành công = luồng đón khách → gọi món → bếp/quầy → phục vụ → thanh toán → dọn bàn chạy trơn tru lúc quán đông.

## Operating Context
- Ba bối cảnh đều có thật: vỉa hè ngoài trời (nắng ban ngày, đèn đường buổi tối), trong nhà buổi tối (đèn vàng, ồn, thao tác vội một tay), bếp nóng (tay ướt, nhìn từ xa).
- Máy chủ đặt tại quán, các máy vào qua Wi-Fi nội bộ; có thể mất kết nối thoáng qua.
- Khách quét QR xem món của bàn mình (trang chỉ đọc, điện thoại khách).

## Capabilities and Constraints
- React (Vite) + NestJS + PostgreSQL; frontend hiện là CSS thuần (`frontend/src/index.css`), không thư viện UI.
- UI tiếng Việt; thuật ngữ thống nhất theo `docs/01-tong-quan-nghiep-vu.md` (Bàn, Phiên, Order, Phiếu bếp/quầy, Hóa đơn…).
- Trạng thái bàn: Trống, Có khách, Chờ dọn, Ngừng sử dụng. Trạng thái món: Chưa gửi, Đã gửi, Đang làm, Sẵn sàng, Đã phục vụ, Đã hủy.
- Thiết kế mới phải áp được vào code hiện có trước 13/12/2026 để demo, không đổi luồng nghiệp vụ hay API.
- Responsive: điện thoại, tablet, máy tính.

## Brand Commitments
Tên quán "Bia hơi Tự Lo" là cố định. Chưa có logo.
Giao diện theo chuẩn phần mềm bán hàng F&B quen thuộc (chọn ngày 12/12/2026 khi duyệt 3 mẫu): ngang tầm KiotViet F&B, Sapo FnB / iPOS, Square / Toast. Quen thuộc là chủ đích, không thêm nét lạ.

## Evidence on Hand
Dữ liệu mẫu trong `backend/prisma/seed.ts` (khu vực Tầng 1, Sân vườn, Tầng 2; bàn A01–A06, S01–S04, B01–B04; thực đơn bia hơi cốc/ca, đồ nhắm). Không có ảnh món, ảnh quán hay lời khách thật; không bịa thêm.

## Product Principles
1. Nhìn một lần là biết: trạng thái bàn và món phải đọc được từ xa, dưới nắng và dưới đèn vàng.
2. Thao tác nhanh, một tay, ít bước; vùng bấm lớn (≥ 44px, NFR09), chữ ≥ 16px.
3. Không mất dữ liệu, không thu sai tiền: thao tác quan trọng rõ ràng, lỗi nói bằng tiếng Việt dễ hiểu.
4. Mỗi vai thấy đúng việc của mình, không hơn.

## Accessibility & Inclusion
NFR09: nút và ô nhập ≥ 44px, chữ ≥ 16px. Không dùng màu làm tín hiệu duy nhất cho trạng thái (luôn kèm chữ). Độ tương phản đủ cho ngoài trời.
