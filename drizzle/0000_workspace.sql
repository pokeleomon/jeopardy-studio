CREATE TABLE IF NOT EXISTS studio_workspace (
  owner_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  content TEXT NOT NULL
);
