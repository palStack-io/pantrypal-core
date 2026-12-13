"""Build the pantry picture catalogue: one entry per distinct pantry item, with a colour family and a
picture description. Sources: USDA FoodKeeper (CC0, in the repo) + household basics and common extras.
Usage: python3 build_catalog.py <foodkeeper.json> <out catalog.json> <out prompts.json>"""
import json, re, sys

FAMILY_BY_CAT = {18: "produce", 19: "produce", 7: "dairy", 20: "seafood", 21: "seafood", 22: "seafood",
                 2: "bakery", 4: "bakery", 8: "frozen", 5: "drinks", 25: "deli"}
for c in (10, 11, 12, 13, 14, 15, 16, 17):
    FAMILY_BY_CAT[c] = "meat"
for c in (1, 3, 6, 9, 23, 24):
    FAMILY_BY_CAT[c] = "pantry"

TINT = {"produce": "deep muted sage green", "dairy": "deep muted slate blue", "meat": "deep muted dusty rose",
        "seafood": "deep muted ocean teal", "bakery": "deep muted warm brown", "pantry": "deep muted amber brown",
        "frozen": "deep muted icy blue-grey", "drinks": "deep muted plum", "deli": "deep muted olive green",
        "household": "deep muted charcoal grey"}

# Names too vague (or too odd) to draw from the words alone: what the picture should show.
OVERRIDE = {
    "Cheese": "a block of cheddar and a wedge of swiss cheese",
    "Cream": "a small carton of heavy cream",
    "Dips": "a tub of creamy dip",
    "Egg substitutes": "a carton of liquid egg whites",
    "Egg dishes": "a slice of quiche-style baked egg dish on a small plate",
    "Beef": "a raw beef steak on butcher paper",
    "Lamb": "raw lamb chops on butcher paper",
    "Veal": "raw veal cutlets on butcher paper",
    "Pork": "raw pork chops on butcher paper",
    "Goat": "raw goat meat cubes on butcher paper",
    "Variety meats": "raw beef liver on butcher paper",
    "Meat products": "an assortment of sliced cured meats",
    "Retort pouches or boxes": "a shelf-stable foil food pouch",
    "Stuffed, raw pork chops": "two stuffed raw pork chops on a tray",
    "Raw kabobs with vegetables": "raw meat and vegetable kabobs on skewers",
    "Chicken": "a whole raw chicken on a tray",
    "Turkey": "a whole raw turkey",
    "Chicken parts": "raw chicken drumsticks and thighs on a tray",
    "Turkey parts": "raw turkey drumsticks on a tray",
    "Giblets": "a small paper bag of poultry giblets",
    "Cooked poultry dishes": "a dish of cooked chicken pieces",
    "Poultry pieces": "cooked chicken pieces in a container",
    "Lean fish": "a fresh white fish fillet such as cod",
    "Fatty fish": "a fresh salmon fillet",
    "Cooked fish": "a cooked fish fillet on a plate",
    "Fish": "a fresh whole fish",
    "Cooked shellfish": "cooked shrimp and mussels in a bowl",
    "Leftovers": "a glass food storage container with leftovers",
    "Commercial brand vacuum-packed dinners": "a vacuum-packed ready meal tray",
    "Main dishes or meals": "a covered casserole dish",
    "Meats": "sliced deli meats on a board",
    "Commercial bread products": "a sliced loaf of sandwich bread",
    "Pies": "a whole baked pie",
    "Oils": "a glass bottle of olive oil",
    "Nut oils": "a small bottle of walnut oil",
    "Herbs": "a bunch of fresh mixed herbs",
    "Spice/spices": "small glass jars of ground spices",
    "Seasoning blends": "a small jar of mixed seasoning",
    "Flavored or herb mixes": "a small packet of dried herb mix",
    "Tube cans": "a refrigerated tube can of biscuit dough",
    "Dough": "a ball of raw bread dough",
    "Fruits": "frozen mixed berries in a bag",
    "Vegetables": "frozen mixed vegetables in a bag",
    "Frozen entrees": "a frozen ready meal tray",
    "Jars or pouches": "small jars of baby food",
    "Fruit": "a small jar of fruit puree baby food",
    "Dinners": "a small jar of baby food dinner",
    "Cereal, dry mixes": "a box of infant cereal",
    "Formula": "a tin of powdered infant formula",
    "Liquid concentrate or ready-to-feed formula": "a bottle of ready-to-feed infant formula",
    "Canned goods": "a few unlabeled tin cans",
    "Fruits, dried": "a bowl of mixed dried fruit",
    "Greens": "a bunch of leafy greens",
    "Peppers": "red, yellow and green bell peppers",
    "Squash": "a butternut squash and a zucchini",
    "Beans and peas": "fresh green beans and snap peas",
    "Base": "a jar of soup base paste",
    "Dry gravy mixes": "a packet of dry gravy mix",
    "Sauce mixes": "a packet of dry sauce mix",
    "Soup mixes": "a packet of dry soup mix",
    "Pudding mixes": "a small box of pudding mix",
    "Diet powder mixes and drink mixes": "a tub of powdered drink mix",
    "Juice, boxes": "small juice boxes with straws",
    "Soy or rice beverage": "a carton of plant milk",
    "Nutrition supplement drinks": "bottles of nutrition shake",
    "Instant breakfast drinks": "a box of instant breakfast drink packets",
    "Cream sauces, milk solids": "a jar of creamy white sauce",
    "Butter flavor": "a small bottle of butter flavoring",
    "Coconut flavor": "a small bottle of coconut flavoring",
    "Kugel": "a baked noodle kugel in a dish",
    "Turducken": "a raw stuffed turducken roast",
    "Seafood": "a mix of shrimp, mussels and a fish fillet",
    "Pate": "a small terrine of pate",
    "Surimi seafood": "imitation crab sticks",
    "Textured soy protein": "a bag of dry textured soy protein chunks",
    "Re-hydrated textured soy protein": "a bowl of rehydrated soy protein crumbles",
    "Soy meat substitutes": "plant-based burger patties",
    "Soy crumbles and hot dogs": "plant-based hot dogs and crumbles",
    "Live clams, mussels, crab, and oysters": "live clams, mussels and oysters on ice",
    "Shucked clams, mussels, and oysters": "shucked oysters in a container",
    "Fresh clams, mussels, oysters": "fresh clams and mussels in a mesh bag",
}


