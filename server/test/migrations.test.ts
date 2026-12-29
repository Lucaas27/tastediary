import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

// Every other test runs on an empty database that took all the steps. This one has people in it, and
// stopped where the live one did. A step runs just before the new code goes live, so for a moment the
// code from before it uses the database: what that code writes must still fit.

const { DB, TEST_MIGRATIONS: all } = env;
const run = (sql: string) => DB.prepare(sql).run();
const count = (table: string) => DB.prepare(`SELECT count(*) AS n FROM ${table}`).first("n");

it("takes a database with people in it from 0012 to the end, and suits the code from before", async () => {
	// The latest first, because a table can't go while another points at it.
	const { results } = await DB.prepare(
		`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
			AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY rowid DESC`,
	).all<{ name: string }>();
	await DB.batch(results.map(({ name }) => DB.prepare(`DROP TABLE "${name}"`)));
	const names = all.map(({ name }) => name);
	expect(names).toEqual(names.toSorted());
	const last = names.findIndex((name) => name.startsWith("0012"));
	expect(names.slice(last + 1).map((name) => name.slice(0, 4))).toEqual([
		"0013",
		"0014",
		"0015",
		"0016",
		"0017",
		"0018",
		"0019",
		"0020",
		"0021",
		"0022",
		"0024",
		"0025",
		"0026",
		"0027",
		"0028",
		"0029",
		"0030",
		"0031",
		"0032",
		"0033",
		"0034",
		"0035",
		"0036",
		"0037",
		"0038",
		"0039",
		"0040",
		"0041",
		"0042",
		"0043",
		"0044",
		"0045",
		"0046",
		"0046",
	]);
	await applyD1Migrations(DB, all.slice(0, last + 1));

	const write = async (who: string) => {
		await run(`INSERT INTO people (id) VALUES ('${who}')`);
		await run(
			`INSERT INTO sign_ins (provider, subject, person_id) VALUES ('apple', '${who}', '${who}')`,
		);
		await run(`INSERT INTO sessions (key_hash, person_id) VALUES ('key-${who}', '${who}')`);
		await run(
			`INSERT INTO reports (id, reporter_id, reason, person_id, list_id, entry_id, comment_id, words)
			VALUES ('r-${who}', '${who}', 'spam', 'sam', NULL, NULL, NULL, 'Sam')`,
		);
	};
	await write("sam");
	// What was switched off before surprise dinners could be stays off.
	const switches = names.findIndex((name) => name.startsWith("0040"));
	await applyD1Migrations(DB, all.slice(0, switches));
	await run("INSERT INTO switched_off (feature, since) VALUES ('voice', 7)");
	await applyD1Migrations(DB, all);
	await run("INSERT INTO switched_off (feature) VALUES ('order'), ('surprises')");
	expect(
		await DB.prepare("SELECT feature, since FROM switched_off WHERE since = 7").first(),
	).toEqual({ feature: "voice", since: 7 });
	await expect(run("INSERT INTO switched_off (feature) VALUES ('other')")).rejects.toThrow("CHECK");
	// Nobody counts as having chosen whether their three best places show, also not those already there.
	expect(await count("people WHERE top_three IS NULL")).toBe(await count("people"));
	expect(await DB.prepare("SELECT must_prove FROM sessions").first("must_prove")).toBe(0);
	// Those who were there get a code, and so does everyone that the code from before makes.
	expect(await count("people WHERE length(code) = 8")).toBe(await count("people"));
	expect(await DB.prepare("SELECT model FROM sessions").first("model")).toBeNull();
	expect(await DB.prepare("SELECT rules_version FROM people").first("rules_version")).toBeNull();
	expect(await DB.prepare("SELECT kept FROM reports").first("kept")).toBeNull();

	await run("INSERT INTO notice_counts (to_id, day, from_id) VALUES ('sam', 1, 'sam')");

	await write("alex");
	await run("UPDATE sessions SET last_used_at = unixepoch() WHERE key_hash = 'key-sam'");
	await run("DELETE FROM people WHERE id = 'sam'");
	expect(await Promise.all(["people", "sessions", "reports", "notice_counts"].map(count))).toEqual([
		1, 1, 0, 0,
	]);
});
