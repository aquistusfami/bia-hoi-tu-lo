-- Cột phiên bản phía thanh toán và mã chống trùng giao dịch (chốt với TV4, docs/05 mục 6 điểm 4),
-- số chai trả của dòng két (PR #53 mục 4 điểm 4).
-- invoice.based_on_line_version, payment.request_key bắt buộc, không có mặc định: bảng phải chưa có dữ liệu (seed không tạo hóa đơn, giao dịch).

-- AlterTable
ALTER TABLE "order_line" ADD COLUMN     "bottles_returned" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "invoice" ADD COLUMN     "based_on_line_version" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "payment" ADD COLUMN     "request_key" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "payment_request_key_key" ON "payment"("request_key");

-- ===== Viết tay: Prisma không sinh CHECK =====
-- Số chai trả không âm. Giới hạn trên (số lượng tính tiền × bottles_per_unit) và chỉ dòng két mới có chai trả
-- phụ thuộc sale_unit nên kiểm tra trong code (UC-E01 A3).
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_bottles_returned_check" CHECK ("bottles_returned" >= 0);
-- Phiên bản không âm như service_session.line_version.
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_based_on_line_version_check" CHECK ("based_on_line_version" >= 0);
