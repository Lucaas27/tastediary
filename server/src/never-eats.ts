// Finds the dishes that clearly hold something a person never eats, from the dish's words alone. "What should
// I order?" leaves these out before the AI is asked, so that no answer can bring one back. It is not about
// allergies: a menu doesn't say everything, and neither does this. When in doubt it leaves a dish out.
//
// It imports nothing, so that the app can use the same rules.

type Food = {
	/** Other names that people give it. The key is one already. */
	called?: Array<string>;
	/** What it is on a menu, one of each. Several words are looked for together. */
	words: string;
	/** What looks like it and isn't. */
	except?: string;
	/** Whose dishes never have it. */
	notIn?: "vegetarian" | "vegan";
};

const patties =
	"chicken,fish,bean,mushroom,halloumi,falafel,lamb,salmon,prawn,beetroot,tofu,turkey,venison,pork,paneer,portobello,lentil,chickpea,crab,duck,aubergine,jackfruit"
		.split(",")
		.map((kind) => `${kind} burger`)
		.join(",");
const steaks =
	"tuna,salmon,swordfish,cod,cauliflower,celeriac,cabbage,aubergine,mushroom,tofu,gammon,pork,lamb,venison,halloumi"
		.split(",")
		.map((kind) => `${kind} steak`)
		.join(",");
const otherSausages = "beef,chicken,lamb,venison,turkey,duck,halal,merguez"
	.split(",")
	.flatMap((kind) => [`${kind} sausage`, `${kind} hot dog`])
	.join(",");
const plantMilks = "coconut,oat,almond,soya,soy,cashew,rice"
	.split(",")
	.flatMap((kind) => [`${kind} milk`, `${kind} cream`, `${kind} yoghurt`, `${kind} yogurt`])
	.join(",");