# Things sold whole or ground (Harun 11-29: "cumin can be cumin seeds or cumin powder"): show both forms.
TWO_FORMS = {
    "Cumin": "a small ceramic dish of whole cumin seeds (small, elongated, ridged, pale brown) beside a small dish of ground cumin",
    "Cinnamon": "cinnamon sticks beside a small dish of ground cinnamon",
    "Nutmeg": "two whole nutmegs beside a small dish of ground nutmeg",
    "Black pepper": "a small dish of whole black peppercorns beside a small dish of ground black pepper",
    "Chili powder": "a small dish of chili powder beside a few whole dried red chilies",
    "Garlic powder": "a small dish of garlic powder beside two garlic cloves",
    "Onion powder": "a small dish of onion powder beside a small whole onion",
    "Garam masala": "a small dish of ground garam masala beside whole cardamom, cloves and a cinnamon stick",
    "Cajun seasoning blend": "a small dish of red-orange cajun seasoning beside a few dried chilies",
    "Spice/spices": "small dishes of whole and ground spices: cumin seeds, ground turmeric, peppercorns",
    "Coffee": "a small dish of whole roasted coffee beans beside a small dish of ground coffee",
    "Tea": "a small dish of loose leaf black tea beside two plain tea bags",
    "Sesame seeds": "a small dish of sesame seeds",
    "Chia seeds": "a small dish of chia seeds",
    "Flaxseed": "a small dish of whole flaxseed beside a small dish of ground flaxseed",
    "Oregano": "a sprig of fresh oregano beside a small dish of dried oregano",
    "Herbs": "a bunch of fresh mixed herbs beside a small dish of dried herbs",
    "Ginger root": "a fresh ginger root with one slice cut",
    "Garlic": "a whole garlic bulb and a few loose cloves",
    "Sugar": "a small bowl of white granulated sugar",
    "Flour": "a small bowl of white flour with a scoop",
    "Oats": "a small bowl of rolled oats",
    "Rice": "a small bowl of uncooked white rice beside a plain kraft paper bag",
}
OVERRIDE.update(TWO_FORMS)
# Fixes from the 11-29 test render.
OVERRIDE.update({
    "Lettuce": "a head of green leaf lettuce with loose ruffled leaves",
    "Hummus": "hummus in a small ceramic bowl, swirled top with a drizzle of olive oil and a pinch of paprika",
    "Oils": "olive oil in a clear glass cruet bottle, golden-green oil visible",
    "Guacamole": "guacamole in a small ceramic bowl",
    "Salsa": "tomato salsa in a small ceramic bowl",
    "Dips": "a creamy dip in a small ceramic bowl",
})


