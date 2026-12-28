-- Whether the people someone shares with see their three best places: 1 for yes, 0 for no. Null until the
-- app has told them, and then nobody sees any, so an older app shares nothing new. See `src/top-three.ts`.
ALTER TABLE people ADD COLUMN top_three INTEGER CHECK (top_three IN (0, 1));
