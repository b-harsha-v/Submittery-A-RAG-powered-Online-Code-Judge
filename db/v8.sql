CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'python';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS lifecycle text NOT NULL DEFAULT 'completed';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS verdict text;
UPDATE submissions SET verdict=status WHERE verdict IS NULL AND lifecycle='completed';
CREATE TABLE IF NOT EXISTS diagnostics(
 id text PRIMARY KEY, submission text REFERENCES submissions ON DELETE CASCADE, state text DEFAULT 'queued', report jsonb, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS outbox(
 id text PRIMARY KEY, kind text NOT NULL, sent timestamptz, available timestamptz DEFAULT now(), attempt int DEFAULT 0, token text, lease timestamptz, finished boolean DEFAULT false);
CREATE TABLE IF NOT EXISTS patterns(
 slug text, category text, signature text, input text, actual text, expected text, hint text, embedding vector(256), version int DEFAULT 1, verified boolean DEFAULT false, language text DEFAULT 'python', verdict text DEFAULT 'wrong_answer', PRIMARY KEY(slug,category));
CREATE TABLE IF NOT EXISTS rooms(
 id text PRIMARY KEY, problem text REFERENCES problems ON DELETE CASCADE, host text REFERENCES users, snapshot bytea NOT NULL, checkpoint bigint DEFAULT 0, closed boolean DEFAULT false, language text DEFAULT 'python');
CREATE TABLE IF NOT EXISTS members(room text REFERENCES rooms ON DELETE CASCADE, uid text REFERENCES users ON DELETE CASCADE, role text CHECK(role IN ('host','editor','viewer')), PRIMARY KEY(room,uid));
CREATE TABLE IF NOT EXISTS edits(seq bigserial PRIMARY KEY, room text REFERENCES rooms ON DELETE CASCADE, delta bytea NOT NULL);
CREATE INDEX IF NOT EXISTS edit_idx ON edits(room,seq);
CREATE TABLE IF NOT EXISTS versions(id bigserial PRIMARY KEY, room text REFERENCES rooms ON DELETE CASCADE, snapshot bytea NOT NULL, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS migrations(name text PRIMARY KEY);
CREATE OR REPLACE FUNCTION freeze_code() RETURNS trigger AS $$
BEGIN IF NEW.code IS DISTINCT FROM OLD.code OR NEW.language<>OLD.language THEN RAISE EXCEPTION 'immutable submission'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql;
CREATE OR REPLACE TRIGGER immutable BEFORE UPDATE ON submissions FOR EACH ROW EXECUTE FUNCTION freeze_code();
