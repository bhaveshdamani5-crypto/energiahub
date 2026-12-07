CREATE TABLE "Installation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" REAL NOT NULL,
    "lng" REAL NOT NULL,
    "capacityKw" REAL NOT NULL,
    "efficiency" REAL NOT NULL DEFAULT 0.75,
    "street" TEXT,
    "ward" TEXT,
    "city" TEXT NOT NULL DEFAULT 'Bengaluru',
    "installedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Installation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Installation_ward_idx" ON "Installation"("ward");
CREATE INDEX "Installation_lat_lng_idx" ON "Installation"("lat", "lng");
