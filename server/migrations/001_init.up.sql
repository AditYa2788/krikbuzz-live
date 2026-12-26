CREATE TYPE user_role AS ENUM ('fan', 'admin');

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          user_role NOT NULL DEFAULT 'fan',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE matches (
  id         text PRIMARY KEY,
  title      text NOT NULL,
  team_a     text NOT NULL,
  team_b     text NOT NULL,
  status     text NOT NULL DEFAULT 'live',
  cycle      int  NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE balls (
  match_id     text   NOT NULL REFERENCES matches(id),
  seq          bigint NOT NULL,
  cycle        int    NOT NULL,
  innings      int    NOT NULL,
  over         int    NOT NULL,
  ball_in_over int    NOT NULL,
  legal        boolean NOT NULL,
  batter       text   NOT NULL,
  non_striker  text   NOT NULL,
  bowler       text   NOT NULL,
  runs_bat     int    NOT NULL DEFAULT 0,
  extras       int    NOT NULL DEFAULT 0,
  extra_type   text,
  wicket       boolean NOT NULL DEFAULT false,
  wicket_kind  text,
  dismissed    text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
-- The scoreboard, over scoring and Ask all read one innings (or one over) at a time.
CREATE INDEX balls_innings_idx ON balls (match_id, cycle, innings, over);

CREATE TABLE commentary (
  match_id text   NOT NULL,
  seq      bigint NOT NULL,
  text     text   NOT NULL,
  source   text   NOT NULL CHECK (source IN ('llm', 'template')),
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (match_id, seq) REFERENCES balls (match_id, seq)
);

CREATE TABLE predictions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   text NOT NULL REFERENCES matches(id),
  cycle      int  NOT NULL,
  innings    int  NOT NULL,
  over       int  NOT NULL,
  user_id    uuid NOT NULL REFERENCES users(id),
  bucket     text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points     int,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The database, not the code, guarantees one prediction per fan per over.
  UNIQUE (match_id, cycle, innings, over, user_id)
);
CREATE INDEX predictions_leaderboard_idx ON predictions (match_id, user_id) WHERE points IS NOT NULL;

CREATE TABLE chat_messages (
  id         bigserial PRIMARY KEY,
  match_id   text NOT NULL REFERENCES matches(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_recent_idx ON chat_messages (match_id, id DESC);

CREATE TABLE innings_summaries (
  match_id text  NOT NULL REFERENCES matches(id),
  cycle    int   NOT NULL,
  innings  int   NOT NULL,
  summary  jsonb NOT NULL,
  PRIMARY KEY (match_id, cycle, innings)
);

CREATE TABLE push_subscriptions (
  endpoint   text PRIMARY KEY,
  user_id    uuid REFERENCES users(id),
  keys       jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO matches (id, title, team_a, team_b) VALUES ('demo', 'India vs Australia', 'India', 'Australia');