const foods: Record<string, Food> = {
	pork: {
		called: ["pig", "swine"],
		words:
			"pork,bacon,ham,gammon,chorizo,prosciutto,pancetta,guanciale,salami,pepperoni,nduja,black pudding,scotch egg,carnitas,char siu,tonkatsu,jamon,serrano,iberico,lardo,lardon,mortadella,bratwurst,hot dog,sausage,pig in blanket,carbonara,chipolata,coppa,speck,al pastor,porchetta,saltimbocca,toad in the hole,cerdo,lomo,jambon,maiale,tocino",
		except: `${otherSausages},turkey bacon,halal bacon,turkey ham,halal ham,halal pepperoni,beef pepperoni,beef salami,turkey rasher,chicken tonkatsu,tofu tonkatsu,lomo saltado`,
		notIn: "vegetarian",
	},
	beef: {
		called: ["cow"],
		words:
			"beef,steak,sirloin,ribeye,rib eye,rump,brisket,bolognese,burger,hamburger,cheeseburger,bresaola,pastrami,salt beef,oxtail,ox cheek,bulgogi,short rib,wagyu,cottage pie,chateaubriand,bavette,onglet,t bone,veal,vitello,boeuf,ternera,carne asada",
		except: `beef tomato,${patties},${steaks}`,
		notIn: "vegetarian",
	},
	lamb: {
		called: ["sheep"],
		words: "lamb,mutton,hogget,merguez,shepherd pie,rogan josh,agneau,cordero,agnello",
		notIn: "vegetarian",
	},
	goat: { words: "goat", except: "goat cheese,goat curd,goat milk", notIn: "vegetarian" },
	chicken: {
		words: "chicken,poussin,pollo,poulet,murgh,coq au vin,karaage,yakitori,kiev,wing",
		except: "cauliflower wing,skate wing,duck wing",
		notIn: "vegetarian",
	},
	turkey: { words: "turkey", notIn: "vegetarian" },
	duck: { words: "duck,canard,magret,pato", notIn: "vegetarian" },
	goose: { words: "goose", except: "goose fat", notIn: "vegetarian" },
	game: {
		words: "venison,rabbit,pheasant,partridge,pigeon,grouse,guinea fowl,hare,boar",
		notIn: "vegetarian",
	},
	offal: {
		called: ["organ"],
		words: "offal,liver,kidney,haggis,tripe,sweetbread,black pudding,foie gras,tongue,bone marrow",
		except: "kidney bean",
		notIn: "vegetarian",
	},
	"other meat": {
		words:
			"meat,meaty,meatball,meatloaf,mixed grill,keema,halal sausage,halal hot dog,halal bacon,halal ham,halal pepperoni,biltong,jerky,gyro,gyros,shawarma,doner,kebab,carne,viande,spare rib,rib,foie gras,pate",
		except:
			"halloumi kebab,vegetable kebab,veg kebab,mushroom kebab,paneer kebab,falafel kebab,fish kebab,prawn kebab,mushroom pate,mackerel pate,salmon pate,crab meat,chilli sin carne",
		notIn: "vegetarian",
	},
	fish: {
		words:
			"fish,fishcake,salmon,tuna,cod,haddock,halibut,sea bass,seabass,bass,bream,mackerel,sardine,anchovy,trout,plaice,sole,monkfish,hake,pollock,turbot,skate,whitebait,herring,kipper,swordfish,eel,unagi,caviar,roe,taramasalata,ceviche,sashimi,kedgeree,bacalao,bacalhau,poisson,pescado,saumon,atun",
		notIn: "vegetarian",
	},
	shellfish: {
		called: ["crustacean", "mollusc"],
		words:
			"shellfish,prawn,shrimp,crab,lobster,crayfish,langoustine,scampi,oyster,mussel,clam,scallop,cockle,whelk,winkle,squid,calamari,octopus,cuttlefish,gamba,vongole,moule,bisque",
		except: "oyster mushroom,crab apple",
		notIn: "vegetarian",
	},
	dairy: {
		called: ["milk", "lactose"],
		words:
			"dairy,milk,milkshake,buttermilk,butter,buttered,buttery,cream,creamy,yoghurt,yogurt,ghee,lassi,raita,tzatziki,gelato,latte,cappuccino,flat white,bechamel,alfredo,carbonara,tiramisu,panna cotta,makhani,creme,custard,kulfi,labneh,cheesecake,cheeseburger,dauphinoise,profiterole",
		except: `${plantMilks},butter bean,peanut butter,almond butter,cocoa butter,shea butter,cream cracker,cream soda,butter lettuce`,
		notIn: "vegan",
	},
	cheese: {
		words:
			"cheese,cheesy,cheeseburger,cheesecake,paneer,mozzarella,parmesan,parmigiana,cheddar,feta,halloumi,brie,camembert,ricotta,mascarpone,gorgonzola,stilton,roquefort,burrata,gruyere,manchego,pecorino,emmental,comte,fondue,raclette,rarebit,margherita,formaggi,queso,fromage,saganaki,quesadilla,macaroni cheese",
		notIn: "vegan",
	},
	"blue cheese": { words: "blue cheese,stilton,gorgonzola,roquefort,dolcelatte", notIn: "vegan" },
	egg: {
		words:
			"egg,omelette,frittata,shakshuka,mayonnaise,mayo,aioli,meringue,quiche,benedict,hollandaise,french toast,custard,huevo,oeuf,uovo,carbonara",
		notIn: "vegan",
	},
	honey: { words: "honey,hot honey", except: "honeydew,honey mushroom", notIn: "vegan" },
	nut: {
		words:
			"nut,peanut,groundnut,almond,cashew,walnut,hazelnut,pecan,pistachio,macadamia,satay,praline,marzipan,baklava,frangipane,nutella,pesto,amaretti,romesco,dukkah",
	},
	peanut: { called: ["groundnut"], words: "peanut,groundnut,satay,pad thai" },
	mushroom: {
		called: ["fungi", "fungu"],
		words:
			"mushroom,porcini,shiitake,portobello,chanterelle,funghi,enoki,morel,cep,girolle,champignon,duxelle,shroom",
	},
	gluten: {
		called: ["wheat"],
		words:
			"gluten,wheat,flour,muffin,wrapper,bread,naan,pasta,spaghetti,noodle,pizza,burger,bun,pastry,pie,cake,toast,toastie,flatbread,roti,chapati,pitta,pita,ciabatta,focaccia,brioche,croissant,dumpling,gyoza,ravioli,lasagne,linguine,tagliatelle,penne,rigatoni,macaroni,gnocchi,couscous,bulgur,seitan,udon,ramen,battered,breaded,sandwich,panini,crouton,waffle,pancake,sourdough,baguette,bagel,doughnut",
		except:
			"gram flour,rice flour,corn flour,chickpea flour,rice noodle,rice paper wrapper,glass noodle,rice cake,fishcake,cottage pie,shepherd pie,corn bread,polenta cake,buckwheat pancake",
	},
	alcohol: {
		called: ["alcoholic", "booze"],
		words:
			"alcohol,wine,beer,lager,ale,cider,gin,vodka,rum,whisky,whiskey,brandy,cognac,cocktail,prosecco,champagne,aperol,spritz,negroni,martini,mojito,margarita,sangria,sake,sherry,tequila,mezcal,liqueur,stout,guinness,bourguignon,coq au vin",
		except:
			"ginger beer,root beer,ginger ale,wine vinegar,cider vinegar,champagne vinegar,sherry vinegar",
	},
	chilli: {
		called: ["spicy", "chili", "spicy food", "hot food"],
		words:
			"chilli,chili,spicy,jalapeno,vindaloo,jalfrezi,madras,harissa,sriracha,gochujang,habanero,scotch bonnet,hot sauce,phaal,peri peri,piri piri,sichuan,szechuan",
	},
	aubergine: { called: ["eggplant", "brinjal"], words: "aubergine,eggplant,brinjal,baba ganoush" },
	courgette: { called: ["zucchini"], words: "courgette,zucchini" },
	coriander: { called: ["cilantro"], words: "coriander,cilantro" },
	prawn: { called: ["shrimp"], words: "prawn,shrimp,scampi,gamba", notIn: "vegetarian" },
	soya: { called: ["soy"], words: "soya,soy,tofu,edamame,tempeh,miso" },
};