# 2026-11-29 review, round 1: "in a dish, OR in a jar" made the model draw a jar INSIDE a bowl. One container per food,
# chosen by what it is. Order matters: the first rule that matches wins.
import re as _re
CONTAINER_RULES = [
    (r"\b(milk|buttermilk|kefir|eggnog|creamer|juice|nectar|oil|vinegar|syrup|molasses|soda|wine|beer|liquor|broth|stock|consomm|extract|flavor|dressing|water|drink|beverage|kombucha|cider|soy sauce|teriyaki|worcestershire|hot sauce|oyster sauce|fish sauce)",
     "{x}, in a plain clear glass bottle"),
    (r"\b(jam|jell|preserves|butter$|peanut butter|almond butter|cashew butter|mayonnaise|mustard|ketchup|relish|salsa|pesto|chutney|horseradish|honey|tahini|miso|paste|spread|crème|creme|pickles|olives|capers|kimchi|tapenade|aioli|sauce|cranberry|applesauce|sun dried|roasted red peppers|marinated|refried|frosting|icing|baby food|jars or pouches)",
     "{x}, in a small open glass jar"),
    (r"\b(cheese$|cheddar|butter|margarine|shortening|chocolate|tofu|tempeh|quark|ghee|duck fat|bacon grease|lard|pate|cheesecake|pie|cake|quiche|kugel|casserole|lasagna|pizza)\b",
     "{x}, on a small ceramic plate"),
]
def contained(name, base):
    for pat, fmt in CONTAINER_RULES:
        if _re.search(pat, name.lower()):
            return fmt.format(x=base)
    return base + ", in a simple ceramic bowl"


# 2026-11-29 review, round 1: wrong item or a live animal.
OVERRIDE.update({
    "Duckling": "a whole raw plucked duck, ready to cook, on butcher paper",
    "Goose": "a whole raw plucked goose, ready to cook, on butcher paper",
    "Pheasant": "a whole raw plucked pheasant, ready to cook, on butcher paper",
    "Quail": "three small raw plucked quail, ready to cook, on butcher paper",
    "Capon": "a whole raw plucked capon chicken, ready to cook, on a tray",
    "Cornish Hens": "two whole raw cornish game hens, ready to cook, on a tray",
    "Rabbit": "raw rabbit meat pieces on butcher paper",
    "Ground turkey or chicken": "raw ground turkey in a shallow tray",
    "Giblets": "raw chicken giblets (heart, liver, gizzard) on a small white plate",
    "Canned chicken": "an open plain unprinted silver tin of canned chicken chunks, a few chunks in a small bowl beside it",
    "Canned goods": "three plain unprinted silver tin cans of different sizes",
    "Ham": "a whole glazed ham on a wooden board",
    "Hot dogs": "four uncooked hot dog sausages on a small plate",
    "Corned beef": "a piece of corned beef brisket on a wooden board",
    "Brussels sprouts": "a small pile of fresh brussels sprouts, about the size of walnuts, two cut in half",
    "Celery": "a bunch of fresh celery stalks with pale green ribs and a few leaves",
    "Scallops": "raw sea scallops on a small white plate",
    "Surimi seafood": "imitation crab sticks, red and white, on a small plate",
    "Butter": "a block of butter with one pat cut off, on a small ceramic plate",
    "Margarine": "an open plain white tub of soft yellow margarine with one swirl scooped out, a single butter knife lying beside the tub",
    "Cottage cheese": "cottage cheese in a small ceramic bowl",
    "Cream cheese": "a block of cream cheese on a small ceramic plate",
    "Sour cream": "sour cream in a small ceramic bowl",
    "Yogurt": "plain yogurt in a small ceramic bowl",
    "Whipped cream": "whipped cream in a small ceramic bowl",
    "Whipped topping": "whipped topping in a small ceramic bowl",
    "Pudding": "vanilla pudding in a small glass dessert cup",
    "Eggs": "six brown eggs in an open grey molded-pulp egg carton",
    "Milk": "milk in a plain clear glass bottle, a little poured in a glass beside it",
    "Buttermilk": "buttermilk in a plain clear glass bottle",
    "Kefir": "kefir in a plain clear glass bottle",
    "Eggnog": "eggnog in a glass with a dusting of nutmeg",
    "Coffee creamer": "a small glass jug of coffee creamer beside a cup of coffee",
    "Cheese": "a block of cheddar and a wedge of swiss cheese on a wooden board",
    "Vegetable oil sprays": "a plain unprinted metal spray can of cooking oil",
    "Gelatin": "a small bowl of unflavored gelatin powder",
    "Tamarind paste": "tamarind paste in a small open glass jar, a tamarind pod beside it",
    "Chocolate": "a bar of dark chocolate broken into pieces on a small plate",
    "Shortening": "white vegetable shortening in a small ceramic bowl",
    "Commercial cakes and muffins": "a blueberry muffin and a slice of pound cake on a small plate",
    "Ice cream": "two scoops of vanilla ice cream in a small glass bowl",
    "Sherbet, sorbet": "two scoops of raspberry sorbet in a small glass bowl",
    "Ice pops": "three fruit ice pops on a small plate",
    "Soda": "a glass of cola with ice beside a plain unprinted aluminium can",
    "Nuts": "a small ceramic bowl of mixed nuts",
})

