// The code that tells two accounts with the same name apart. The database makes it: see
// migrations/0033_account_code.sql.

/** As people read it: in two halves. Null for an account that has none. */
export const written = (code: string | number | null | undefined) =>
	typeof code === "string" && code !== "" ? `${code.slice(0, 4)}-${code.slice(4)}` : null;

/** SQL for whether the account in `people` has the code that someone typed in `asked`, however they wrote it. */
export const hasCode = (asked: string) =>
	`people.code = upper(replace(replace(${asked}, '-', ''), ' ', ''))`;