const flesh = "pork,beef,lamb,goat,chicken,turkey,duck,goose,game,offal,other meat";
const allButMilkAndEggs = `${flesh},fish,shellfish`;
const everyAnimal = `${allButMilkAndEggs},dairy,cheese,egg,honey`;
/** Names for several at once. */
const families: Record<string, string> = {
	meat: flesh,
	"red meat": "beef,lamb,goat,game",
	poultry: "chicken,turkey,duck,goose",
	bird: "chicken,turkey,duck,goose",
	seafood: "fish,shellfish",
	"sea food": "fish,shellfish",
	dairy: "dairy,cheese",
	milk: "dairy,cheese",
	lactose: "dairy,cheese",
	animal: everyAnimal,
	"animal product": everyAnimal,
	// Written as what they are, or as what they never eat.
	vegan: everyAnimal,
	"non vegan": everyAnimal,
	vegetarian: allButMilkAndEggs,
	veggie: allButMilkAndEggs,
	"non vegetarian": allButMilkAndEggs,
	pescatarian: flesh,
	halal: "pork,alcohol",
	"non halal": "pork,alcohol",
	haram: "pork,alcohol",
	kosher: "pork,shellfish",
	"non kosher": "pork,shellfish",
};

const diets = new Set(
	"vegan,non vegan,vegetarian,veggie,non vegetarian,pescatarian,halal,non halal,haram,kosher,non kosher"
		.split(",")
		.map((name) => ` ${name} `),
);

/** Says nothing about which food it is. */
const filler = new Set(
	"a,all,am,any,anything,at,because,contain,containing,contains,do,dont,dish,eat,eating,ever,every,everything,food,from,has,have,i,im,in,is,it,item,kind,like,made,me,meal,my,never,not,of,on,product,really,some,sort,stuff,that,the,thing,to,type,with"
		.split(",")
		.map(one),
);
const plants = "(?:vegan|vegetarian|veggie|plant based|meat free|meatless)";
/** A vegan one of these says nothing about the rest of the dish. */
const toppings = "(?:mayo|mayonnaise|aioli|cheese|sauce|dip|butter|gravy|option|available|and)";
const plantDish = new RegExp(`^ ${plants} (?!${toppings} |\\|)|\\| ${plants} (?:\\| )?$`);
const plantPart = new RegExp(` ${plants} \\w+ `, "g");
const without = / (?:no|without|non) \w+ /g;

