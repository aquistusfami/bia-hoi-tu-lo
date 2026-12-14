-- BR-H01: đánh dấu nhóm thuế của món bia, rượu, để danh mục chặn món bia rượu gắn vào nhóm được giảm thuế (#121).
-- AlterTable
ALTER TABLE "tax_group" ADD COLUMN "for_alcohol" BOOLEAN NOT NULL DEFAULT false;

-- Viết tay: CSDL đã có dữ liệu mẫu thì đánh dấu nhóm "Bia, rượu" (prisma/seed.ts).
UPDATE "tax_group" SET "for_alcohol" = true WHERE "name" = 'Bia, rượu';
