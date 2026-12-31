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
CREATE UNIQUE INDEX OneActiveMemberJob ON MemberJob(target) WHERE status IN ('pending','roles');
CREATE TABLE MemberDirectory (
 id TEXT PRIMARY KEY NOT NULL, profile TEXT NOT NULL, search TEXT NOT NULL
);
CREATE TABLE DirectoryRoles (id INTEGER PRIMARY KEY CHECK(id=1), catalog TEXT NOT NULL);
CREATE TABLE PurchasedRole (id TEXT PRIMARY KEY NOT NULL, userId TEXT NOT NULL, roleId TEXT NOT NULL);
CREATE INDEX PurchasedRole_userId_idx ON PurchasedRole(userId);
