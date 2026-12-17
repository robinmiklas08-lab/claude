import { photo } from '@/lib/images';
import type {
  City,
  Dish,
  LoyaltyCard,
  OpeningHours,
  Post,
  RedeemableReward,
  Restaurant,
  Review,
  RewardTransaction,
  User,
  Weekday,
} from '@/lib/types';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function week(open: string, close: string, closed: Weekday[] = []): OpeningHours {
  const hours: OpeningHours = {};
  for (let d = 0; d <= 6; d++) {
    hours[d] = closed.includes(d as Weekday) ? null : [open, close];
  }
  return hours;
}

/* ------------------------------------------------------------------ */
/* Cities                                                              */
/* ------------------------------------------------------------------ */

export const CITIES: City[] = [
  {
    slug: 'tallinn',
    name: 'Tallinn',
    country: 'Estonia',
    lat: 59.437,
    lng: 24.7536,
    bounds: { north: 59.462, south: 59.412, east: 24.79, west: 24.71 },
  },
  {
    slug: 'helsinki',
    name: 'Helsinki',
    country: 'Finland',
    lat: 60.1699,
    lng: 24.9384,
    bounds: { north: 60.185, south: 60.155, east: 24.97, west: 24.9 },
  },
  {
    slug: 'riga',
    name: 'Riga',
    country: 'Latvia',
    lat: 56.9496,
    lng: 24.1052,
    bounds: { north: 56.965, south: 56.935, east: 24.13, west: 24.08 },
  },
  {
    slug: 'lisbon',
    name: 'Lisbon',
    country: 'Portugal',
    lat: 38.7223,
    lng: -9.1393,
    bounds: { north: 38.73, south: 38.706, east: -9.13, west: -9.16 },
  },
];

/* ------------------------------------------------------------------ */
/* Restaurants                                                         */
/* ------------------------------------------------------------------ */

