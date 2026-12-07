-- One row each time the hourly cron runs (PLAT-114): proof that a deploy
-- carried the schedule and that the Worker can write to its own D1.
CREATE TABLE heartbeat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  count INTEGER NOT NULL
);
