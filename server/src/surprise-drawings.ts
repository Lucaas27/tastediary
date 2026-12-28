// What is under the lid: a drawing for each kind of place, from app/src/drawings.ts, without its moves and its steam, which would run through the words above.
// The page always holds all of them, so that it says nothing about which one is coming.

const drawings: Array<{ kind: string; ground: string; svg: string }> = [
	{
		kind: "Restaurant",
		ground: "#b5382e",
		svg: `<circle cx="146" cy="104" r="86" fill="#1D2436"/><circle cx="146" cy="104" r="74" fill="#E9A84C"/><g fill="none" stroke="#FBE3A6" stroke-width="7" stroke-linecap="round"><path d="M88 116q24-24 48 0t48 0"/><path d="M84 132q24-24 48 0t52 0"/><path d="M98 148q22-22 44 0t40 0"/></g><ellipse cx="118" cy="76" rx="25" ry="20" fill="#FFF9EC"/><circle cx="119" cy="77" r="11" fill="#F28C28"/><path d="M156 46l44 14-12 40-44-14z" fill="#23402F"/><g fill="#5FA052"><circle cx="182" cy="122" r="6"/><circle cx="168" cy="108" r="5"/><circle cx="196" cy="112" r="5"/></g><path d="M292 38 176 92M292 60 186 104" stroke="#F1D9B0" stroke-width="7" stroke-linecap="round"/>`,
	},
	{
		kind: "Coffee",
		ground: "#1f5c5a",
		svg: `<circle cx="150" cy="104" r="86" fill="#F3EDE2"/><circle cx="150" cy="104" r="72" fill="#DED4C3"/><rect x="204" y="90" width="50" height="26" rx="13" fill="#FBF8F1"/><circle cx="150" cy="104" r="60" fill="#FBF8F1"/><circle cx="150" cy="104" r="51" fill="#9A5B34"/><path d="M150 144c-34-20-44-40-34-54 10-12 28-8 34 6 6-14 24-18 34-6 10 14 0 34-34 54z" fill="#F6E3C8"/><path d="M150 128c-18-12-24-22-19-30 6-7 15-4 19 5 4-9 13-12 19-5 5 8-1 18-19 30z" fill="#9A5B34"/>`,
	},
	{
		kind: "Pub or bar",
		ground: "#28492f",
		svg: '<g fill="#F0C56A"><circle cx="50" cy="42" r="32" opacity=".4"/><circle cx="250" cy="42" r="32" opacity=".4"/><circle cx="50" cy="42" r="13"/><circle cx="250" cy="42" r="13"/></g><path d="M84 28h60l-8 144H92z" fill="#D98A24"/><path d="M84 28h60l-2 32H86z" fill="#FFF3D9"/><path d="M160 46h60l-8 126h-44z" fill="#5A2A17"/><path d="M160 46h60l-2 25h-56z" fill="#F4E2C2"/><g fill="#FFE7B3"><circle cx="102" cy="154" r="3.5"/><circle cx="116" cy="160" r="2.6"/><circle cx="127" cy="150" r="3.2"/><circle cx="110" cy="148" r="2.2"/></g>',
	},
	{
		kind: "Bakery",
		ground: "#b8674f",
		svg: `<circle cx="150" cy="106" r="88" fill="#F9F2EA"/><circle cx="150" cy="106" r="70" fill="#EDE1D5"/><path d="M76 128q4-62 74-66 70 4 74 66-18 12-34-6-14-16-40-16t-40 16q-16 18-34 6z" fill="#C97A2F"/><g fill="none" stroke="#F0B45F" stroke-width="9" stroke-linecap="round"><path d="M104 82q10 12 10 26"/><path d="M134 68q6 14 4 32"/><path d="M168 68q-6 14-4 32"/><path d="M198 82q-10 12-10 26"/></g><g fill="#B22F4B"><circle cx="126" cy="146" r="9"/><circle cx="146" cy="152" r="9"/><circle cx="168" cy="146" r="9"/></g>`,
	},
	{
		kind: "Sweets and desserts",
		ground: "#6a4c93",
		svg: `<circle cx="150" cy="106" r="88" fill="#F9F2EA"/><circle cx="150" cy="106" r="72" fill="#E6DAEF"/><path d="M178 24l34 12-26 74-34-12z" fill="#D9974A"/><path d="M190 28l-26 74M201 32l-26 74M172 44l34 12M166 62l34 12M159 80l34 12" stroke="#B97530" stroke-width="3"/><circle cx="182" cy="112" r="37" fill="#6B3B26"/><path d="M160 98q10-16 28-14" fill="none" stroke="#8E5538" stroke-width="7" stroke-linecap="round"/><circle cx="119" cy="86" r="37" fill="#F08BA6"/><circle cx="140" cy="138" r="37" fill="#FFF3D9"/><path d="M118 128q8-16 26-15" fill="none" stroke="#FFF" stroke-width="7" stroke-linecap="round"/><rect x="-6" y="-2" width="12" height="4.5" rx="2.2" fill="#FFF3D9" transform="translate(108 76) rotate(30)"/><rect x="-6" y="-2" width="12" height="4.5" rx="2.2" fill="#8FD0C6" transform="translate(128 66) rotate(-40)"/><rect x="-6" y="-2" width="12" height="4.5" rx="2.2" fill="#F2C14E" transform="translate(134 88) rotate(15)"/><rect x="-6" y="-2" width="12" height="4.5" rx="2.2" fill="#8FD0C6" transform="translate(104 98) rotate(-20)"/><rect x="-6" y="-2" width="12" height="4.5" rx="2.2" fill="#FFF3D9" transform="translate(122 104) rotate(50)"/><path d="M147 128q2-22 18-30" fill="none" stroke="#4F7A3A" stroke-width="4" stroke-linecap="round"/><circle cx="146" cy="134" r="12" fill="#C2263F"/><circle cx="142" cy="130" r="3.5" fill="#F2A0AE"/>`,
	},
	{
		kind: "Drinks",
		ground: "#5b7f3b",
		svg: `<path d="M112 60 126 12l16 4" fill="none" stroke="#F9F2EA" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M76 44h68l-8 130H84z" fill="#FFF" fill-opacity=".34"/><path d="M77.5 66h65l-6.6 108H84z" fill="#F59A2C"/><path d="M77.5 66h65l-1.2 18H78.6z" fill="#FFC066"/><circle cx="78" cy="48" r="25" fill="#F28C28"/><circle cx="78" cy="48" r="20.5" fill="#FFE3B0"/><g fill="#F7A83E"><path d="M78 45 64 38a17 17 0 0 1 11-7zM80 45V31a17 17 0 0 1 12 7zM82 48l13-7a17 17 0 0 1 0 14zM80 51l12 7a17 17 0 0 1-12 7zM76 51v14a17 17 0 0 1-12-7zM74 48l-13 7a17 17 0 0 1 0-14z"/></g><rect x="198" y="8" width="13" height="80" rx="4" fill="#E2557A" transform="rotate(8 204 48)"/><path d="M160 62h76l-11 114h-54z" fill="#E3BE94"/><path d="M160 62h76l-2 21h-72z" fill="#F4E2C8"/><circle cx="181" cy="164" r="6.5" fill="#3A2118"/><circle cx="195" cy="166" r="6.5" fill="#3A2118"/><circle cx="209" cy="163" r="6.5" fill="#3A2118"/><circle cx="187" cy="151" r="6.5" fill="#3A2118"/><circle cx="202" cy="152" r="6.5" fill="#3A2118"/><circle cx="213" cy="150" r="6.5" fill="#3A2118"/><circle cx="194" cy="139" r="6.5" fill="#3A2118"/><path d="M154 50h88a5 5 0 0 1 5 5v9h-98v-9a5 5 0 0 1 5-5z" fill="#FBF8F1"/>`,
	},
	{
		kind: "Takeaway",
		ground: "#2e5e8c",
		svg: `<g fill="#F2C14E"><path d="M104 40l16-3 14 80-16 3z"/><path d="M128 26h16v84h-16z"/><path d="M152 34l16-3 4 80-16 3z"/><path d="M176 28l16 3-12 82-16-3z"/><path d="M196 46l15 5-20 74-15-5z"/></g><path d="M92 88h116l-14 88h-88z" fill="#D8433B"/><path d="M92 88q58 30 116 0l-3 20q-55 26-110 0z" fill="#F3EDE2"/>`,
	},
];

const nameOf = (kind: string) => kind.replaceAll(" ", "-");

export const grounds = drawings
	.map(({ kind, ground }) => `#food-${nameOf(kind)} { background: ${ground}; }`)
	.join("\n");

export const foods = drawings
	.map(
		({ kind, svg }) =>
			`<div class="food" id="food-${nameOf(kind)}" hidden><svg viewBox="0 0 300 200" aria-hidden="true"><g fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1.4"><circle cx="150" cy="104" r="112"/><circle cx="150" cy="104" r="142"/><circle cx="150" cy="104" r="176"/></g>${svg}</svg></div>`,
	)
	.join("\n");

export const kindsDrawn = drawings.map(({ kind }) => nameOf(kind));