export const RESTAURANTS: Restaurant[] = [
  {
    id: 'r-hall-hearth',
    slug: 'hall-and-hearth',
    name: 'Hall & Hearth',
    tagline: 'Modern Nordic over open fire',
    description:
      'A former tram depot turned candlelit dining room. The kitchen cooks almost everything over birch and juniper, with a seasonal menu that changes every six weeks.',
    cuisine: 'Modern Nordic',
    citySlug: 'tallinn',
    address: 'Telliskivi 60a, 10412 Tallinn',
    lat: 59.4411,
    lng: 24.7412,
    priceLevel: 3,
    rating: 4.8,
    reviewCount: 412,
    followerCount: 9120,
    cover: photo('interiorWarm'),
    gallery: [photo('plateDinner'), photo('steak'), photo('candleTable')],
    hours: week('12:00', '22:00', [1]),
    tags: ['Fire-cooked', 'Tasting menu', 'Wine pairing'],
    loyalty: { rewardLabel: 'Free dessert', stampsForReward: 8 },
  },
  {
    id: 'r-salt-rye',
    slug: 'salt-and-rye',
    name: 'Salt & Rye',
    tagline: 'Sourdough, slow coffee, quiet mornings',
    description:
      'Bakery counter by day, all-day brunch room by weekend. Everything rises for at least 36 hours before it reaches the table.',
    cuisine: 'Bakery & Brunch',
    citySlug: 'tallinn',
    address: 'Pärnu mnt 22, 10141 Tallinn',
    lat: 59.4349,
    lng: 24.7503,
    priceLevel: 2,
    rating: 4.6,
    reviewCount: 287,
    followerCount: 5410,
    cover: photo('interiorCafe'),
    gallery: [photo('breakfastSpread'), photo('toast'), photo('bakeryCounter')],
    hours: week('08:00', '17:00'),
    tags: ['Sourdough', 'Brunch', 'Specialty coffee'],
    loyalty: { rewardLabel: 'Free loaf of the week', stampsForReward: 6 },
  },
  {
    id: 'r-marlow-room',
    slug: 'the-marlow-room',
    name: 'The Marlow Room',
    tagline: 'Small plates, sharper cocktails',
    description:
      'Speakeasy-style bar tucked behind a bookshop. Small plates arrive as the bartenders finish the second round, and the menu leans on preserved and fermented flavours.',
    cuisine: 'Cocktails & Small Plates',
    citySlug: 'tallinn',
    address: 'Vene 12, 10123 Tallinn',
    lat: 59.4402,
    lng: 24.7463,
    priceLevel: 3,
    rating: 4.5,
    reviewCount: 198,
    followerCount: 4020,
    cover: photo('cocktailBar'),
    gallery: [photo('glassBar'), photo('charcuterie'), photo('wineGlass')],
    hours: week('16:00', '01:00', [1]),
    tags: ['Cocktails', 'Late night', 'Natural wine'],
    loyalty: { rewardLabel: 'Signature cocktail', stampsForReward: 5 },
  },
  {
    id: 'r-olive-lane',
    slug: 'olive-lane',
    name: 'Olive Lane',
    tagline: 'Mediterranean, shared and unhurried',
    description:
      'Family-run Mediterranean kitchen with a long communal table at the back. Grilled octopus, handmade pasta and the best bread basket in the old town.',
    cuisine: 'Mediterranean',
    citySlug: 'tallinn',
    address: 'Harju 8, 10130 Tallinn',
    lat: 59.4378,
    lng: 24.7466,
    priceLevel: 2,
    rating: 4.4,
    reviewCount: 340,
    followerCount: 3880,
    cover: photo('interiorBright'),
    gallery: [photo('pastaHands'), photo('pizza'), photo('cheeseBoard')],
    hours: week('11:30', '23:00'),
    tags: ['Family-run', 'Sharing plates', 'Terrace'],
    loyalty: { rewardLabel: 'Free pasta', stampsForReward: 7 },
  },
  {
    id: 'r-ilmatar',
    slug: 'ilmatar',
    name: 'Ilmatar',
    tagline: 'Finnish seafood, cold sea, warm room',
    description:
      'A harbour-side restaurant serving the Baltic catch of the day with pickles, rye and dill butter. The wine list is short and very honest.',
    cuisine: 'Finnish Seafood',
    citySlug: 'helsinki',
    address: 'Katajanokanlaituri 3, 00160 Helsinki',
    lat: 60.1666,
    lng: 24.9555,
    priceLevel: 4,
    rating: 4.9,
    reviewCount: 521,
    followerCount: 12400,
    cover: photo('seafoodPlatter'),
    gallery: [photo('seafood'), photo('salmonPlate'), photo('interiorLounge')],
    hours: week('17:00', '23:00', [1]),
    tags: ['Seafood', 'Harbour view', 'Chef’s table'],
    loyalty: { rewardLabel: 'Smoked salmon starter', stampsForReward: 10 },
  },
  {
    id: 'r-pohja-ramen',
    slug: 'pohja-ramen-house',
    name: 'Pohja Ramen House',
    tagline: 'Slow broth, late nights',
    description:
      'Twelve-hour pork and kombu broth, hand-pulled noodles and a counter that seats eleven. Expect a queue on Friday.',
    cuisine: 'Japanese Ramen',
    citySlug: 'helsinki',
    address: 'Hämeentie 45, 00530 Helsinki',
    lat: 60.1822,
    lng: 24.9387,
    priceLevel: 2,
    rating: 4.7,
    reviewCount: 265,
    followerCount: 7650,
    cover: photo('ramenBowl'),
    gallery: [photo('ramenSteam'), photo('noodles'), photo('dumplings')],
    hours: week('12:00', '23:00'),
    tags: ['Ramen', 'Counter seats', 'Late'],
    loyalty: { rewardLabel: 'Free gyoza', stampsForReward: 6 },
  },
  {
    id: 'r-kaja',
    slug: 'kaja-kitchen',
    name: 'Kaja Kitchen',
    tagline: 'Latvian produce, rewritten',
    description:
      'Market-driven kitchen where grandmother recipes meet fermentation and open fire. Half the produce comes from farms within two hours of Riga.',
    cuisine: 'Latvian Modern',
    citySlug: 'riga',
    address: 'Kalnciema iela 14, Riga LV-1046',
    lat: 56.9446,
    lng: 24.1197,
    priceLevel: 2,
    rating: 4.6,
    reviewCount: 230,
    followerCount: 4680,
    cover: photo('interiorCafe'),
    gallery: [photo('saladBowl'), photo('grainBowl'), photo('meatBoard')],
    hours: week('11:00', '21:30', [0]),
    tags: ['Local produce', 'Fermented', 'Vegetarian friendly'],
    loyalty: { rewardLabel: 'Homemade kvass', stampsForReward: 5 },
  },
  {
    id: 'r-ember-oak',
    slug: 'ember-and-oak',
    name: 'Ember & Oak',
    tagline: 'Dry-aged beef, honest prices',
    description:
      'Grill-first steakhouse with a wood-fired hearth at the centre of the room. Dry-aged for 45 days in-house, served with bone marrow butter.',
    cuisine: 'Steakhouse',
    citySlug: 'riga',
    address: 'Brīvības iela 88, Riga LV-1001',
    lat: 56.9529,
    lng: 24.1131,
    priceLevel: 3,
    rating: 4.5,
    reviewCount: 310,
    followerCount: 6100,
    cover: photo('steak'),
    gallery: [photo('meatBoard'), photo('burgerFries'), photo('interiorLounge')],
    hours: week('16:00', '23:30'),
    tags: ['Steak', 'Dry-aged', 'Wine list'],
    loyalty: { rewardLabel: 'Bone marrow starter', stampsForReward: 8 },
  },
  {
    id: 'r-casa-brisa',
    slug: 'casa-brisa',
    name: 'Casa Brisa',
    tagline: 'Portuguese tavern, grandmother hands',
    description:
      'Azulejo walls, chalkboard specials and grilled sardines in season. The bacalhau has been on the menu since the place opened in 1978.',
    cuisine: 'Portuguese',
    citySlug: 'lisbon',
    address: 'Rua da Madalena 45, 1100-319 Lisboa',
    lat: 38.7107,
    lng: -9.1361,
    priceLevel: 2,
    rating: 4.7,
    reviewCount: 402,
    followerCount: 8330,
    cover: photo('tavern'),
    gallery: [photo('seafoodPlatter'), photo('friedChicken'), photo('wineBar')],
    hours: week('12:00', '23:30', [1]),
    tags: ['Traditional', 'Seafood', 'Live fado Fridays'],
    loyalty: { rewardLabel: 'Pastel de nata', stampsForReward: 6 },
  },
  {
    id: 'r-rua-dourada',
    slug: 'rua-dourada',
    name: 'Rua Dourada',
    tagline: 'Plant-led bowls, big flavour',
    description:
      'Bright counter-service bowl bar with a plant-led menu, house pickles and a rotating grain of the week. Most of the menu is vegan.',
    cuisine: 'Plant-based',
    citySlug: 'lisbon',
    address: 'Rua Dourada 17, 1150-037 Lisboa',
    lat: 38.7199,
    lng: -9.1459,
    priceLevel: 2,
    rating: 4.3,
    reviewCount: 143,
    followerCount: 2980,
    cover: photo('grainBowl'),
    gallery: [photo('greenBowl'), photo('tacos'), photo('dessertPlate')],
    hours: week('10:30', '21:00'),
    tags: ['Vegan', 'Bowls', 'Quick lunch'],
    loyalty: { rewardLabel: 'Free bowl', stampsForReward: 8 },
  },
];

