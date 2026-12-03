-- Handball Performance Analytics – Datenbankschema (SQLite / Cloudflare D1)
-- Gemeinsame Spalten der synchronisierten Tabellen:
--   rev         globale, vom Server vergebene Revisionsnummer (Delta-Synchronisierung)
--   updated_at  Zeitpunkt der letzten Änderung (Client-Zeitstempel, ISO 8601)
--   deleted     Soft-Delete-Kennzeichen (0/1), damit Löschungen auf alle Geräte übertragen werden
--   last_device Gerät, das die letzte Änderung geschrieben hat (Konflikterkennung)

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT OR IGNORE INTO counters (name, value) VALUES ('rev', 0), ('epoch', 1);

-- Mannschaft (Einzelmannschafts-Installation: genau eine Zeile mit id = 'team')
CREATE TABLE IF NOT EXISTS team (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL DEFAULT '',
  primary_color TEXT NOT NULL DEFAULT '#0f766e',
  secondary_color TEXT NOT NULL DEFAULT '#f59e0b',
  logo TEXT,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

CREATE TABLE IF NOT EXISTS season (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  split_date TEXT,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

CREATE TABLE IF NOT EXISTS player (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  nickname TEXT,
  jersey_number INTEGER,
  position TEXT NOT NULL CHECK (position IN ('TW','LA','RL','RM','RR','RA','KM')),
  photo TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

-- Saisonkader (Spieler ↔ Saison, inkl. Trikotnummer dieser Saison)
CREATE TABLE IF NOT EXISTS season_player (
  id TEXT PRIMARY KEY,               -- '<season_id>:<player_id>'
  season_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  jersey_number INTEGER,
  position TEXT,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);
CREATE INDEX IF NOT EXISTS idx_season_player_season ON season_player(season_id);

CREATE TABLE IF NOT EXISTS opponent (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

CREATE TABLE IF NOT EXISTS game (
  id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL,
  opponent_id TEXT NOT NULL,
  kickoff TEXT NOT NULL,
  home INTEGER NOT NULL DEFAULT 1,
  competition TEXT NOT NULL CHECK (competition IN ('liga','pokal','freundschaft','vorbereitung','turnier')),
  venue TEXT,
  notes TEXT,
  notes_public INTEGER NOT NULL DEFAULT 0,
  periods INTEGER NOT NULL DEFAULT 2,
  period_minutes INTEGER NOT NULL DEFAULT 30,
  extra_minutes INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','live','finished')),
  released INTEGER NOT NULL DEFAULT 0,
  clock TEXT,
  score_adj_own INTEGER NOT NULL DEFAULT 0,
  score_adj_opp INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);
CREATE INDEX IF NOT EXISTS idx_game_season ON game(season_id);

-- Spielkader (Momentaufnahme von Nummer/Position am Spieltag)
CREATE TABLE IF NOT EXISTS roster (
  id TEXT PRIMARY KEY,               -- '<game_id>:<player_id>'
  game_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  jersey_number INTEGER,
  position TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);
CREATE INDEX IF NOT EXISTS idx_roster_game ON roster(game_id);

-- Spielaktionen: zentrale Datengrundlage aller Statistiken
CREATE TABLE IF NOT EXISTS event (
  id TEXT PRIMARY KEY,               -- UUID, auf dem Gerät erzeugt (verhindert Duplikate bei Wiederholungen)
  game_id TEXT NOT NULL,
  player_id TEXT,                    -- NULL z. B. bei Gegentor ohne Torhüter
  type TEXT NOT NULL,                -- Aktionstyp (siehe shared/actions.ts)
  situation TEXT,                    -- field | 7m | fb
  detail TEXT,                       -- Unterkategorie
  period INTEGER NOT NULL,           -- Halbzeit
  time_s INTEGER NOT NULL,           -- Spielzeit in Sekunden
  created_at TEXT NOT NULL,          -- Erstellungszeitpunkt
  created_by TEXT,                   -- erfassender Benutzer (Trainer-ID)
  device_id TEXT,
  synced_at TEXT,                    -- Zeitpunkt der Speicherung auf dem Server (Synchronisierungsstatus)
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_game ON event(game_id);
CREATE INDEX IF NOT EXISTS idx_event_player ON event(player_id);

-- Aktionstypen inkl. Ein-/Ausschalter für die Live-Erfassung
CREATE TABLE IF NOT EXISTS action_type (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

CREATE TABLE IF NOT EXISTS setting (
  id TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  last_device TEXT
);

-- Trainer und Betreuer
CREATE TABLE IF NOT EXISTS coach (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,       -- pbkdf2-sha256$<iterationen>$<salt>$<hash>
  role TEXT NOT NULL DEFAULT 'coach' CHECK (role IN ('admin','coach')),
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY,               -- SHA-256 des Sitzungstokens (Token selbst wird nie gespeichert)
  coach_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_session_coach ON session(coach_id);

CREATE TABLE IF NOT EXISTS login_attempt (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  first_at INTEGER NOT NULL
);

-- Freigabelinks für den Spielerzugang ohne Anmeldung
CREATE TABLE IF NOT EXISTS share_link (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,        -- 192 Bit Zufall, base64url
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  last_used_at TEXT
);

-- Bereits verarbeitete Sync-Operationen (Idempotenz bei Wiederholungen nach Verbindungsabbruch)
CREATE TABLE IF NOT EXISTS sync_op (
  op_id TEXT PRIMARY KEY,
  result TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
