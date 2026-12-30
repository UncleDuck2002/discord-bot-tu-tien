CREATE TABLE "GameStake" (
  "userId" TEXT NOT NULL PRIMARY KEY,
  "sessionId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL
);
CREATE INDEX "GameStake_sessionId_idx" ON "GameStake"("sessionId");
