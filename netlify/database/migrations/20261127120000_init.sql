-- Patrika IAS schema (Postgres). Applied by Netlify at deploy; applied locally by server/src/db.js.

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE,
  name TEXT,
  pass_hash TEXT,
  is_guest INTEGER NOT NULL DEFAULT 1,
  plan TEXT NOT NULL DEFAULT 'free',
  prefs JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE articles (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  edition TEXT NOT NULL,
  source TEXT NOT NULL,
  source_name TEXT,
  source_url TEXT UNIQUE,
  type TEXT NOT NULL DEFAULT 'news',
  title TEXT NOT NULL,
  short_title TEXT,
  kicker TEXT,
  author TEXT,
  dateline TEXT,
  page INTEGER,
  image TEXT,
  body JSONB NOT NULL DEFAULT '[]',
  marks JSONB NOT NULL DEFAULT '[]',
  in_short JSONB NOT NULL DEFAULT '[]',
  summary TEXT,
  gs_paper TEXT,
  subject TEXT,
  gs_topic TEXT,
  syllabus_tags JSONB NOT NULL DEFAULT '[]',
  keywords JSONB NOT NULL DEFAULT '[]',
  do_not_miss INTEGER NOT NULL DEFAULT 0,
  mains INTEGER NOT NULL DEFAULT 0,
  mains_link JSONB,
  read_minutes INTEGER NOT NULL DEFAULT 1,
  reads INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  relevance INTEGER NOT NULL DEFAULT 5,
  enriched_by TEXT,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  upload_id INTEGER,
  prelims JSONB NOT NULL DEFAULT '{}',
  mains_angle JSONB NOT NULL DEFAULT '{}',
  rel_prelims INTEGER NOT NULL DEFAULT 5,
  rel_mains INTEGER NOT NULL DEFAULT 5,
  search tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(kicker, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(keywords::text, '') || ' ' || coalesce(body::text, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX articles_edition_idx ON articles (edition, position);
CREATE INDEX articles_search_idx ON articles USING GIN (search);
CREATE INDEX articles_topic_idx ON articles (gs_topic);
CREATE INDEX articles_upload_idx ON articles (upload_id);

CREATE TABLE entities (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  meta TEXT,
  year TEXT,
  gs_paper TEXT,
  subject_group TEXT,
  points JSONB NOT NULL DEFAULT '[]',
  UNIQUE (kind, name)
);
CREATE TABLE entity_cites (
  entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  PRIMARY KEY (entity_id, article_id)
);

CREATE TABLE in_news (
  id SERIAL PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  edition TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  note TEXT
);
CREATE INDEX in_news_edition_idx ON in_news (edition, kind);

CREATE TABLE quiz_questions (
  id SERIAL PRIMARY KEY,
  edition TEXT NOT NULL,
  article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
  subject TEXT,
  question TEXT NOT NULL,
  options JSONB NOT NULL,
  answer INTEGER NOT NULL,
  explanation TEXT
);
CREATE INDEX quiz_edition_idx ON quiz_questions (edition);

CREATE TABLE pyqs (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL,
  subject TEXT NOT NULL,
  topic TEXT,
  qtype TEXT NOT NULL DEFAULT 'direct',
  question TEXT NOT NULL,
  options JSONB NOT NULL,
  answer INTEGER NOT NULL,
  explanation TEXT,
  sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE gs_topics (
  slug TEXT PRIMARY KEY,
  paper TEXT NOT NULL,
  theme TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE mains_pyqs (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL,
  paper TEXT NOT NULL,
  topic_slug TEXT,
  question TEXT NOT NULL,
  marks DOUBLE PRECISION,
  sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, article_id)
);
CREATE TABLE highlights (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  para INTEGER,
  note TEXT,
  purpose TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE notes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  origin TEXT NOT NULL DEFAULT 'notebook',
  text TEXT,
  kind TEXT,
  drawing TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE reads (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (user_id, article_id)
);
CREATE TABLE attempts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ref TEXT,
  score DOUBLE PRECISION,
  correct INTEGER,
  wrong INTEGER,
  total INTEGER,
  seconds INTEGER,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE pyq_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pyq_id INTEGER NOT NULL REFERENCES pyqs(id) ON DELETE CASCADE,
  chosen INTEGER,
  correct INTEGER,
  bookmarked INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, pyq_id)
);
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT,
  question_ids JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE study_groups (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE group_members (
  group_id INTEGER NOT NULL REFERENCES study_groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE ideas (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'idea',
  text TEXT NOT NULL,
  votes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ingest_log (
  id SERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  edition TEXT,
  fetched INTEGER,
  kept INTEGER,
  errors JSONB
);
CREATE TABLE ingest_queue (
  id SERIAL PRIMARY KEY,
  edition TEXT NOT NULL,
  source TEXT NOT NULL,
  url TEXT UNIQUE NOT NULL,
  title TEXT,
  type_hint TEXT,
  author TEXT,
  image TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ingest_queue_status_idx ON ingest_queue (status, id);

CREATE TABLE uploads (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT,
  pages INTEGER,
  paper_code TEXT NOT NULL,
  paper_name TEXT NOT NULL,
  edition TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private',
  method TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  progress TEXT,
  error TEXT,
  candidates JSONB NOT NULL DEFAULT '[]',
  auto_publish INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE answers (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  marks INTEGER NOT NULL DEFAULT 10,
  text TEXT,
  source TEXT NOT NULL DEFAULT 'typed',
  images INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER,
  status TEXT NOT NULL DEFAULT 'done',
  score DOUBLE PRECISION,
  max_score DOUBLE PRECISION,
  feedback JSONB,
  evaluated_by TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE telegram_channels (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL,
  title TEXT,
  mode TEXT NOT NULL DEFAULT 'web',
  take JSONB NOT NULL DEFAULT '["text","links","photos","pdfs"]',
  paper_name TEXT,
  auto_publish INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'private',
  min_words INTEGER NOT NULL DEFAULT 120,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_id INTEGER NOT NULL DEFAULT 0,
  last_checked TIMESTAMPTZ,
  last_error TEXT,
  running_since TIMESTAMPTZ,
  added INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, handle)
);
CREATE TABLE telegram_items (
  id SERIAL PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES telegram_channels(id) ON DELETE CASCADE,
  msg_id INTEGER,
  kind TEXT,
  ref TEXT,
  status TEXT,
  detail TEXT,
  article_slug TEXT,
  upload_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX telegram_items_channel_idx ON telegram_items (channel_id, id DESC);

-- Live quiz rooms (polled; Netlify has no WebSockets)
CREATE TABLE rooms (
  code TEXT PRIMARY KEY,
  host_player TEXT NOT NULL,
  questions JSONB NOT NULL,
  phase TEXT NOT NULL DEFAULT 'lobby',     -- lobby | starting | question | reveal | done
  idx INTEGER NOT NULL DEFAULT -1,
  phase_ends_at TIMESTAMPTZ,
  seconds INTEGER NOT NULL DEFAULT 25,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE room_players (
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  time_ms INTEGER NOT NULL DEFAULT 0,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_code, player_id)
);
CREATE TABLE room_answers (
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  choice INTEGER,
  ms INTEGER,
  PRIMARY KEY (room_code, idx, player_id)
);
