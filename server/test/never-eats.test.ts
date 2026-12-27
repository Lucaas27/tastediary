import { expect, it } from "vite-plus/test";
import { neverFinder } from "../src/never-eats.ts";

const has = (dish: string, never: string) => neverFinder([never])(dish) === 0;

it.each([
	["Pork samosa", "pork"],
	["PORK BELLY", "Pork"],
	["P0rk samosa", "pork"],
	["Smoked bac0n roll", "pork"],
	["Pizza with 'nduja", "pork"],
	["Jamón ibérico", "pork"],
	["Pigs in blankets", "pork"],
	["Chicken, bacon and leek pie", "pork"],
	["Chicken bacon caesar", "pork"],
	["Sausage and mash", "pork"],
	["Lamb biryani", "meat"],
	["Butter chicken", "Anything with meat"],
	["Chickken tikka", "chicken"],
	["Sirloin steak", "red meat"],
	["Cheeseburger", "beef"],
	["Venison pie", "meat"],
	["Steak and kidney pie", "kidneys"],
	["Chilli paneer", "dairy"],
	["Butter chicken", "dairy products"],
	["Garlic mushrooms", "mushroom"],
	["Mushroom masala", "mushrooms"],
	["Truffle & porcini risotto", "mushrooms"],
	["King prawn linguine", "shellfish"],
	["Moules marinière", "seafood"],
	["Cod and chips", "fish"],
	["Tuna steak", "fish or shellfish"],
	["Peanut noodles", "nuts"],
	["Chicken satay", "peanuts"],
	["Egg fried rice", "eggs"],
	["Omelette", "I never eat eggs"],
	["Stilton tart", "blue cheese"],
	["Goat's cheese salad", "goat's cheese"],
	["Garlic naan", "gluten"],
	["Beer battered haddock", "alcohol"],
	["Aubergine parmigiana", "eggplant"],
	["Coriander salad", "coriander"],
	["Coconut milk curry", "coconut"],
	["Lentils", "lentil"],
	["Lamb chops", "vegetarian"],
	["Honey cake", "I'm vegan"],
	["Pork chop", "non-halal"],
	["Lamb kebab", "all meat except chicken"],
	["Chicken burger", "meat"],
	["Lamb burger", "meat"],
	["Pork burger", "meat"],
	["Pork steak", "meat"],
	["Beef sausage", "meat"],
	["Turkey bacon", "meat"],
	["Halal sausage", "meat"],
	["Chicken burger", "poultry"],
	["Lamb burger", "red meat"],
	["Chicken burger", "vegetarian"],
	["Skate wing", "vegetarian"],
	["Salmon burger", "vegan"],
	["Pork chop", "meat except halal"],
	["Lamb chop", "meat except halal"],
	["Pork chop", "anything except halal"],
	["Beef burger", "meat except vegetarian sausages"],
	["Mushroom burger, bacon", "pork"],
	["Vegan cheese and ham toastie", "pork"],
	["Beef burger (vegan option available)", "meat"],
	["Butter bean and chorizo stew", "pork"],
])("finds in %j what someone who never eats %j would leave", (dish, never) => {
	expect(has(dish, never)).toBe(true);
});

it.each([
	["Lamb biryani", "pork"],
	["Hampshire greens", "pork"],
	["Hamburger", "pork"],
	["Crackling squid", "pork"],
	["Shampoo prawns", "pork"],
	["Vegan sausage roll", "pork"],
	["Vegan sausage roll", "meat"],
	["Plant-based burger", "meat"],
	["Meat-free Monday chilli", "meat"],
	["Burger (vegan)", "beef"],
	["Mushroom burger", "beef"],
	["Tuna steak", "red meat"],
	["Cauliflower steak", "meat"],
	["Cauliflower wings", "chicken"],
	["Chicken burger", "beef"],
	["Beef tomato salad", "beef"],
	["Kidney bean chilli", "meat"],
	["Goat's cheese tart", "meat"],
	["Chicken sausages", "pork"],
	["Oyster mushroom skewers", "shellfish"],
	["Butter bean stew", "dairy"],
	["Coconut milk curry", "dairy"],
	["Butternut squash", "dairy"],
	["Peanut butter toast", "butter"],
	["Dairy-free ice cream", "dairy"],
	["Aubergine katsu", "eggs"],
	["Coconut rice", "nuts"],
	["Doughnut", "nuts"],
	["Nut-free brownie", "nuts"],
	["Gluten-free naan", "gluten"],
	["Rice noodles", "gluten"],
	["Lentils, no pork", "pork"],
	["Grilled chicken", "all meat except chicken"],
	["Chicken burger", "beef and pork"],
	["Tofu burger", "meat"],
	["Mushroom burger", "vegetarian"],
	["Halloumi kebab", "meat"],
	["Beef tomato salad", "meat"],
	["Goat's cheese tart", "meat"],
	["Coconut milk rice", "vegan"],
	["Peanut butter toast", "vegan"],
	["Vegetarian lasagne", "vegetarian"],
	["Halal chicken", "halal"],
	["Black daal", "with, and or"],
	["Chicken", "🙃"],
	["", "pork"],
])("doesn't find in %j what someone who never eats %j would leave", (dish, never) => {
	expect(has(dish, never)).toBe(false);
});

it("says which of them it is, the first that fits", () => {
	expect(neverFinder(["nuts", "shellfish", "pork"])("Pork and prawn dumplings")).toBe(1);
	expect(neverFinder(["nuts", "pork"])("Black daal")).toBeUndefined();
	expect(neverFinder([])("Black daal")).toBeUndefined();
});

it("takes the longest that may be sent, without getting stuck", () => {
	const finders = [
		neverFinder(Array(20).fill("and ".repeat(20))),
		neverFinder(Array(20).fill("except ".repeat(11))),
		neverFinder(Array(20).fill("vegan, seafood or nuts but not dairy products")),
	];
	const began = Date.now();
	for (let line = 0; line < 200; line += 1) {
		for (const find of finders) {
			find("a ".repeat(50));
			find("no ".repeat(33));
			find(`${line} charred cabbages, peppercorns, turmeric, lentils, basmati`);
		}
	}
	expect(Date.now() - began).toBeLessThan(15_000);
});
