-- Local setup only, after the schema is in place. No password in version control.
-- Provision the production role separately after reviewing grants and the source snapshot.
CREATE ROLE urban_gang_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE, CREATE ON SCHEMA urban_gang TO urban_gang_app;
ALTER ROLE urban_gang_app IN DATABASE postgres SET search_path TO urban_gang;
