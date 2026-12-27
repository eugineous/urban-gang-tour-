-- For an empty, disposable local database only. Excluded from migrations.
CREATE TABLE public.todos (title text NOT NULL);
INSERT INTO public.todos (title) VALUES ('Local Urban Gang Tour connection verified');
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;
CREATE POLICY todo_read ON public.todos FOR SELECT TO PUBLIC USING (true);
GRANT SELECT ON public.todos TO anon, urban_gang_app;
