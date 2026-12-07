CREATE TABLE "Bill" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "billingMonth" TEXT NOT NULL,
    "unitsKwh" REAL NOT NULL,
    "amountInr" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bill_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Bill_userId_billingMonth_key" ON "Bill"("userId", "billingMonth");
CREATE INDEX "Bill_userId_billingMonth_idx" ON "Bill"("userId", "billingMonth");
