-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN "packageCount" INTEGER;
ALTER TABLE "StockMovement" ADD COLUMN "sizePerUnit" REAL;

-- Backfill existing purchase movements
UPDATE "StockMovement"
SET "packageCount" = 1, "sizePerUnit" = "delta"
WHERE "reason" = 'PURCHASE' AND "packageCount" IS NULL;
