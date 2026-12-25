-- P07, BR-C08: đơn vị bán tự khai báo có được trả hay không, thay cho danh sách tên chai/lon trong mã.
ALTER TABLE "sale_unit" ADD COLUMN "returnable" BOOLEAN NOT NULL DEFAULT false;
UPDATE "sale_unit" SET "returnable" = true
WHERE lower(trim("name")) IN ('chai', 'lon') OR "bottles_per_unit" IS NOT NULL;

-- BR-E05: số lần in tạm tính của phiên.
ALTER TABLE "service_session" ADD COLUMN "prebill_print_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_prebill_print_count_check" CHECK ("prebill_print_count" >= 0);

-- Phần dưới chỉ sửa CSDL đã có dữ liệu mẫu; CSDL mới lấy từ prisma/seed.ts. Giá trị quản ca đã sửa thì giữ nguyên.
-- P02: khách bia hơi thường ngồi khoảng 3,5 đến 4 tiếng.
UPDATE "param" SET "value" = '{"minutes": 240}', "updated_at" = now() WHERE "code" = 'P02' AND "value" = '{"minutes": 150}';
UPDATE "param" SET "name" = 'Chính sách trả đồ', "updated_at" = now(),
  "value" = '{"text": "Chai/lon còn nguyên nắp và hàng đóng gói chưa bóc (lạc gói, khăn lạnh); bia hơi đã rót và món đã chế biến không trả"}'
WHERE "code" = 'P07' AND "value" = '{"text": "Chỉ chai/lon còn nguyên nắp; bia hơi đã rót không trả"}';
UPDATE "sale_unit" u SET "returnable" = true FROM "menu_item" m
WHERE m."id" = u."menu_item_id" AND (m."name", u."name") IN (('Khăn lạnh', 'cái'), ('Rượu nếp cái hoa vàng', 'chai 500ml'));

-- P13, BR-H01: nước ngọt trên 5g đường/100ml không được giảm thuế, tách khỏi nhóm đồ uống không cồn.
INSERT INTO "tax_group" ("name", "for_alcohol")
SELECT 'Nước ngọt trên 5g đường/100ml', false WHERE EXISTS (SELECT 1 FROM "menu_item" WHERE "name" = 'Coca-Cola')
ON CONFLICT ("name") DO NOTHING;
INSERT INTO "tax_rate" ("tax_group_id", "rate", "valid_from")
SELECT g."id", 10, '2026-01-01' FROM "tax_group" g
WHERE g."name" = 'Nước ngọt trên 5g đường/100ml' AND NOT EXISTS (SELECT 1 FROM "tax_rate" r WHERE r."tax_group_id" = g."id");
UPDATE "menu_item" SET "tax_group_id" = (SELECT "id" FROM "tax_group" WHERE "name" = 'Nước ngọt trên 5g đường/100ml')
WHERE "name" = 'Coca-Cola' AND "tax_group_id" = (SELECT "id" FROM "tax_group" WHERE "name" = 'Đồ ăn, đồ uống không cồn');
