/*
  Warnings:

  - You are about to drop the `LevelReward` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `UserLevel` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the column `levelUpMoneyReward` on the `GuildConfig` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "UserLevel_xp_idx";

-- AlterTable
ALTER TABLE "ShopItem" ADD COLUMN "targetRealmId" INTEGER;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "LevelReward";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "UserLevel";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Cultivator" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "cultivationXp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 0,
    "breakthroughPity" REAL NOT NULL DEFAULT 0,
    "injuredUntil" DATETIME,
    "secludedUntil" DATETIME,
    "seclusionStartedAt" DATETIME,
    "seclusionHours" INTEGER,
    "lastMessageXpAt" DATETIME,
    "lastProtectAt" DATETIME,
    "totalMessages" INTEGER NOT NULL DEFAULT 0,
    "voiceMinutes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Realm" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "roleId" TEXT,
    "subStageCount" INTEGER NOT NULL DEFAULT 4,
    "subStageNames" TEXT,
    "xpMultiplier" REAL NOT NULL DEFAULT 1.0,
    "baseBreakthroughRate" REAL NOT NULL DEFAULT 0.6,
    "breakthroughCost" INTEGER NOT NULL DEFAULT 0,
    "tribulationRequired" BOOLEAN NOT NULL DEFAULT false,
    "tribulationBolts" INTEGER NOT NULL DEFAULT 3,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RealmStageRole" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "realmId" INTEGER NOT NULL,
    "stageIndex" INTEGER NOT NULL,
    "roleId" TEXT NOT NULL,
    CONSTRAINT "RealmStageRole_realmId_fkey" FOREIGN KEY ("realmId") REFERENCES "Realm" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_GuildConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "prefix" TEXT NOT NULL DEFAULT '!',
    "logChannelId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "currencyName" TEXT NOT NULL DEFAULT 'Linh thạch',
    "currencyEmoji" TEXT NOT NULL DEFAULT '💎',
    "xpEnabled" BOOLEAN NOT NULL DEFAULT true,
    "messageXpMin" INTEGER NOT NULL DEFAULT 15,
    "messageXpMax" INTEGER NOT NULL DEFAULT 25,
    "messageXpCooldown" INTEGER NOT NULL DEFAULT 60,
    "voiceXpEnabled" BOOLEAN NOT NULL DEFAULT true,
    "voiceXpPerMinute" INTEGER NOT NULL DEFAULT 10,
    "voiceCountMuted" BOOLEAN NOT NULL DEFAULT false,
    "xpMultiplierMode" TEXT NOT NULL DEFAULT 'highest',
    "levelUpChannelId" TEXT,
    "stageUpMoneyReward" INTEGER NOT NULL DEFAULT 50,
    "breakthroughMoneyReward" INTEGER NOT NULL DEFAULT 1000,
    "breakthroughFailXpLossMin" REAL NOT NULL DEFAULT 0.1,
    "breakthroughFailXpLossMax" REAL NOT NULL DEFAULT 0.3,
    "injuryCooldownSec" INTEGER NOT NULL DEFAULT 3600,
    "pityStep" REAL NOT NULL DEFAULT 0.05,
    "pityMax" REAL NOT NULL DEFAULT 0.25,
    "severeFailChance" REAL NOT NULL DEFAULT 0.1,
    "randomEventChance" REAL NOT NULL DEFAULT 0.15,
    "randomTribulationChance" REAL NOT NULL DEFAULT 0.1,
    "tribulationBoltBaseRate" REAL NOT NULL DEFAULT 0.85,
    "tribulationRewardMultiplier" REAL NOT NULL DEFAULT 2.0,
    "protectorWindowSec" INTEGER NOT NULL DEFAULT 60,
    "protectorMaxCount" INTEGER NOT NULL DEFAULT 3,
    "protectorBonusMin" REAL NOT NULL DEFAULT 0.02,
    "protectorBonusMax" REAL NOT NULL DEFAULT 0.05,
    "protectorHigherRealmFactor" REAL NOT NULL DEFAULT 1.5,
    "protectorXpReward" INTEGER NOT NULL DEFAULT 50,
    "protectorCooldownSec" INTEGER NOT NULL DEFAULT 1800,
    "seclusionXpPerHour" INTEGER NOT NULL DEFAULT 300,
    "seclusionMinHours" INTEGER NOT NULL DEFAULT 1,
    "seclusionMaxHours" INTEGER NOT NULL DEFAULT 12,
    "seclusionEarlyExitRatio" REAL NOT NULL DEFAULT 0.0,
    "dailyBaseAmount" INTEGER NOT NULL DEFAULT 100,
    "dailyStreakBonus" INTEGER NOT NULL DEFAULT 20,
    "dailyStreakMax" INTEGER NOT NULL DEFAULT 10,
    "weeklyBaseAmount" INTEGER NOT NULL DEFAULT 500,
    "weeklyStreakBonus" INTEGER NOT NULL DEFAULT 100,
    "weeklyStreakMax" INTEGER NOT NULL DEFAULT 8,
    "workMinAmount" INTEGER NOT NULL DEFAULT 50,
    "workMaxAmount" INTEGER NOT NULL DEFAULT 150,
    "workCooldownSec" INTEGER NOT NULL DEFAULT 1800,
    "robSuccessRate" REAL NOT NULL DEFAULT 0.4,
    "robStealMinPct" REAL NOT NULL DEFAULT 0.1,
    "robStealMaxPct" REAL NOT NULL DEFAULT 0.3,
    "robFailPenaltyMinPct" REAL NOT NULL DEFAULT 0.1,
    "robFailPenaltyMaxPct" REAL NOT NULL DEFAULT 0.2,
    "robCooldownSec" INTEGER NOT NULL DEFAULT 3600,
    "robMinTargetWallet" INTEGER NOT NULL DEFAULT 100,
    "robRealmStep" REAL NOT NULL DEFAULT 0.05,
    "robSecludedMultiplier" REAL NOT NULL DEFAULT 0.3,
    "betMin" INTEGER NOT NULL DEFAULT 10,
    "betMax" INTEGER NOT NULL DEFAULT 50000,
    "triviaReward" INTEGER NOT NULL DEFAULT 100,
    "guessNumberReward" INTEGER NOT NULL DEFAULT 150,
    "backupRetention" INTEGER NOT NULL DEFAULT 7,
    "lastBackupAt" DATETIME,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_GuildConfig" ("backupRetention", "betMax", "betMin", "currencyEmoji", "currencyName", "dailyBaseAmount", "dailyStreakBonus", "dailyStreakMax", "guessNumberReward", "id", "lastBackupAt", "levelUpChannelId", "logChannelId", "messageXpCooldown", "messageXpMax", "messageXpMin", "prefix", "robCooldownSec", "robFailPenaltyMaxPct", "robFailPenaltyMinPct", "robMinTargetWallet", "robStealMaxPct", "robStealMinPct", "robSuccessRate", "timezone", "triviaReward", "updatedAt", "voiceCountMuted", "voiceXpEnabled", "voiceXpPerMinute", "weeklyBaseAmount", "weeklyStreakBonus", "weeklyStreakMax", "workCooldownSec", "workMaxAmount", "workMinAmount", "xpEnabled", "xpMultiplierMode") SELECT "backupRetention", "betMax", "betMin", "currencyEmoji", "currencyName", "dailyBaseAmount", "dailyStreakBonus", "dailyStreakMax", "guessNumberReward", "id", "lastBackupAt", "levelUpChannelId", "logChannelId", "messageXpCooldown", "messageXpMax", "messageXpMin", "prefix", "robCooldownSec", "robFailPenaltyMaxPct", "robFailPenaltyMinPct", "robMinTargetWallet", "robStealMaxPct", "robStealMinPct", "robSuccessRate", "timezone", "triviaReward", "updatedAt", "voiceCountMuted", "voiceXpEnabled", "voiceXpPerMinute", "weeklyBaseAmount", "weeklyStreakBonus", "weeklyStreakMax", "workCooldownSec", "workMaxAmount", "workMinAmount", "xpEnabled", "xpMultiplierMode" FROM "GuildConfig";
DROP TABLE "GuildConfig";
ALTER TABLE "new_GuildConfig" RENAME TO "GuildConfig";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Cultivator_level_cultivationXp_idx" ON "Cultivator"("level" DESC, "cultivationXp" DESC);

-- CreateIndex
CREATE INDEX "Cultivator_cultivationXp_idx" ON "Cultivator"("cultivationXp" DESC);

-- CreateIndex
CREATE INDEX "Cultivator_secludedUntil_idx" ON "Cultivator"("secludedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "Realm_name_key" ON "Realm"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Realm_order_key" ON "Realm"("order");

-- CreateIndex
CREATE UNIQUE INDEX "RealmStageRole_realmId_stageIndex_key" ON "RealmStageRole"("realmId", "stageIndex");
