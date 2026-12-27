/** What we can switch off on the page for reports. The table takes no other. */
export type Switchable = "voice" | "order" | "surprises";

export const isSwitchedOff = async (feature: Switchable, db: D1Database) =>
	(await db.prepare("SELECT 1 FROM switched_off WHERE feature = ?").bind(feature).first()) !== null;