# 2026-11-29 review, round 2 (by eye, every sheet): still wrong, or reads as AI-made.
OVERRIDE.update({
    "Butter": "a yellow stick of butter partly unwrapped from plain white paper, one pat cut off, on a small plate",
    "Egg substitutes": "liquid egg whites in a small clear glass bottle, a whole egg beside it",
    "Duckling": "a whole oven-ready duck, headless, no feet, no feathers, pale raw skin, on a white tray",
    "Goose": "a whole oven-ready goose, headless, no feet, no feathers, pale raw skin, on a white tray",
    "Pheasant": "a whole oven-ready pheasant, headless, no feet, no feathers, raw, on a white tray",
    "Quail": "four small oven-ready quail, headless, no feet, no feathers, raw, on a white plate",
    "Caviar": "black caviar in a small open glass jar, a mother-of-pearl spoon beside it",
    "Squid": "cleaned raw squid tubes and rings on a small white plate",
    "Luncheon meat or poultry": "sliced deli turkey and ham, folded, on a small plate",
    "Tortillas": "a stack of soft flour tortillas",
    "Dairy filled eclairs": "two chocolate-glazed eclairs filled with cream on a small plate",
    "Pastries, danish": "a fruit danish pastry with apricot in the middle on a small plate",
    "Chiffon pies": "a slice of lemon chiffon pie on a small plate",
    "Baking soda": "a small ceramic bowl of white baking soda powder with a measuring spoon",
    "Cake, brownie, bread mixes": "a ceramic bowl of dry chocolate cake mix powder",
    "Tapiocas": "small white tapioca pearls in a ceramic bowl",
    "Plantains": "three ripe plantains, yellow skin with black patches",
    "Kiwi fruit": "two kiwi fruits, one cut in half showing bright green flesh and black seeds",
    "Papaya, mango, feijoa, passionfruit, casaha melon": "a halved ripe papaya showing orange flesh and shiny black seeds, beside a whole mango",
    "Frozen potato products": "frozen french fries on a small tray with a light frost",
    "Juice concentrates": "a glass of orange juice beside a small bowl of frozen orange juice concentrate",
    "Lobster tails": "two frozen raw lobster tails in the shell on a small tray with a light frost",
    "Tempeh": "a block of tempeh, a few slices cut, on a small wooden board",
    "Tamarind": "brown tamarind pods, one cracked open showing the sticky pulp",
    "Taro": "two taro roots, one cut showing white flesh with purple flecks",
    "Mushrooms": "a small pile of cremini mushrooms, one sliced",
    "Horseradish": "a fresh horseradish root beside a small bowl of grated horseradish",
    "Cereal, dry mixes": "a small bowl of infant rice cereal flakes",
    "Ketchup, cocktail, or chili sauce": "tomato ketchup in a small ceramic dish",
    "Pudding mixes": "a small bowl of dry chocolate pudding mix powder",
    "Soy or rice beverage": "a glass of oat milk beside a few rolled oats",
    "Diet powder mixes and drink mixes": "a glass of a pink fruit drink beside a small bowl of drink mix powder",
    "Toaster pastries": "two frosted toaster pastries with sprinkles on a small plate",
    "Juice, boxes": "two small plain unprinted juice boxes with straws",
    "Nectar": "apricot nectar in a glass, two fresh apricots beside it",
    "Macadamias": "shelled round cream-coloured macadamia nuts in a ceramic bowl",
    "Kumquats": "a small pile of oval kumquats with a few green leaves",
    "Coconut milk": "a glass of coconut milk beside half a coconut",
    "Nacho cheese": "warm orange nacho cheese sauce in a small bowl, two tortilla chips beside it",
    "Star fruit": "a whole yellow star fruit and two slices showing the star shape",
    "Prickly pear": "three magenta prickly pear fruits, one cut in half showing the seeded flesh",
    "Powdered milk": "a small ceramic bowl of white powdered milk with a measuring spoon",
    "Whole wheat bread": "a loaf of whole wheat bread with a few slices cut, on a wooden board",
    "Coconut oil": "solid white coconut oil in a small open glass jar, a spoon in it",
    "Mint": "a bunch of fresh green mint leaves",
    "Basil": "a bunch of fresh green basil leaves",
    "Duck fat": "white duck fat in a small open glass jar",
    "Bacon grease": "solidified bacon grease in a small ceramic dish",
    "Almond extract": "a small amber glass dropper bottle of almond extract, a few whole almonds beside it",
    "Cinnamon extract": "a small amber glass dropper bottle of cinnamon extract, two cinnamon sticks beside it",
    "Lemon extract": "a small amber glass dropper bottle of lemon extract, a lemon half beside it",
    "Pure vanilla extract": "a small amber glass bottle of vanilla extract, two vanilla pods beside it",
    "Jicama": "a whole jicama, one wedge cut showing crisp white flesh",
    "Macaroons": "four golden coconut macaroons on a small plate",
    "String Cheese": "three sticks of string cheese, one peeled into strands",
    "Pork rinds": "crispy puffed golden pork rinds in a ceramic bowl",
    "Yeast": "a small bowl of dry active yeast granules",
    "Biscuits": "three fluffy golden buttermilk biscuits on a small plate",
    "Bison": "a raw bison steak on butcher paper",
    "Tuna": "an open plain unprinted tin of tuna chunks, a few chunks on a small plate beside it",
    "Pimento cheese": "orange pimento cheese spread with red pimento flecks in a small bowl, crackers beside it",
    "Instant breakfast drinks": "a glass of chocolate breakfast shake",
    "Cereal or granola bars": "three granola bars with oats and nuts on a small plate",
    "Ghee": "golden ghee in a small open glass jar",
    "Mung bean": "dry green mung beans in a ceramic bowl",
    "Celery root": "a knobbly celeriac root with one thick slice cut off",
    # Round 3: whole birds kept their heads; show the cuts kitchens actually hold.
    "Duckling": "two raw duck breasts with scored skin on a white plate",
    "Goose": "raw goose legs and a goose breast on a white plate",
    "Pheasant": "two raw pheasant breasts on a white plate",
    "Quail": "four small raw spatchcocked quail, flattened, on a white plate",
    "Star fruit": "slices of ripe yellow star fruit, each slice a five-pointed star, beside a whole star fruit with ridges",
    "Macadamias": "macadamia nuts, some in round brown shells cracked open, some shelled, in a ceramic bowl",
})
# Household, round 2: "plain unbranded X in plain packaging" made a shelf of identical white bottles. Show the thing.
HOUSEHOLD_SUBJECT = {
    "Toilet paper": "a neat stack of three white toilet paper rolls",
    "Paper towels": "two rolls of white paper towels",
    "Facial tissues": "a plain white box of tissues with one tissue pulled up",
    "Paper napkins": "a stack of folded white paper napkins",
    "Dish soap": "a clear bottle of green dish soap beside a sudsy kitchen sponge",
    "Dishwasher tablets": "a few dishwasher tablets, white and blue layers, in a small dish",
    "Laundry detergent": "a measuring cap of blue liquid laundry detergent beside folded towels",
    "Fabric softener": "a stack of soft folded towels with a small cap of pale fabric softener",
    "Bleach": "a plain white bottle of bleach",
    "All-purpose cleaner": "a plain white spray bottle with a cleaning cloth",
    "Glass cleaner": "a plain clear spray bottle of blue glass cleaner",
    "Sponges": "two kitchen sponges, yellow with a green scrub side",
    "Trash bags": "a roll of black trash bags, one bag partly pulled off",
    "Aluminum foil": "a roll of shiny aluminum foil, partly unrolled",
    "Plastic wrap": "a roll of clear plastic wrap, partly unrolled",
    "Parchment paper": "a roll of parchment paper, partly unrolled",
    "Zip-top bags": "a few clear zip-top bags, one holding cut vegetables",
    "Coffee filters": "a stack of white paper coffee filters",
    "Hand soap": "a plain white pump bottle of hand soap beside a folded hand towel",
    "Shampoo": "a plain white bottle of shampoo",
    "Toothpaste": "a plain white tube of toothpaste beside a toothbrush",
    "Batteries": "a few AA batteries in plain silver and black, no writing",
    "Light bulbs": "three frosted light bulbs",
    "Matches": "a small pile of wooden matches with red tips",
    "Candles": "two white pillar candles",
    "Dry dog food": "dry dog kibble in a steel dog bowl",
    "Dry cat food": "small dry cat kibble in a small ceramic bowl",
    "Cat litter": "a scoop of grey cat litter granules",
    "Diapers": "a small stack of folded white diapers",
    "Baby wipes": "a plain soft pack of baby wipes with one wipe pulled out",
}

