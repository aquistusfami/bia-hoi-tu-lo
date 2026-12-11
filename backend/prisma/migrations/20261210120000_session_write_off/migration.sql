-- Thất thu khi khách bỏ về (BR-E16, chốt ở #63; docs/dac-ta/nhom-eh.md mục 4 điểm 10, nhom-adf.md điểm 8):
-- khoản thất thu ghi ở phiên (close_reason = WRITTEN_OFF, written_off_amount), hóa đơn chưa trả xong sang WRITTEN_OFF.
-- Viết tay theo đúng câu lệnh Prisma sinh, riêng đổi kiểu close_reason dùng USING để giữ dữ liệu
-- (Prisma sinh DROP + ADD COLUMN làm mất giá trị cũ).

-- AlterEnum
-- Giá trị mới chưa được dùng trong migration này nên ADD VALUE chạy được trong giao dịch.
ALTER TYPE "InvoiceStatus" ADD VALUE 'WRITTEN_OFF';

-- CreateEnum
CREATE TYPE "SessionCloseReason" AS ENUM ('MERGED', 'WRITTEN_OFF');

-- AlterTable
-- close_reason trước là TEXT tự do ("đã gộp", "thất thu"); main chưa có code ghi cột này, seed cũng không.
-- Chỉ giữ "đã gộp" của phiên đã đóng. "thất thu" cũ không có số tiền nên không thỏa ràng buộc bên dưới, đưa về NULL.
ALTER TABLE "service_session"
  ALTER COLUMN "close_reason" TYPE "SessionCloseReason" USING (
    CASE
      WHEN "status" = 'CLOSED' AND lower(trim("close_reason")) IN ('đã gộp', 'merged') THEN 'MERGED'
      ELSE NULL
    END
  )::"SessionCloseReason",
  ADD COLUMN "written_off_amount" INTEGER;

-- ===== Viết tay: Prisma không sinh CHECK =====
-- Lý do đóng chỉ có ở phiên đã đóng. Thất thu phải kèm số tiền > 0, vì phiên có số phải trả = 0 đóng bình thường
-- không cần duyệt (BR-E16); lý do khác thì không có số tiền thất thu.
-- Dùng CASE: với close_reason NULL, phép so sánh thường cho ra NULL và CHECK sẽ cho qua.
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_close_reason_check" CHECK (
  ("close_reason" IS NULL OR "status" = 'CLOSED')
  AND CASE
    WHEN "close_reason" = 'WRITTEN_OFF' THEN COALESCE("written_off_amount", 0) > 0
    ELSE "written_off_amount" IS NULL
  END
);
