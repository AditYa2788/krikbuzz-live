-- Reusable commentary written by the LLM, one row per line, with {batter} and {bowler} placeholders.
CREATE TABLE commentary_lines (
  situation  text NOT NULL,
  text       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (situation, text)
);
