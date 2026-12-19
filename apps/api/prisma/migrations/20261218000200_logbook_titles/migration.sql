BEGIN;
ALTER TABLE logbooks ADD COLUMN title TEXT NOT NULL DEFAULT '';
UPDATE logbooks SET title = 'Daily entry · ' || day WHERE title = '';
ALTER TABLE logbooks ADD CONSTRAINT entry_title_length CHECK (char_length(title)<=160);
COMMIT;