FROZEN_PREFIX = {"frozen"}
HOUSEHOLD = ["Toilet paper", "Paper towels", "Facial tissues", "Paper napkins", "Dish soap", "Dishwasher tablets",
             "Laundry detergent", "Fabric softener", "Bleach", "All-purpose cleaner", "Glass cleaner", "Sponges",
             "Trash bags", "Aluminum foil", "Plastic wrap", "Parchment paper", "Zip-top bags", "Coffee filters",
             "Hand soap", "Shampoo", "Toothpaste", "Batteries", "Light bulbs", "Matches", "Candles", "Dry dog food",
             "Dry cat food", "Cat litter", "Diapers", "Baby wipes"]
EXTRAS = [("Salt", "pantry", "a salt shaker and a small bowl of sea salt"), ("Bottled water", "drinks", "bottles of still water"),
          ("Sparkling water", "drinks", "cans of sparkling water"), ("Beer", "drinks", "bottles of beer, unlabeled"),
          ("Instant noodles", "pantry", "a block of instant ramen noodles"), ("Canned soup", "pantry", "an unlabeled can of soup"),
          ("Bouillon cubes", "pantry", "wrapped bouillon cubes"), ("Kombucha", "drinks", "a glass bottle of kombucha"),
          ("Frozen dumplings", "frozen", "frozen dumplings on a tray"), ("Frozen pizza", "frozen", "a frozen pizza"),
          ("Ice", "frozen", "a bag of ice cubes"), ("Sports drink", "drinks", "a bottle of sports drink"),
          ("Protein bars", "pantry", "protein bars in plain wrappers"), ("Cooking spray", "pantry", "a can of cooking spray"),
          ("Brown sugar", "pantry", "a bowl of brown sugar"), ("Powdered sugar", "pantry", "a bowl of powdered sugar"),
          ("Maple syrup", "pantry", "a glass bottle of maple syrup"), ("Peanut butter", "pantry", "a jar of peanut butter"),
          ("Ground coffee", "drinks", "a bag of ground coffee"), ("Green tea", "drinks", "loose green tea and a few tea bags"),
          # 2026-11-29: common spices that fell back to the mixed-spices picture (Harun: "smoked paprika has wrong image")
          ("Paprika", "pantry", "a small ceramic dish of bright red ground paprika"),
          ("Smoked paprika", "pantry", "a small ceramic dish of deep brick-red smoked paprika powder"),
          ("Turmeric", "pantry", "a small ceramic dish of golden yellow ground turmeric beside a fresh turmeric root"),
          ("Red pepper flakes", "pantry", "a small ceramic dish of crushed red pepper flakes with seeds"),
          ("Ground ginger", "pantry", "a small ceramic dish of pale ground ginger beside a piece of fresh ginger root"),
          ("Bay leaves", "pantry", "a small pile of dried bay leaves"),
          ("Cardamom", "pantry", "a small ceramic dish of green cardamom pods"),
          ("Cloves", "pantry", "a small ceramic dish of whole dried cloves"),
          ("Curry powder", "pantry", "a small ceramic dish of golden curry powder"),
          ("Italian seasoning", "pantry", "a small ceramic dish of dried Italian herb seasoning, oregano, basil and thyme flakes"),
          ("Vanilla beans", "pantry", "three dark vanilla bean pods")]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def describe(p, family):
    name = p["name"]
    if name in OVERRIDE:
        return OVERRIDE[name]
    sub = (p.get("sub") or "").strip()
    base = name.lower()
    if sub and len(sub) <= 30 and not re.search(r"[,;]", sub) and not re.search(r"\b(opened|unopened|refrigerat|after|date|cooked or|commercial\w*|bottle\w*|jar\w*|can|cans|package\w*|boxed|homemade|store|purchased|mix\w*)\b", sub, re.I):
        base = f"{base} ({sub})"
    if family == "frozen":
        if "frozen" not in base:
            base = "frozen " + base
        return base + ", out of its packaging on a small tray, with a light frost"
    if family in ("pantry", "drinks", "deli", "dairy"):
        return contained(name, base)
    return base


