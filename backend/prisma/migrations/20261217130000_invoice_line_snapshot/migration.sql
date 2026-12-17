-- BR-E15, BR-G09: chốt thành tiền, nhóm thuế, tên dòng khi hóa đơn sang Đã thanh toán, để sửa danh mục sau đó
-- (giá hoàn vỏ, nhóm thuế, tên đơn vị bán) không đổi hóa đơn đã thu và báo cáo thuế (#120).
-- Hóa đơn đã thanh toán trước migration để null: vẫn tính lại từ danh mục như cũ.
-- AlterTable
ALTER TABLE "invoice_line" ADD COLUMN     "amount" INTEGER,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "tax_group_id" INTEGER;
