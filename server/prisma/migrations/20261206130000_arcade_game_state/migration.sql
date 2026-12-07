-- CreateTable
CREATE TABLE "ArcadeGameState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "stateJson" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ArcadeGameState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ArcadeGameState_userId_date_idx" ON "ArcadeGameState"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ArcadeGameState_userId_game_date_key" ON "ArcadeGameState"("userId", "game", "date");
