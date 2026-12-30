CREATE TABLE "BotRevision" (
  id INTEGER PRIMARY KEY CHECK(id=1),
  version INTEGER NOT NULL CHECK(version>=0),
  lastWrite TEXT
);
INSERT INTO "BotRevision" (id, version) VALUES (1, 0);
