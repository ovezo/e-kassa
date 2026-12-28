-- AlterTable
ALTER TABLE "Order" ADD COLUMN "closedByUserId" TEXT;
ALTER TABLE "Order" ADD COLUMN "closedByName" TEXT;
ALTER TABLE "Order" ADD COLUMN "cancelledByUserId" TEXT;

-- Who closed or cancelled the existing orders is only in the log.
UPDATE "Order" SET "closedByUserId" = l."userId", "closedByName" = l."name"
FROM (
  SELECT json_extract(a."payload", '$.orderId') AS "orderId", a."userId", u."displayName" AS "name"
  FROM "AuditLog" a JOIN "User" u ON u."id" = a."userId"
  WHERE a."action" = 'orders.close'
) l
WHERE l."orderId" = "Order"."id" AND "Order"."status" = 'CLOSED';

UPDATE "Order" SET "cancelledByUserId" = l."userId"
FROM (
  SELECT json_extract("payload", '$.orderId') AS "orderId", "userId"
  FROM "AuditLog"
  WHERE "action" = 'orders.cancel'
) l
WHERE l."orderId" = "Order"."id" AND "Order"."status" = 'CANCELLED';
