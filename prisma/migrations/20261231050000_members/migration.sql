CREATE TABLE MemberJob (
 id TEXT PRIMARY KEY NOT NULL,
 actor TEXT NOT NULL,
 target TEXT NOT NULL,
 payload TEXT NOT NULL,
 stamp REAL NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 result TEXT NOT NULL DEFAULT ''
);
CREATE INDEX MemberJob_status_stamp_idx ON MemberJob(status, stamp);
CREATE TABLE PurchasedRole (id TEXT PRIMARY KEY NOT NULL, userId TEXT NOT NULL, roleId TEXT NOT NULL);
CREATE INDEX PurchasedRole_userId_idx ON PurchasedRole(userId);
