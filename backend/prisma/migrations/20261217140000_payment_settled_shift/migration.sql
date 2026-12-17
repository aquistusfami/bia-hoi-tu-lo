-- BR-F09: chuyển khoản xác nhận sau khi ca tạo giao dịch đã chốt thì tính vào ca của người xác nhận như một điều chỉnh,
-- bản chốt ca cũ không đổi (#123). Giao dịch cũ để null: coi như tính ở ca tạo, rời Chờ xác nhận trước khi chốt ca.
-- AlterTable
ALTER TABLE "payment" ADD COLUMN     "resolved_at" TIMESTAMPTZ,
ADD COLUMN     "settled_shift_id" INTEGER;

-- CreateIndex
CREATE INDEX "payment_settled_shift_id_idx" ON "payment"("settled_shift_id");

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_settled_shift_id_fkey" FOREIGN KEY ("settled_shift_id") REFERENCES "shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;