/* ------------------------------------------------------------------ */
/* Dishes                                                              */
/* ------------------------------------------------------------------ */

export const DISHES: Dish[] = [
  // Hall & Hearth
  { id: 'd-hh-birch-lamb', restaurantId: 'r-hall-hearth', name: 'Birch-smoked lamb loin', category: 'Mains', description: 'Lamb loin on birch embers, fermented swede, sea buckthorn jus.', price: 32, rating: 4.9, reviewCount: 188, image: photo('steak'), tags: ['Signature', 'Fire'], customerPhotos: [photo('plateFine'), photo('candleTable')] },
  { id: 'd-hh-rye-bread', restaurantId: 'r-hall-hearth', name: 'Rye & whipped butter', category: 'Starters', description: 'Warm rye baked in the hearth, cultured butter with pine salt.', price: 7, rating: 4.7, reviewCount: 240, image: photo('toast'), tags: ['Shareable'], customerPhotos: [photo('breakfastSpread')] },
  { id: 'd-hh-burnt-carrot', restaurantId: 'r-hall-hearth', name: 'Burnt carrot & sorrel', category: 'Starters', description: 'Whole carrot charred over juniper, sorrel oil, toasted seed crumb.', price: 14, rating: 4.6, reviewCount: 96, image: photo('saladBowl'), tags: ['Vegetarian'], customerPhotos: [photo('greenBowl')] },
  { id: 'd-hh-sea-buckthorn', restaurantId: 'r-hall-hearth', name: 'Sea buckthorn cream', category: 'Desserts', description: 'Chilled cream, oat crumble, birch syrup.', price: 9, rating: 4.8, reviewCount: 131, image: photo('dessertPlate'), tags: ['Dessert'], customerPhotos: [photo('cakeSlice')] },

  // Salt & Rye
  { id: 'd-sr-eggs-rye', restaurantId: 'r-salt-rye', name: 'Soft eggs on rye', category: 'Mains', description: 'Two soft eggs on a slice of 36-hour rye, herbs, chilli oil.', price: 11, rating: 4.7, reviewCount: 174, image: photo('breakfastSpread'), tags: ['Brunch'], customerPhotos: [photo('toast'), photo('brunch')] },
  { id: 'd-sr-cardamom-bun', restaurantId: 'r-salt-rye', name: 'Cardamom bun', category: 'Desserts', description: 'Laminated dough, cardamom sugar, pearl sugar crust.', price: 4, rating: 4.9, reviewCount: 311, image: photo('pastry'), tags: ['Bakery'], customerPhotos: [photo('pastry')] },
  { id: 'd-sr-flat-white', restaurantId: 'r-salt-rye', name: 'Flat white', category: 'Drinks', description: 'Single origin espresso, micro-foam, oat or whole milk.', price: 3.6, rating: 4.5, reviewCount: 209, image: photo('coffee'), tags: ['Coffee'], customerPhotos: [photo('coffee')] },
  { id: 'd-sr-pancakes', restaurantId: 'r-salt-rye', name: 'Buttermilk pancakes', category: 'Mains', description: 'Stacked pancakes, wild blueberry compote, whipped sour cream.', price: 10, rating: 4.6, reviewCount: 122, image: photo('pancakes'), tags: ['Weekend'], customerPhotos: [photo('pancakes')] },

  // The Marlow Room
  { id: 'd-mr-fermented-negroni', restaurantId: 'r-marlow-room', name: 'Fermented-tomato Negroni', category: 'Signature', description: 'Gin, vermouth, tomato water fermented for two weeks.', price: 13, rating: 4.7, reviewCount: 143, image: photo('cocktailBar'), tags: ['Cocktail'], customerPhotos: [photo('glassBar')] },
  { id: 'd-mr-charcuterie', restaurantId: 'r-marlow-room', name: 'House charcuterie', category: 'Starters', description: 'Three cured meats, pickles, mustard seed bread.', price: 16, rating: 4.4, reviewCount: 88, image: photo('charcuterie'), tags: ['Sharing'], customerPhotos: [photo('charcuterie')] },
  { id: 'd-mr-smoked-eel', restaurantId: 'r-marlow-room', name: 'Smoked eel on toast', category: 'Starters', description: 'Cold-smoked eel, horseradish cream, cucumber ribbons.', price: 12, rating: 4.5, reviewCount: 67, image: photo('toast'), tags: ['Small plate'], customerPhotos: [photo('toast')] },

  // Olive Lane
  { id: 'd-ol-octopus', restaurantId: 'r-olive-lane', name: 'Charred octopus', category: 'Starters', description: 'Grilled octopus, potato, smoked paprika, lemon.', price: 18, rating: 4.6, reviewCount: 201, image: photo('seafood'), tags: ['Grill'], customerPhotos: [photo('seafood')] },
  { id: 'd-ol-cacio', restaurantId: 'r-olive-lane', name: 'Cacio e pepe', category: 'Mains', description: 'Hand-cut tonnarelli, pecorino, black pepper, butter.', price: 15, rating: 4.7, reviewCount: 233, image: photo('pastaHands'), tags: ['Pasta'], customerPhotos: [photo('bowlPasta'), photo('pastaHands')] },
  { id: 'd-ol-margherita', restaurantId: 'r-olive-lane', name: 'Margherita', category: 'Mains', description: 'Wood-fired, San Marzano, buffalo mozzarella, basil.', price: 13, rating: 4.4, reviewCount: 180, image: photo('pizza'), tags: ['Pizza'], customerPhotos: [photo('pizza')] },
  { id: 'd-ol-tiramisu', restaurantId: 'r-olive-lane', name: 'Tiramisu', category: 'Desserts', description: 'Espresso-soaked savoiardi, mascarpone, cocoa.', price: 8, rating: 4.5, reviewCount: 146, image: photo('cakeSlice'), tags: ['Dessert'], customerPhotos: [photo('cakeSlice')] },

  // Ilmatar
  { id: 'd-il-salmon', restaurantId: 'r-ilmatar', name: 'Cold-smoked salmon', category: 'Starters', description: 'Salmon cured with dill and birch, rye crisp, dill butter.', price: 22, rating: 4.9, reviewCount: 267, image: photo('salmonPlate'), tags: ['Signature'], customerPhotos: [photo('salmonPlate'), photo('plateFine')] },
  { id: 'd-il-whitefish', restaurantId: 'r-ilmatar', name: 'Baltic whitefish', category: 'Mains', description: 'Pan-roasted whitefish, fennel cream, samphire.', price: 34, rating: 4.8, reviewCount: 158, image: photo('plateFine'), tags: ['Catch of the day'], customerPhotos: [photo('plateFine')] },
  { id: 'd-il-fish-soup', restaurantId: 'r-ilmatar', name: 'Harbour fish soup', category: 'Starters', description: 'Clear broth, mussels, saffron, potato.', price: 17, rating: 4.7, reviewCount: 119, image: photo('soup'), tags: ['Warm'], customerPhotos: [photo('soup')] },

  // Pohja Ramen House
  { id: 'd-pr-tonkotsu', restaurantId: 'r-pohja-ramen', name: 'Tonkotsu ramen', category: 'Mains', description: 'Twelve-hour pork broth, chashu, marinated egg, nori.', price: 15, rating: 4.8, reviewCount: 298, image: photo('ramenBowl'), tags: ['Signature'], customerPhotos: [photo('ramenSteam'), photo('ramenBowl')] },
  { id: 'd-pr-gyoza', restaurantId: 'r-pohja-ramen', name: 'Pan-fried gyoza', category: 'Starters', description: 'Six dumplings, crispy base, black vinegar.', price: 8, rating: 4.6, reviewCount: 175, image: photo('dumplings'), tags: ['Crispy'], customerPhotos: [photo('dumplings')] },
  { id: 'd-pr-miso', restaurantId: 'r-pohja-ramen', name: 'Miso butter corn ramen', category: 'Mains', description: 'Vegetarian miso broth, roasted corn, butter, scallion.', price: 14, rating: 4.5, reviewCount: 94, image: photo('noodles'), tags: ['Vegetarian'], customerPhotos: [photo('noodles')] },

  // Kaja Kitchen
  { id: 'd-kk-beet', restaurantId: 'r-kaja', name: 'Fermented beet salad', category: 'Starters', description: 'Roasted beets, kefir cream, dill, toasted rye crumb.', price: 9, rating: 4.6, reviewCount: 102, image: photo('saladBowl'), tags: ['Vegetarian'], customerPhotos: [photo('greenBowl')] },
  { id: 'd-kk-pork-cheeks', restaurantId: 'r-kaja', name: 'Slow pork cheeks', category: 'Mains', description: 'Braised pork cheeks, barley, pickled cabbage, caraway.', price: 19, rating: 4.7, reviewCount: 129, image: photo('meatBoard'), tags: ['Slow cooked'], customerPhotos: [photo('meatBoard')] },
  { id: 'd-kk-kvass', restaurantId: 'r-kaja', name: 'House kvass', category: 'Drinks', description: 'Rye bread kvass with mint, lightly carbonated.', price: 4, rating: 4.4, reviewCount: 76, image: photo('wineGlass'), tags: ['Non-alcoholic'], customerPhotos: [photo('wineGlass')] },

  // Ember & Oak
  { id: 'd-eo-ribeye', restaurantId: 'r-ember-oak', name: 'Dry-aged ribeye 350g', category: 'Signature', description: '45-day dry-aged, wood-fired, bone marrow butter.', price: 46, rating: 4.8, reviewCount: 204, image: photo('steak'), tags: ['Signature', 'Dry-aged'], customerPhotos: [photo('steak'), photo('meatBoard')] },
  { id: 'd-eo-fries', restaurantId: 'r-ember-oak', name: 'Triple-cooked fries', category: 'Starters', description: 'Beef fat fried, rosemary salt, garlic aioli.', price: 6, rating: 4.6, reviewCount: 188, image: photo('burgerFries'), tags: ['Side'], customerPhotos: [photo('burgerFries')] },
  { id: 'd-eo-cheesecake', restaurantId: 'r-ember-oak', name: 'Burnt basque cheesecake', category: 'Desserts', description: 'Caramelised top, cream centre, wild honey.', price: 9, rating: 4.7, reviewCount: 140, image: photo('cakeSlice'), tags: ['Dessert'], customerPhotos: [photo('cakeSlice')] },

  // Casa Brisa
  { id: 'd-cb-bacalhau', restaurantId: 'r-casa-brisa', name: 'Bacalhau à Brás', category: 'Mains', description: 'Shredded salt cod, egg, straw potatoes, olives.', price: 16, rating: 4.8, reviewCount: 276, image: photo('plateDinner'), tags: ['Classic'], customerPhotos: [photo('plateDinner'), photo('tavern')] },
  { id: 'd-cb-sardines', restaurantId: 'r-casa-brisa', name: 'Grilled sardines', category: 'Starters', description: 'Charcoal-grilled sardines, roasted peppers, sea salt.', price: 11, rating: 4.7, reviewCount: 201, image: photo('seafood'), tags: ['Seasonal'], customerPhotos: [photo('seafood')] },
  { id: 'd-cb-pastel', restaurantId: 'r-casa-brisa', name: 'Pastel de nata', category: 'Desserts', description: 'Warm custard tart, cinnamon, the flaky kind.', price: 2.5, rating: 4.9, reviewCount: 340, image: photo('pastry'), tags: ['Dessert'], customerPhotos: [photo('pastry')] },

  // Rua Dourada
  { id: 'd-rd-harvest-bowl', restaurantId: 'r-rua-dourada', name: 'Harvest grain bowl', category: 'Mains', description: 'Farro, roast squash, tahini, pickled onion, seeds.', price: 11, rating: 4.4, reviewCount: 92, image: photo('grainBowl'), tags: ['Vegan'], customerPhotos: [photo('grainBowl')] },
  { id: 'd-rd-tacos', restaurantId: 'r-rua-dourada', name: 'Jackfruit tacos', category: 'Mains', description: 'Smoky jackfruit, lime slaw, charred corn tortillas.', price: 9, rating: 4.2, reviewCount: 61, image: photo('tacos'), tags: ['Vegan'], customerPhotos: [photo('tacos')] },
  { id: 'd-rd-cacao-bowl', restaurantId: 'r-rua-dourada', name: 'Cacao & banana bowl', category: 'Desserts', description: 'Cold cacao base, banana, granola, cacao nibs.', price: 7, rating: 4.5, reviewCount: 55, image: photo('dessertPlate'), tags: ['Vegan', 'Sweet'], customerPhotos: [photo('dessertPlate')] },
];

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

