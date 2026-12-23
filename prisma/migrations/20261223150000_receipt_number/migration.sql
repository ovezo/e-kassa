-- CreateTable
CREATE TABLE "Receipt" (
    "no" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "orderId" TEXT NOT NULL,
    "orderType" TEXT NOT NULL,
    "tableLabel" TEXT,
    "totalTmt" REAL NOT NULL DEFAULT 0,
    "printCount" INTEGER NOT NULL DEFAULT 0,
    "lastPrintedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_orderId_key" ON "Receipt"("orderId");

-- Number receipts that were printed before numbering existed, oldest first.
-- (With a single MAX(), SQLite takes the bare columns from the latest print's row.)
INSERT INTO "Receipt" ("orderId", "orderType", "tableLabel", "totalTmt", "printCount", "lastPrintedAt")
SELECT
    json_extract("payload", '$.orderId'),
    json_extract("payload", '$.orderType'),
    json_extract("payload", '$.tableLabel'),
    json_extract("payload", '$.totalTmt'),
    COUNT(*),
    MAX("createdAt")
FROM "AuditLog"
WHERE "action" IN ('orders.receipt_print', 'orders.receipt_reprint')
GROUP BY json_extract("payload", '$.orderId')
ORDER BY MIN("rowid");
