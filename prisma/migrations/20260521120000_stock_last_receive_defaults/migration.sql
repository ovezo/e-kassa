-- AlterTable
ALTER TABLE "StockItem" ADD COLUMN "lastSizePerUnit" REAL;
ALTER TABLE "StockItem" ADD COLUMN "lastPackageCount" INTEGER;
ALTER TABLE "StockItem" ADD COLUMN "lastReceiveNote" TEXT;
