-- The score right after each ball, so any single ball can be shown without a recount.
ALTER TABLE balls
  ADD COLUMN runs_after    int NOT NULL,
  ADD COLUMN wickets_after int NOT NULL,
  ADD COLUMN legal_after   int NOT NULL;