export const CURRENT_USER_ID = 'u-you';

export const USERS: User[] = [
  { id: 'u-you', handle: 'kai.eats', name: 'Kai Lepp', city: 'Tallinn', bio: 'Bread snob. Ranks ramen by broth clarity. Always hungry before 7pm.', reviewCount: 34, photoCount: 58, followerCount: 212, followingCount: 84, hue: 28 },
  { id: 'u-liis', handle: 'liis.bites', name: 'Liis Varik', city: 'Tallinn', bio: 'Brunch critic, part-time pastry tourist.', reviewCount: 120, photoCount: 310, followerCount: 4820, followingCount: 301, hue: 340 },
  { id: 'u-jonas', handle: 'jonas.plates', name: 'Jonas Berg', city: 'Helsinki', bio: 'Seafood first, questions later.', reviewCount: 88, photoCount: 146, followerCount: 2210, followingCount: 190, hue: 200 },
  { id: 'u-amara', handle: 'amara.tastes', name: 'Amara Okafor', city: 'Lisbon', bio: 'Plant-based, not plant-only. Taking notes on every bowl.', reviewCount: 61, photoCount: 97, followerCount: 1840, followingCount: 220, hue: 150 },
  { id: 'u-sofia', handle: 'sofia.lisboa', name: 'Sofia Mendes', city: 'Lisbon', bio: 'Tavern regular since childhood. Pastel de nata is a food group.', reviewCount: 203, photoCount: 420, followerCount: 9610, followingCount: 140, hue: 20 },
  { id: 'u-elias', handle: 'elias.riga', name: 'Elias Strand', city: 'Riga', bio: 'Steak, wine and the occasional fermented thing.', reviewCount: 45, photoCount: 62, followerCount: 730, followingCount: 411, hue: 260 },
];

