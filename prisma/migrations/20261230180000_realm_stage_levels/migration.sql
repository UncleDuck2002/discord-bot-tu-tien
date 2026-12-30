-- Realm sub-stages anchored to explicit global start levels.
-- Preserves existing realm data and auto-converts legacy subStageCount/subStageNames.

PRAGMA foreign_keys = OFF;

-- 1. Create the new RealmStage table.
CREATE TABLE "RealmStage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "realmId" INTEGER NOT NULL,
    "stageIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "startLevel" INTEGER NOT NULL,
    "roleId" TEXT,
    CONSTRAINT "RealmStage_realmId_fkey" FOREIGN KEY ("realmId") REFERENCES "Realm" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 2. Backfill sub-stages from the legacy columns.
--    Legacy realms were laid out contiguously in `order` sequence, so the start
--    level of stage N equals (sum of subStageCounts of all earlier realms) + N + 1.
--    Names keep custom JSON values when valid; otherwise default Vietnamese names.
INSERT INTO "RealmStage" ("realmId", "stageIndex", "name", "startLevel", "roleId")
WITH RECURSIVE
"realmSeq" AS (
    SELECT
        r."id" AS "realmId",
        r."order" AS "realmOrder",
        r."subStageCount" AS "count",
        r."subStageNames" AS "namesJson",
        (
            SELECT COALESCE(SUM(p."subStageCount"), 0)
            FROM "Realm" p
            WHERE p."order" < r."order"
        ) AS "levelBase"
    FROM "Realm" r
),
"stageSeq"("realmId", "realmOrder", "count", "namesJson", "levelBase", "idx") AS (
    SELECT "realmId", "realmOrder", "count", "namesJson", "levelBase", 0 FROM "realmSeq"
    UNION ALL
    SELECT "realmId", "realmOrder", "count", "namesJson", "levelBase", "idx" + 1
    FROM "stageSeq"
    WHERE "idx" + 1 < "count"
)
SELECT
    st."realmId",
    st."idx" AS "stageIndex",
    CASE
        -- Prefer custom names when the stored JSON is a valid string array.
        WHEN st."namesJson" IS NOT NULL
             AND json_valid(st."namesJson")
             AND json_array_length(st."namesJson") >= st."count"
        THEN json_extract(st."namesJson", '$[' || st."idx" || ']')
        WHEN st."count" = 4 AND st."idx" = 0 THEN 'Sơ Kỳ'
        WHEN st."count" = 4 AND st."idx" = 1 THEN 'Trung Kỳ'
        WHEN st."count" = 4 AND st."idx" = 2 THEN 'Hậu Kỳ'
        WHEN st."count" = 4 AND st."idx" = 3 THEN 'Đại Viên Mãn'
        ELSE 'Tầng ' || (st."idx" + 1)
    END AS "name",
    st."levelBase" + st."idx" + 1 AS "startLevel",
    (
        SELECT sr."roleId"
        FROM "RealmStageRole" sr
        WHERE sr."realmId" = st."realmId" AND sr."stageIndex" = st."idx"
    ) AS "roleId"
FROM "stageSeq" st;

-- 3. Drop the legacy stage-role table (roles migrated into RealmStage above).
DROP TABLE "RealmStageRole";

-- 4. Rebuild Realm without the legacy sub-stage columns.
CREATE TABLE "new_Realm" (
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
INSERT INTO "new_Realm" ("id", "name", "order", "roleId", "xpMultiplier", "baseBreakthroughRate", "breakthroughCost", "tribulationRequired", "tribulationBolts", "createdAt", "updatedAt")
SELECT "id", "name", "order", "roleId", "xpMultiplier", "baseBreakthroughRate", "breakthroughCost", "tribulationRequired", "tribulationBolts", "createdAt", "updatedAt" FROM "Realm";
DROP TABLE "Realm";
ALTER TABLE "new_Realm" RENAME TO "Realm";
CREATE UNIQUE INDEX "Realm_name_key" ON "Realm"("name");
CREATE UNIQUE INDEX "Realm_order_key" ON "Realm"("order");

-- 5. Indexes for RealmStage.
CREATE UNIQUE INDEX "RealmStage_realmId_stageIndex_key" ON "RealmStage"("realmId", "stageIndex");
CREATE UNIQUE INDEX "RealmStage_startLevel_key" ON "RealmStage"("startLevel");
CREATE INDEX "RealmStage_startLevel_idx" ON "RealmStage"("startLevel");

PRAGMA foreign_keys = ON;

-- 6. New GuildConfig columns: bottleneck slowdown and severe-fail level loss range.
--    Default XP curve switches to MEE6 so per-level cost always increases.
ALTER TABLE "GuildConfig" ADD COLUMN "bottleneckXpRate" REAL NOT NULL DEFAULT 0.3;
ALTER TABLE "GuildConfig" ADD COLUMN "severeFailLevelLossMin" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "GuildConfig" ADD COLUMN "severeFailLevelLossMax" INTEGER NOT NULL DEFAULT 3;
UPDATE "GuildConfig" SET "xpCurvePreset" = 'mee6' WHERE "xpCurvePreset" = 'lurkr';
