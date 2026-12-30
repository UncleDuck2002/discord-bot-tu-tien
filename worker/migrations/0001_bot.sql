-- CreateTable
CREATE TABLE "GuildConfig" (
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
    "xpCurvePreset" TEXT NOT NULL DEFAULT 'mee6',
    "bottleneckXpRate" REAL NOT NULL DEFAULT 0.3,
    "levelUpChannelId" TEXT,
    "notifyStageUp" BOOLEAN NOT NULL DEFAULT true,
    "notifyStageUpMinLevel" INTEGER NOT NULL DEFAULT 0,
    "notifyBottleneck" BOOLEAN NOT NULL DEFAULT true,
    "notifyBreakthroughSuccess" BOOLEAN NOT NULL DEFAULT true,
    "notifyBreakthroughFail" BOOLEAN NOT NULL DEFAULT true,
    "notifyTribulation" BOOLEAN NOT NULL DEFAULT true,
    "notifySeclusionDm" BOOLEAN NOT NULL DEFAULT true,
    "notifyMentionUser" BOOLEAN NOT NULL DEFAULT true,
    "breakthroughChannelId" TEXT,
    "stageUpMoneyReward" INTEGER NOT NULL DEFAULT 50,
    "breakthroughMoneyReward" INTEGER NOT NULL DEFAULT 1000,
    "breakthroughFailXpLossMin" REAL NOT NULL DEFAULT 0.1,
    "breakthroughFailXpLossMax" REAL NOT NULL DEFAULT 0.3,
    "injuryCooldownSec" INTEGER NOT NULL DEFAULT 3600,
    "pityStep" REAL NOT NULL DEFAULT 0.05,
    "pityMax" REAL NOT NULL DEFAULT 0.25,
    "severeFailChance" REAL NOT NULL DEFAULT 0.1,
    "severeFailLevelLossMin" INTEGER NOT NULL DEFAULT 1,
    "severeFailLevelLossMax" INTEGER NOT NULL DEFAULT 3,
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

-- CreateTable
CREATE TABLE "AdminRole" (
    "roleId" TEXT NOT NULL PRIMARY KEY,
    "addedBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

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
    "xpMultiplier" REAL NOT NULL DEFAULT 1.0,
    "baseBreakthroughRate" REAL NOT NULL DEFAULT 0.6,
    "breakthroughCost" INTEGER NOT NULL DEFAULT 0,
    "tribulationRequired" BOOLEAN NOT NULL DEFAULT false,
    "tribulationBolts" INTEGER NOT NULL DEFAULT 3,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RealmStage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "realmId" INTEGER NOT NULL,
    "stageIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "startLevel" INTEGER NOT NULL,
    "roleId" TEXT,
    CONSTRAINT "RealmStage_realmId_fkey" FOREIGN KEY ("realmId") REFERENCES "Realm" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "XpExclusion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "targetId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "XpMultiplier" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "targetId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "multiplier" REAL NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Wallet" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "wallet" INTEGER NOT NULL DEFAULT 0,
    "bank" INTEGER NOT NULL DEFAULT 0,
    "dailyStreak" INTEGER NOT NULL DEFAULT 0,
    "lastDailyAt" DATETIME,
    "weeklyStreak" INTEGER NOT NULL DEFAULT 0,
    "lastWeeklyAt" DATETIME,
    "lastWorkAt" DATETIME,
    "lastRobAt" DATETIME,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ShopItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "roleId" TEXT,
    "durationMinutes" INTEGER,
    "effectType" TEXT,
    "effectValue" REAL,
    "targetRealmId" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "InventoryItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ActiveEffect" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "effectType" TEXT NOT NULL,
    "value" REAL NOT NULL DEFAULT 1,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PendingRolePurchase" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TimedRole" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "GameStake" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "TriviaQuestion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "question" TEXT NOT NULL,
    "optionA" TEXT NOT NULL,
    "optionB" TEXT NOT NULL,
    "optionC" TEXT NOT NULL,
    "optionD" TEXT NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Chung',
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "RolePanel" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#5865F2',
    "componentType" TEXT NOT NULL DEFAULT 'BUTTON',
    "mode" TEXT NOT NULL DEFAULT 'MULTI',
    "requiredRoleId" TEXT,
    "requiredLevel" INTEGER,
    "channelId" TEXT,
    "messageId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "RolePanelOption" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "panelId" INTEGER NOT NULL,
    "roleId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "emoji" TEXT,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RolePanelOption_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "RolePanel" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Poll" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "question" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "creatorId" TEXT NOT NULL,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "endsAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PollOption" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pollId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "PollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PollVote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pollId" INTEGER NOT NULL,
    "optionId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "PollOption" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Reminder" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" TEXT NOT NULL,
    "channelId" TEXT,
    "content" TEXT NOT NULL,
    "remindAt" DATETIME NOT NULL,
    "retryAt" DATETIME,
    "intervalSeconds" INTEGER,
    "delivered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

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
CREATE INDEX "RealmStage_startLevel_idx" ON "RealmStage"("startLevel");

-- CreateIndex
CREATE UNIQUE INDEX "RealmStage_realmId_stageIndex_key" ON "RealmStage"("realmId", "stageIndex");

-- CreateIndex
CREATE UNIQUE INDEX "RealmStage_startLevel_key" ON "RealmStage"("startLevel");

-- CreateIndex
CREATE UNIQUE INDEX "XpExclusion_targetId_type_key" ON "XpExclusion"("targetId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "XpMultiplier_targetId_type_key" ON "XpMultiplier"("targetId", "type");

-- CreateIndex
CREATE INDEX "Transaction_userId_createdAt_idx" ON "Transaction"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ShopItem_name_key" ON "ShopItem"("name");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_userId_itemId_key" ON "InventoryItem"("userId", "itemId");

-- CreateIndex
CREATE INDEX "ActiveEffect_userId_effectType_idx" ON "ActiveEffect"("userId", "effectType");

-- CreateIndex
CREATE INDEX "ActiveEffect_expiresAt_idx" ON "ActiveEffect"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PendingRolePurchase_userId_roleId_key" ON "PendingRolePurchase"("userId", "roleId");

-- CreateIndex
CREATE INDEX "TimedRole_expiresAt_idx" ON "TimedRole"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TimedRole_userId_roleId_key" ON "TimedRole"("userId", "roleId");

-- CreateIndex
CREATE INDEX "GameStake_sessionId_idx" ON "GameStake"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "RolePanelOption_panelId_roleId_key" ON "RolePanelOption"("panelId", "roleId");

-- CreateIndex
CREATE INDEX "Poll_closed_endsAt_idx" ON "Poll"("closed", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "PollVote_pollId_userId_key" ON "PollVote"("pollId", "userId");

-- CreateIndex
CREATE INDEX "Reminder_delivered_remindAt_idx" ON "Reminder"("delivered", "remindAt");

-- CreateIndex
CREATE INDEX "Reminder_userId_delivered_idx" ON "Reminder"("userId", "delivered");