/** One of it, so that "mussels" finds "mussel". Both sides go through it, so a wrong one does no harm. */
function one(word: string) {
	if (word.length < 4 || /(?:ss|us|is)$/.test(word)) {
		return word;
	}
	return word
		.replace(/ies$/, "y")
		.replace(/(o|sh|ch|ss|x)es$/, "$1")
		.replace(/s$/, "");
}

/** What a camera makes of letters. Only inside a word that has letters too. */
const misread: Record<string, string> = { 0: "o", 1: "i", 3: "e", 5: "s" };

/** Lower case, one of each, with a space on both sides, and "|" where a menu puts a pause. */
function plain(text: string) {
	const words = text
		.normalize("NFKD")
		.replaceAll(/[\u0300-\u036F'’‘`]/g, "")
		.toLowerCase()
		.replaceAll(/[,;:()[\]/&+.|]+/g, " | ")
		.replaceAll(/[^\p{L}\p{N}|]+/gu, " ")
		.split(" ")
		.filter(Boolean)
		.map((word) =>
			/[a-z]/.test(word) ? one(word.replaceAll(/[0135]/g, (sign) => misread[sign] ?? sign)) : word,
		);
	return ` ${words.join(" ")} `;
}

const listed = (words = "") => words.split(",").filter(Boolean).map(plain);
const known = new Map(
	Object.entries(foods).map(([name, { words, except, notIn }]) => [
		name,
		{ words: listed(words), except: listed(except), notIn },
	]),
);
/** From what people call it to the foods it stands for. */
const byName = new Map(
	[
		...Object.entries(foods).flatMap(([name, { called = [] }]) =>
			[name, ...called].map((other) => [other, [name]] as const),
		),
		...Object.entries(families).map(([name, members]) => [name, members.split(",")] as const),
	].map(([name, members]) => [plain(name), members] as const),
);

type Group = {
	words: Set<string>;
	/** Long ones by their first letter, to look for one that a camera misread. */
	long: Map<string, Array<string>>;
	phrases: Array<string>;
	/** Only for this group: a chicken burger isn't beef, and it is still chicken. */
	except: Array<string>;
};
type Finder = {
	groups: Array<Group>;
	/** "Dairy-free" says that nothing of it is there. */
	free: Array<string>;
	notIn: Array<string | undefined>;
};

function singles(all: Iterable<string>) {
	const words = new Set(all);
	const long = new Map<string, Array<string>>();
	for (const word of words) {
		if (word.length > 8) {
			const first = word.charAt(1);
			long.set(first, [...(long.get(first) ?? []), word.trim()]);
		}
	}
	return { words, long };
}

const groupOf = (words: Array<string>, except: Array<string>): Group => ({
	...singles(words.filter((word) => !word.trim().includes(" "))),
	phrases: words.filter((word) => word.trim().includes(" ")),
	except,
});

function finderFor(name: string): Finder {
	const members = byName.get(name);
	const groups = (members ?? []).flatMap((member) => known.get(member) ?? []);
	// "Oysters" is no group, but what looks like one and isn't is known from the group it is in.
	const looksLike = members
		? groups
		: [...known.values()].filter((group) => group.words.includes(name));
	return {
		groups: members
			? groups.map(({ words, except }) => groupOf(words, except))
			: [
					groupOf(
						[name],
						looksLike.flatMap((group) => group.except),
					),
				],
		free: [name, ...(members ?? []).map(plain)].map((word) => `${word}free `),
		notIn: looksLike.map((group) => group.notIn),
	};
}

/** Also one letter wrong, missing or too many in a long word, as a camera reads it. */
function isNearly(word: string, wanted: string) {
	const [short, long] = word.length < wanted.length ? [word, wanted] : [wanted, word];
	if (short.length < 7 || long.length - short.length > 1 || short[0] !== long[0]) {
		return false;
	}
	let at = 0;
	while (at < short.length && short[at] === long[at]) {
		at += 1;
	}
	return short.slice(short.length === long.length ? at + 1 : at) === long.slice(at + 1);
}

type Dish = {
	words: string;
	/** Without what is only a vegan topping, and what the menu says isn't in it. */
	rest: string;
	/** What makes it a dish without meat, if it is one. */
	plant: string | undefined;
};
const readDish = (dish: string): Dish => {
	const words = plain(dish);
	return {
		words,
		rest: words.replaceAll(plantPart, " | ").replaceAll(without, " | "),
		plant: plantDish.exec(words)?.[0],
	};
};

function finds({ groups, free, notIn }: Finder, { words: all, rest: said, plant }: Dish) {
	if (free.some((sign) => all.includes(sign))) {
		return false;
	}
	if (
		plant &&
		notIn.length > 0 &&
		notIn.every((kind) => kind === "vegetarian" || (kind === "vegan" && /vegan|plant/.test(plant)))
	) {
		return false;
	}
	return groups.some((group) => isIn(group, said));
}

function isIn({ words, long, phrases, except }: Group, said: string) {
	const left = except.reduce(
		(rest, looksLike) => (rest.includes(looksLike) ? rest.replaceAll(looksLike, " | ") : rest),
		said,
	);
	return (
		phrases.some((phrase) => left.includes(phrase)) ||
		left
			.split(" ")
			.some(
				(word) =>
					words.has(` ${word} `) ||
					(word.length > 5 &&
						long.get(word.charAt(0))?.some((wanted) => isNearly(word, wanted)) === true),
			)
	);
}

/** Every finder in one of these must find something: "goat's cheese" is about both words. */
type Meaning = {
	phrase: string;
	finders: Array<Finder>;
	/** Named by how someone eats. Its foods are those they don't eat, so they are never an exception. */
	isDiet: boolean;
};

function meaningsOf(never: string): Array<Meaning> {
	const [mostly = "", ...unless] = plain(never).split(/ (?:except|but|apart|unless|other than) /);
	const exceptions = unless.flatMap(meaningsIn);
	const spared = new Set(
		exceptions
			.filter(({ isDiet }) => !isDiet)
			.flatMap(({ finders }) => finders)
			.flatMap(({ groups }) => groups)
			.flatMap(({ words, phrases }) => [...words, ...phrases]),
	);
	return [
		...meaningsIn(mostly).map(({ finders, ...meaning }) => ({
			...meaning,
			finders: finders.map((finder) => ({
				...finder,
				groups: finder.groups.map(({ words, phrases, except }) =>
					groupOf(
						[...words, ...phrases].filter((word) => !spared.has(word)),
						except,
					),
				),
			})),
		})),
		// "Meat except halal" is someone who eats halal, so pork is out as well.
		...exceptions.filter(({ isDiet, finders }) => isDiet && finders.length === 1),
	];
}

const meaningsIn = (words: string): Array<Meaning> =>
	words.split(/ (?:and|or|nor|\|) /).flatMap((part) => {
		const whole = byName.has(plain(part)) ? plain(part) : "";
		const left = whole
			? []
			: part.split(" ").filter((word) => word && word !== "|" && !filler.has(word));
		const phrase = whole || ` ${left.join(" ")} `;
		const names = byName.has(phrase) ? [phrase] : left.map((word) => ` ${word} `);
		const isDiet = names.some((name) => diets.has(name));
		return names.length > 0 ? [{ phrase, finders: names.map(finderFor), isDiet }] : [];
	});

/** Which of what someone never eats is clearly in a dish, by its position. */
export function neverFinder(nevers: Array<string>) {
	const meanings = nevers.map(meaningsOf);
	return (dish: string) => {
		const read = readDish(dish);
		const found = meanings.findIndex((parts) =>
			parts.some(
				({ phrase, finders }) =>
					(finders.length > 1 && read.words.includes(phrase)) ||
					finders.every((finder) => finds(finder, read)),
			),
		);
		return found === -1 ? undefined : found;
	};
}