/* ------------------------------------------------------------------ */
/* Reviews                                                             */
/* ------------------------------------------------------------------ */

export const REVIEWS: Review[] = [
  { id: 'rv-1', authorId: 'u-liis', target: { type: 'restaurant', id: 'r-hall-hearth' }, rating: 5, text: 'The lamb is the reason I will book again. Service read the room perfectly and the bread alone is worth the trip.', createdAt: '2026-12-08', photos: [photo('plateDinner')] },
  { id: 'rv-2', authorId: 'u-jonas', target: { type: 'dish', id: 'd-il-salmon' }, rating: 5, text: 'Cured exactly right. The dill butter on the rye crisp was perfect.', createdAt: '2026-12-05', photos: [photo('salmonPlate')] },
  { id: 'rv-3', authorId: 'u-sofia', target: { type: 'dish', id: 'd-cb-bacalhau' }, rating: 5, text: 'My grandmother would approve. Crisp straw potatoes and a generous hand with the cod.', createdAt: '2026-12-02', photos: [] },
  { id: 'rv-4', authorId: 'u-you', target: { type: 'restaurant', id: 'r-salt-rye' }, rating: 4, text: 'Queue at 10am is real but worth it. The cardamom bun sold out by eleven.', createdAt: '2026-11-29', photos: [photo('pastry')] },
  { id: 'rv-5', authorId: 'u-amara', target: { type: 'restaurant', id: 'r-rua-dourada' }, rating: 4, text: 'Solid vegan menu that doesn’t feel like a compromise. The tacos could use more heat.', createdAt: '2026-11-27', photos: [photo('tacos')] },
  { id: 'rv-6', authorId: 'u-elias', target: { type: 'dish', id: 'd-eo-ribeye' }, rating: 5, text: 'Marrow butter melted into the crust. Ordered a second bowl of fries to be safe.', createdAt: '2026-11-22', photos: [photo('steak')] },
  { id: 'rv-7', authorId: 'u-liis', target: { type: 'dish', id: 'd-sr-cardamom-bun' }, rating: 5, text: 'Pearl sugar crust, soft middle. Perfect with a flat white.', createdAt: '2026-11-18', photos: [photo('pastry')] },
  { id: 'rv-8', authorId: 'u-jonas', target: { type: 'restaurant', id: 'r-pohja-ramen' }, rating: 5, text: 'Broth so clean you can see the bottom of the bowl. Queue was 40 minutes, worth it.', createdAt: '2026-11-15', photos: [photo('ramenBowl')] },
];

