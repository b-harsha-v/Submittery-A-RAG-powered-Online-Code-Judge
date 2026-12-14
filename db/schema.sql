CREATE TABLE IF NOT EXISTS users (
 id text PRIMARY KEY, username text UNIQUE NOT NULL, email text UNIQUE NOT NULL,
 hash text, "googleId" text UNIQUE, avatar text,
 role text NOT NULL DEFAULT 'user' CHECK(role IN ('admin','user')),
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS problems (
 id text PRIMARY KEY, title text NOT NULL, slug text UNIQUE NOT NULL, "order" bigint NOT NULL,
 description text NOT NULL, difficulty text NOT NULL CHECK(difficulty IN ('easy','medium','hard')),
 tags text[] NOT NULL, starter_code jsonb NOT NULL, test_cases jsonb NOT NULL CHECK(jsonb_array_length(test_cases)>0),
 time_limit real NOT NULL CHECK(time_limit>0), memory_limit integer NOT NULL CHECK(memory_limit>0), is_public boolean NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS submissions (
 id text PRIMARY KEY, "user" text NOT NULL REFERENCES users ON DELETE CASCADE,
 problem text NOT NULL REFERENCES problems ON DELETE CASCADE,
 code text NOT NULL, status text NOT NULL, results jsonb DEFAULT '[]', runtime double precision, memory integer, error text,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history ON submissions ("user","createdAt" DESC);
CREATE INDEX IF NOT EXISTS queue ON submissions ("createdAt") WHERE status='queued';
CREATE TABLE IF NOT EXISTS comments (
 id text PRIMARY KEY, "user" text NOT NULL REFERENCES users ON DELETE CASCADE,
 problem text NOT NULL REFERENCES problems ON DELETE CASCADE, content text NOT NULL,
 parent text, UNIQUE(id,problem), FOREIGN KEY(parent,problem) REFERENCES comments(id,problem) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discussion ON comments(problem,"createdAt");
