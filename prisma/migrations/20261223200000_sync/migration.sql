-- CreateTable
CREATE TABLE "SyncState" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applying" BOOLEAN NOT NULL DEFAULT false,
    "deviceId" TEXT NOT NULL,
    "linkId" TEXT,
    "lastSyncedAt" DATETIME
);

-- CreateTable
CREATE TABLE "SyncChange" (
    "seq" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tableName" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "changedAt" BIGINT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "SyncChange_tableName_rowKey_key" ON "SyncChange"("tableName", "rowKey");