/* ------------------------------------------------------------------ */
/* Posts (mixed restaurant + customer feed)                            */
/* ------------------------------------------------------------------ */

export const POSTS: Post[] = [
  { id: 'p-1', kind: 'restaurant', authorKind: 'restaurant', authorId: 'r-hall-hearth', image: photo('plateDinner', 1000), caption: 'Winter menu is live. Birch-smoked lamb, sea buckthorn, and the rye that started all of this.', createdAt: '2026-12-15', restaurantId: 'r-hall-hearth', dishIds: ['d-hh-birch-lamb', 'd-hh-rye-bread'], likes: 642, comments: [{ id: 'c1', authorName: 'liis.bites', text: 'Booking for Saturday!' }, { id: 'c2', authorName: 'kai.eats', text: 'The rye is non-negotiable.' }] },
  { id: 'p-2', kind: 'customer', authorKind: 'user', authorId: 'u-liis', image: photo('pastry', 1000), caption: 'Cardamom bun at 9:02, gone by 9:20. Nobody warned me.', createdAt: '2026-12-14', restaurantId: 'r-salt-rye', dishIds: ['d-sr-cardamom-bun'], likes: 418, comments: [{ id: 'c3', authorName: 'elias.riga', text: 'Get there earlier.' }] },
  { id: 'p-3', kind: 'customer', authorKind: 'user', authorId: 'u-jonas', image: photo('salmonPlate', 1000), caption: 'Cold-smoked salmon at Ilmatar. I have no notes except “more”.', createdAt: '2026-12-13', restaurantId: 'r-ilmatar', dishIds: ['d-il-salmon'], likes: 891, comments: [] },
  { id: 'p-4', kind: 'restaurant', authorKind: 'restaurant', authorId: 'r-casa-brisa', image: photo('tavern', 1000), caption: 'Fado Friday is back. Doors at 9, bacalhau until we run out.', createdAt: '2026-12-12', restaurantId: 'r-casa-brisa', dishIds: ['d-cb-bacalhau', 'd-cb-pastel'], likes: 1204, comments: [{ id: 'c4', authorName: 'sofia.lisboa', text: 'Saving you a seat by the window.' }] },
  { id: 'p-5', kind: 'customer', authorKind: 'user', authorId: 'u-amara', image: photo('grainBowl', 1000), caption: 'Harvest bowl, extra pickles. Rua Dourada keeps getting it right.', createdAt: '2026-12-11', restaurantId: 'r-rua-dourada', dishIds: ['d-rd-harvest-bowl'], likes: 233, comments: [] },
  { id: 'p-6', kind: 'customer', authorKind: 'user', authorId: 'u-elias', image: photo('steak', 1000), caption: 'Ribeye, 45 days, and the marrow butter that ruins every other steak.', createdAt: '2026-12-10', restaurantId: 'r-ember-oak', dishIds: ['d-eo-ribeye'], likes: 527, comments: [{ id: 'c5', authorName: 'kai.eats', text: 'Riga is winning this week.' }] },
  { id: 'p-7', kind: 'restaurant', authorKind: 'restaurant', authorId: 'r-pohja-ramen', image: photo('ramenBowl', 1000), caption: 'Twelve hours of broth, one bowl at a time. Counter seats open tonight.', createdAt: '2026-12-09', restaurantId: 'r-pohja-ramen', dishIds: ['d-pr-tonkotsu', 'd-pr-gyoza'], likes: 760, comments: [] },
  { id: 'p-8', kind: 'customer', authorKind: 'user', authorId: 'u-sofia', image: photo('plateDinner', 1000), caption: 'Sunday lunch, the same table since I was seven.', createdAt: '2026-12-08', restaurantId: 'r-casa-brisa', dishIds: ['d-cb-sardines', 'd-cb-pastel'], likes: 1532, comments: [{ id: 'c6', authorName: 'amara.tastes', text: 'This is the dream.' }] },
  { id: 'p-9', kind: 'restaurant', authorKind: 'restaurant', authorId: 'r-olive-lane', image: photo('pizza', 1000), caption: 'Wood-fired Margherita, ready when you are. Terrace is open until the first frost.', createdAt: '2026-12-07', restaurantId: 'r-olive-lane', dishIds: ['d-ol-margherita'], likes: 311, comments: [] },
  { id: 'p-10', kind: 'customer', authorKind: 'user', authorId: 'u-you', image: photo('breakfastSpread', 1000), caption: 'Soft eggs on rye at Salt & Rye. Quiet Tuesday, best kind.', createdAt: '2026-12-06', restaurantId: 'r-salt-rye', dishIds: ['d-sr-eggs-rye', 'd-sr-flat-white'], likes: 96, comments: [{ id: 'c7', authorName: 'liis.bites', text: 'Your eggs always look better than mine.' }] },
  { id: 'p-11', kind: 'restaurant', authorKind: 'restaurant', authorId: 'r-ilmatar', image: photo('seafoodPlatter', 1000), caption: 'The harbour is quiet tonight. Fish soup is on until the pot runs dry.', createdAt: '2026-12-05', restaurantId: 'r-ilmatar', dishIds: ['d-il-fish-soup'], likes: 402, comments: [] },
  { id: 'p-12', kind: 'customer', authorKind: 'user', authorId: 'u-liis', image: photo('cocktailBar', 1000), caption: 'Fermented-tomato Negroni after a long week. Tastes like a risk I’d take again.', createdAt: '2026-12-04', restaurantId: 'r-marlow-room', dishIds: ['d-mr-fermented-negroni'], likes: 188, comments: [] },
];

