-- BR-E02: ai kiểm đồ xong, lúc nào, để thu ngân ở quầy lập tạm tính. Có thêm món thì về null, phải kiểm lại.
-- AlterTable
ALTER TABLE "service_session" ADD COLUMN     "items_checked_at" TIMESTAMPTZ,
ADD COLUMN     "items_checked_by_id" INTEGER;

-- AddForeignKey
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_items_checked_by_id_fkey" FOREIGN KEY ("items_checked_by_id") REFERENCES "account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
