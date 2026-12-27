-- A short code for each account, because two people can have the same name. It is made up at random, so it
-- says nothing about anyone, and does nothing by itself. Without the letters and digits that look alike.
-- `server/src/account-code.ts` writes it in two halves.
ALTER TABLE people ADD COLUMN code TEXT;
UPDATE people SET code = substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
	substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1);
-- The last word on it: no two accounts can have the same.
CREATE UNIQUE INDEX people_by_code ON people (code);

-- Of someone we banned who then deleted their account, for when they ask about it.
ALTER TABLE banned_sign_ins ADD COLUMN code TEXT;
ALTER TABLE banned_sign_ins ADD COLUMN reason TEXT;

-- The database gives it, so that the code from before this step makes accounts with one too. It picks from
-- three, and never one that is in use or was a banned person's. The limit inside makes it pick only once.
CREATE TRIGGER people_get_a_code AFTER INSERT ON people WHEN NEW.code IS NULL
BEGIN
	UPDATE people SET code = (SELECT made.code FROM (
		SELECT substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) AS code
		UNION ALL SELECT substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1)
		UNION ALL SELECT substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1) ||
			substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', abs(random() % 30) + 1, 1)
		LIMIT 3
	) AS made WHERE NOT EXISTS (SELECT 1 FROM people AS other WHERE other.code = made.code)
		AND NOT EXISTS (SELECT 1 FROM banned_sign_ins AS gone WHERE gone.code = made.code) LIMIT 1)
	WHERE id = NEW.id;
END;