/** Accounts/restaurants that the current user follows. */
export const INITIAL_FOLLOWING_USERS = ['u-liis', 'u-sofia', 'u-jonas'];
export const INITIAL_FOLLOWING_RESTAURANTS = ['r-hall-hearth', 'r-casa-brisa', 'r-ilmatar'];
export const INITIAL_SAVED_RESTAURANTS = ['r-salt-rye', 'r-marlow-room'];
export const INITIAL_SAVED_DISHES = ['d-il-salmon', 'd-cb-pastel'];

/* ------------------------------------------------------------------ */
/* Rewards                                                             */
/* ------------------------------------------------------------------ */

export const INITIAL_POINTS = 1240;

export const INITIAL_TRANSACTIONS: RewardTransaction[] = [
  { id: 't-1', createdAt: '2026-12-14', label: 'Review: Hall & Hearth', points: 50, restaurantId: 'r-hall-hearth' },
  { id: 't-2', createdAt: '2026-12-12', label: 'Visit check-in: Casa Brisa', points: 120, restaurantId: 'r-casa-brisa' },
  { id: 't-3', createdAt: '2026-12-10', label: 'Photo published: Ilmatar', points: 30, restaurantId: 'r-ilmatar' },
  { id: 't-4', createdAt: '2026-12-08', label: 'Redeemed: Free dessert', points: -400, restaurantId: 'r-hall-hearth' },
  { id: 't-5', createdAt: '2026-12-05', label: 'Visit check-in: Salt & Rye', points: 80, restaurantId: 'r-salt-rye' },
  { id: 't-6', createdAt: '2026-11-30', label: 'Welcome bonus', points: 500 },
  { id: 't-7', createdAt: '2026-11-28', label: 'Dish rating: Ribeye', points: 20, restaurantId: 'r-ember-oak' },
  { id: 't-8', createdAt: '2026-11-20', label: 'Redeemed: Espresso', points: -150, restaurantId: 'r-salt-rye' },
];

export const INITIAL_LOYALTY: LoyaltyCard[] = [
  { restaurantId: 'r-hall-hearth', stamps: 5 },
  { restaurantId: 'r-salt-rye', stamps: 4 },
  { restaurantId: 'r-casa-brisa', stamps: 6 },
  { restaurantId: 'r-ilmatar', stamps: 2 },
];

export const REDEEMABLE_REWARDS: RedeemableReward[] = [
  { id: 'rw-1', restaurantId: 'r-salt-rye', title: 'Free flat white', description: 'Any espresso drink, one per visit.', cost: 150 },
  { id: 'rw-2', restaurantId: 'r-hall-hearth', title: 'Sea buckthorn cream', description: 'Dessert for two, shared at the table.', cost: 400 },
  { id: 'rw-3', restaurantId: 'r-casa-brisa', title: 'Pastel de nata', description: 'Two tarts with a glass of port.', cost: 250 },
  { id: 'rw-4', restaurantId: 'r-ember-oak', title: 'Bone marrow starter', description: 'Valid on any weekday lunch.', cost: 350 },
  { id: 'rw-5', restaurantId: 'r-pohja-ramen', title: 'Free gyoza', description: 'Six pieces, pan-fried to order.', cost: 180 },
];
