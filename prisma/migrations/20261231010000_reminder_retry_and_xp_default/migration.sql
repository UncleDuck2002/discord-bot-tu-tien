BEGIN IMMEDIATE;

-- Keep the original reminder schedule independent of failed sends.
ALTER TABLE "Reminder" ADD COLUMN "retryAt" DATETIME;

-- Keep explicit choices, including Lurkr. Only new configurations default to MEE6.
ALTER TABLE "GuildConfig" RENAME COLUMN "xpCurvePreset" TO "previousXpCurvePreset";
ALTER TABLE "GuildConfig" ADD COLUMN "xpCurvePreset" TEXT NOT NULL DEFAULT 'mee6';
UPDATE "GuildConfig" SET "xpCurvePreset" = "previousXpCurvePreset";
ALTER TABLE "GuildConfig" DROP COLUMN "previousXpCurvePreset";

COMMIT;
