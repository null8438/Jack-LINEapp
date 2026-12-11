-- 2人（ペア）ごとのデータ。data は AppData の JSON、version は保存のたびに +1
CREATE TABLE pairs (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
