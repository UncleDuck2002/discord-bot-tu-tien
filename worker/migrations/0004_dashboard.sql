CREATE TABLE DashboardAudit (
 id TEXT PRIMARY KEY NOT NULL, actor TEXT NOT NULL, source TEXT NOT NULL,
 changes TEXT NOT NULL, stamp BIGINT NOT NULL
);
CREATE INDEX DashboardAudit_stamp_idx ON DashboardAudit(stamp);
CREATE TABLE DashboardStatus (
 id INTEGER PRIMARY KEY NOT NULL, stamp BIGINT NOT NULL, applied TEXT NOT NULL, commands TEXT NOT NULL, channels TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE DashboardSession (
 id TEXT PRIMARY KEY NOT NULL, token TEXT NOT NULL, expires BIGINT NOT NULL
);
