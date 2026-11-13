CREATE TABLE "SolarAssessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "label" TEXT,
    "lat" REAL NOT NULL,
    "lng" REAL NOT NULL,
    "address" TEXT,
    "roofAreaM2" REAL NOT NULL,
    "polygon" TEXT,
    "peakSunHours" REAL NOT NULL,
    "sunHoursSource" TEXT NOT NULL,
    "usableAreaM2" REAL NOT NULL,
    "maxCapacityKw" REAL NOT NULL,
    "recommendedCapacityKw" REAL NOT NULL,
    "grossCostInr" REAL NOT NULL,
    "subsidyInr" REAL NOT NULL,
    "netCostInr" REAL NOT NULL,
    "dailyGenerationKwh" REAL NOT NULL,
    "monthlyGenerationKwh" REAL NOT NULL,
    "monthlySavingsInr" REAL NOT NULL,
    "annualSavingsInr" REAL NOT NULL,
    "paybackYears" REAL,
    "co2AvoidedKgPerYear" REAL NOT NULL,
    "inputs" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SolarAssessment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "SolarAssessment_userId_createdAt_idx" ON "SolarAssessment"("userId", "createdAt");
