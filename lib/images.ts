/**
 * Editorial food & interior photography (Unsplash, hotlinked).
 * Swap for Supabase Storage URLs later by changing `photo()` only.
 */
const IDS = {
  interiorWarm: '1517248135467-4c7edcad34c4',
  plateDinner: '1414235077428-338989a2e8c0',
  interiorLounge: '1555396273-367ea4eb4db5',
  plateFine: '1504674900247-0877df9cc836',
  saladBowl: '1512621776951-a57141f2eefd',
  pizza: '1565299624946-b28f40a0ae38',
  bowlPasta: '1540189549336-e6e99c3679fe',
  pancakes: '1567620905732-2d1ec7ab7445',
  flatlayFood: '1482049016688-2d3e1b311543',
  dessertPlate: '1476224203421-9ac39bcb3327',
  steak: '1544025162-d76694265947',
  burgerFries: '1551183053-bf91a1d81141',
  cocktailBar: '1514933651103-005eec06c04b',
  interiorCafe: '1466978913421-dad2ebd01d17',
  interiorBright: '1552566626-52f8b828add9',
  ramenBowl: '1546069901-ba9599a7e63c',
  sushi: '1579871494447-9811cf80d66c',
  tacos: '1565299624946-b28f40a0ae38',
  toast: '1484723091739-30a097e8f929',
  meatBoard: '1600891964092-4316c288032e',
  breakfastSpread: '1529042410759-befb1204b468',
  grainBowl: '1476718406336-bb5a9690ee2a',
  coffee: '1495474472287-4d71bcdd2085',
  cheeseBoard: '1452195100486-9cc805987862',
  seafood: '1498837167922-ddd27525d352',
  soup: '1499028344343-cd173ffc68a9',
  pastry: '1555939594-58d7cb561ad1',
  wineGlass: '1510812431401-41d2bd2722f3',
  charcuterie: '1452195100486-9cc805987862',
  cakeSlice: '1578985545062-69928b1d9587',
  friedChicken: '1562967914-608f82629710',
  noodles: '1504754524776-8f4f37790ca0',
  salmonPlate: '1467003909585-2f8a72700288',
  brunch: '1525351484163-7529414344d8',
  greenBowl: '1512621776951-a57141f2eefd',
  dumplings: '1563379926898-05f4575a45d8',
  seafoodPlatter: '1528735602780-2552fd46c7af',
  tavern: '1473093295043-cdd812d0e601',
  bakeryCounter: '1608039755401-742074f0548d',
  ambientDining: '1432139509613-5c4255815697',
  candleTable: '1606787366850-de6330128bfc',
  wineBar: '1510812431401-41d2bd2722f3',
  vegetarian: '1606787366850-de6330128bfc',
  tartine: '1574071318508-1cdbab80d002',
  ceviche: '1606787366850-de6330128bfc',
  glassBar: '1589302168068-964664d93dc0',
  pastaHands: '1621996346565-e3dbc646d9a9',
  chefPlating: '1579871494447-9811cf80d66c',
  ramenSteam: '1569718212165-3a8278d5f624',
} as const;

export type PhotoKey = keyof typeof IDS;

/** Returns a sized Unsplash URL for a photo key. */
export function photo(key: PhotoKey, width = 1200): string {
  return `https://images.unsplash.com/photo-${IDS[key]}?auto=format&fit=crop&w=${width}&q=80`;
}
