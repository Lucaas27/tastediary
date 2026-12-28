// An older version of the app can't read a visit with a kind of place it doesn't know. So `kind` keeps one
// of the first five for good, and `exactKind` beside it says the newer one. It counts only with the `kind`
// it belongs to, because an older version can change `kind` and leave `exactKind` as it was.

const belongsWith: Record<string, string> = {
	"Sweets and desserts": "Bakery",
	Drinks: "Coffee",
};

/** The exact kind of a place, only when it goes with its `kind`. Anything can come from a phone. */
export function exactKindOf({ kind, exactKind }: { kind?: unknown; exactKind?: unknown }) {
	const isKnown =
		typeof exactKind === "string" &&
		(exactKind === kind ||
			(Object.hasOwn(belongsWith, exactKind) && belongsWith[exactKind] === kind));
	return isKnown ? exactKind : undefined;
}

const kind = "diary.body ->> '$.place.kind'";
const exactKind = "diary.body ->> '$.place.exactKind'";
const isNewer = Object.entries(belongsWith)
	.map(([exact, old]) => `(${kind} = '${old}' AND ${exactKind} = '${exact}')`)
	.join(" OR ");

/** The same as `exactKindOf`, for the place in `diary.body`. */
export const itsExactKind = `iif(json_type(diary.body, '$.place.exactKind') = 'text'
	AND (${kind} = ${exactKind} OR ${isNewer}), ${exactKind}, NULL)`;

/** What a new version of the app shows for the place in `diary.body`. */
export const shownKind = `iif(${isNewer}, ${exactKind}, ${kind})`;
