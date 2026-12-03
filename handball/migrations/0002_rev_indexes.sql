-- Indizes für die Delta-Synchronisierung (WHERE rev > ?): ohne Index würde jede Abfrage
-- alle Zeilen lesen und das D1-Kontingent "gelesene Zeilen" unnötig belasten.
CREATE INDEX IF NOT EXISTS idx_team_rev ON team(rev);
CREATE INDEX IF NOT EXISTS idx_season_rev ON season(rev);
CREATE INDEX IF NOT EXISTS idx_player_rev ON player(rev);
CREATE INDEX IF NOT EXISTS idx_season_player_rev ON season_player(rev);
CREATE INDEX IF NOT EXISTS idx_opponent_rev ON opponent(rev);
CREATE INDEX IF NOT EXISTS idx_game_rev ON game(rev);
CREATE INDEX IF NOT EXISTS idx_roster_rev ON roster(rev);
CREATE INDEX IF NOT EXISTS idx_event_rev ON event(rev);
CREATE INDEX IF NOT EXISTS idx_action_type_rev ON action_type(rev);
CREATE INDEX IF NOT EXISTS idx_setting_rev ON setting(rev);
CREATE INDEX IF NOT EXISTS idx_sync_op_created ON sync_op(created_at);