def main(fk_path, out_catalog, out_prompts):
    fk = json.load(open(fk_path))
    entries, seen = [], set()
    for p in fk["products"]:
        key = slug(p["name"])
        if key in seen:
            continue
        seen.add(key)
        fam = FAMILY_BY_CAT.get(p["cat"], "pantry")
        entries.append({"key": key, "name": p["name"], "name_es": p.get("name_es"), "keywords": p.get("keywords", []),
                        "family": fam, "foodkeeper_ids": [q["id"] for q in fk["products"] if q["name"] == p["name"]],
                        "subject": describe(p, fam), "source": "foodkeeper"})
    for name, fam, subj in EXTRAS:
        if slug(name) not in seen:
            seen.add(slug(name)); entries.append({"key": slug(name), "name": name, "keywords": [name.lower()], "family": fam, "subject": subj, "source": "extra"})
    for name in HOUSEHOLD:
        if slug(name) not in seen:
            seen.add(slug(name)); entries.append({"key": slug(name), "name": name, "keywords": [name.lower()], "family": "household", "subject": HOUSEHOLD_SUBJECT.get(name, "plain unbranded " + name.lower()), "source": "household"})
    base = ("Unbranded. Any container is completely plain: no label, no printing, no text, no logos. Editorial still-life photography for a premium grocery "
            "catalogue, shot on a full-frame camera with a 100mm lens at f/8, true-to-life colour, real materials with natural "
            "surface texture and small natural imperfections, crisp focus, minimal composition. Not a 3D render, not CGI, not an "
            "illustration, no plastic sheen, no oversaturation, no glow.")
    head = "Studio product photograph of {s}. Single subject centered with generous empty space around it, three-quarter view from slightly above, soft diffused {light} from the upper left, soft natural shadow."
    prompts = []
    for e in entries:
        prompts.append({"key": "cream/" + e["key"], "seed": 11, "prompt": head.format(s=e["subject"], light="daylight") + " Plain seamless matte warm cream background. " + base})
        prompts.append({"key": "tint/" + e["key"], "seed": 11, "prompt": head.format(s=e["subject"], light="light") + f" Plain seamless matte {TINT[e['family']]} background, low key, moody. " + base})
    json.dump({"version": 1, "families": TINT, "items": entries}, open(out_catalog, "w"), indent=1, ensure_ascii=False)
    json.dump(prompts, open(out_prompts, "w"), indent=1)
    from collections import Counter
    print(len(entries), "items,", len(prompts), "pictures;", dict(Counter(e["family"] for e in entries)))


if __name__ == "__main__":
    main(*sys.argv[1:4])
