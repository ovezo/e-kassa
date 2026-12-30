-- CreateTable
CREATE TABLE "Waiter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- AlterTable
-- Plain ADD COLUMNs instead of Prisma's table rebuild, which would drop the sync triggers on "Order".
ALTER TABLE "Order" ADD COLUMN "waiterId" TEXT REFERENCES "Waiter" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Order" ADD COLUMN "bonusPercent" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "bonusTmt" REAL NOT NULL DEFAULT 0;
