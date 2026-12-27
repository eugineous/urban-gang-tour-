-- Server-only. Never add this namespace to the PostgREST exposed schemas.
CREATE SCHEMA IF NOT EXISTS urban_gang;
REVOKE ALL ON SCHEMA urban_gang FROM PUBLIC, anon, authenticated;
