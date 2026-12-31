CREATE TABLE LevelImport (
 id TEXT NOT NULL PRIMARY KEY,
 actor TEXT NOT NULL,
 stamp INTEGER NOT NULL,
 options TEXT NOT NULL,
 phase TEXT NOT NULL CHECK(phase IN ('apply','done','undo','undone')),
 cursor INTEGER NOT NULL DEFAULT 0 CHECK(cursor>=0),
 total INTEGER NOT NULL,
 undoStamp INTEGER
);
CREATE INDEX LevelImport_stamp ON LevelImport(stamp);
CREATE UNIQUE INDEX OneRunningImport ON LevelImport((1)) WHERE phase IN ('apply','undo');
CREATE TABLE LevelImportRow (
 run TEXT NOT NULL REFERENCES LevelImport(id),
 n INTEGER NOT NULL,
 userId TEXT NOT NULL,
 snapshot TEXT NOT NULL,
 state TEXT NOT NULL,
 written INTEGER,
 PRIMARY KEY(run,n)
);
