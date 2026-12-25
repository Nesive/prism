-- Safe-by-default feature switches. INSERT OR IGNORE only fills keys an
-- operator has never set explicitly (those deployments were silently
-- running on the old permissive code defaults); an explicit admin choice
-- in site_config is preserved.
INSERT OR IGNORE INTO site_config (key, value, updated_at) VALUES
  ('saml_enabled', 'false', unixepoch()),
  ('enable_public_profiles', 'false', unixepoch()),
  ('disable_user_create_team', 'true', unixepoch()),
  ('enable_sub_teams', 'false', unixepoch());
