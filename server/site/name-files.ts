// Gives each picture, font and video of the website a name that changes when the file does, because
// browsers keep them for a year. It also writes the list that the pages use.
//
//   node site/name-files.ts           after adding or changing a file in public/site
//   node site/name-files.ts --check   changes nothing, and fails if that is still to be done
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = join(import.meta.dirname, "../public/site");
const list = join(import.meta.dirname, "../src/site-files.ts");
const isCheck = process.argv.includes("--check");

const files = readdirSync(folder, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && !file.name.startsWith("."))
	.map((file) => {
		const from = join(file.parentPath, file.name);
		const path = from.slice(folder.length + 1);
		const plain = path.replace(/\.[0-9a-f]{8}(?=\.\w+$)/, "");
		const hash = createHash("sha256").update(readFileSync(from)).digest("hex").slice(0, 8);
		return { from, path, plain, named: plain.replace(/(?=\.\w+$)/, `.${hash}`) };
	})
	.toSorted((one, other) => (one.plain < other.plain ? -1 : 1));

const twice = files.find(({ plain }, index) => files[index + 1]?.plain === plain);
if (twice) {
	throw new Error(`There are two files for ${twice.plain}. Delete the old one.`);
}

const words = `// Written by site/name-files.ts. Don't change it by hand.
export const siteFiles = {
${files.map(({ plain, named }) => `\t"${plain}": "/site/${named}",`).join("\n")}
} as const;
export type SiteFile = keyof typeof siteFiles;
`;

if (isCheck) {
	if (files.some(({ path, named }) => path !== named) || readFileSync(list, "utf8") !== words) {
		throw new Error("A file of the website changed. Run: node site/name-files.ts");
	}
} else {
	for (const { from, named } of files) {
		renameSync(from, join(folder, named));
	}
	writeFileSync(list, words);
}
