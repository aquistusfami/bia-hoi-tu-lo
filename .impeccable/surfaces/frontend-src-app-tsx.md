---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src/index.css"]
---

# Ứng dụng nhân viên (mọi vai)

Mode: operate. Một ứng dụng web cho phục vụ (điện thoại), bếp/quầy bia (tablet), thu ngân (máy tính/tablet), quản ca. Việc chính: sơ đồ bàn, gọi món, phiếu bếp/quầy, mang món, thanh toán, ca.

## Direction contract
THESIS: Chuẩn POS F&B quen thuộc, làm gọn và rõ ngang KiotViet F&B, Sapo FnB/iPOS, Square/Toast; người dùng mới cầm máy là biết bấm đâu. Từ chối giao diện form xếp chồng không điều hướng hiện tại.
OWN-WORLD: nền xám rất nhạt #F5F6F8, mặt trắng, chữ #111827, nút chính xanh #2563EB, trạng thái: Trống trắng viền xám chữ xanh lá, Có khách nền xanh nhạt, Chờ dọn vàng nhạt, Ngừng nét đứt; Be Vietnam Pro; bo góc 10px; đường kẻ 1px #E2E5EA.
STORY: Mỗi vai thấy đúng việc của mình trong thanh điều hướng; nhìn sơ đồ biết bàn nào trống, món nào sẵn sàng, bàn nào chờ thu tiền; bấm một lần để làm.
FIRST VIEWPORT: Thanh trên (tên quán, tên nhân viên, trạng thái kết nối); điện thoại: thanh tab đáy; tablet trở lên: cột điều hướng trái 88px; vùng làm việc bên phải; phục vụ mở vào sơ đồ bàn dạng lưới ô bàn, thanh "Mở phiên" nổi ở đáy khi chọn bàn.
FORM: canon (category standard, chosen by user over the roll); seed:1c004bd0f5ef5cc0
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
