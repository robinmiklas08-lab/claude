/**
 * Fictional catalogue served by the stub. Every row carries demo SEED values (rating_seed, review_count_seed,
 * follower_count_seed) as a trap: the app must never select them, so they must never reach a page.
 * Like the real API, the stub only returns the columns a request selects.
 */
const SEED_TRAP = { rating_seed: 4.9, review_count_seed: 312, follower_count_seed: 1500 };

const HOURS_OPEN = [{ weekday: 0, opens: '00:00:00', closes: '23:59:00', is_closed: false }].concat(
  [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '00:00:00', closes: '23:59:00', is_closed: false })),
);
const HOURS_CLOSED = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: null, closes: null, is_closed: true }));

const rid = (n) => `3c17a000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
const did = (n) => `3c17a000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;

const city = (slug, name, lat, lng) => ({
  slug, name, country_code: 'EE', lat, lng,
  bounds_north: null, bounds_south: null, bounds_east: null, bounds_west: null, is_demo: true,
});

function restaurant(n, slug, name, cuisine, citySlug, lat, lng, price, hours, extra = {}) {
  return {
    id: rid(n), slug, name, tagline: `${cuisine} (fictional)`, description: 'Fictional venue for tests.',
    address_line: 'Demo street 1 (fictional address)', lat, lng, timezone: 'Europe/Tallinn',
    price_level: price, tags: ['demo'], rating_avg: null, review_count: 0, follower_count: 0, is_demo: true,
    ...SEED_TRAP,
    cuisine: { name: cuisine }, city: { slug: citySlug }, hours,
    ...extra,
  };
}

function dish(n, restaurantNumber, slug, name, category, price, extra = {}) {
  return {
    id: did(n), restaurant_id: rid(restaurantNumber), slug, name, description: 'Fictional dish for tests.',
    menu_category: category, price, tags: ['demo'], is_available: true, position: n,
    rating_avg: null, review_count: 0, is_demo: true,
    rating_seed: 4.9, review_count_seed: 312,
    ...extra,
  };
}

/** Fresh copy per call so tests can mutate it safely. */
export function createData() {
  return {
    cities: [city('parnu-demo', 'Pärnu (demo)', 58.386, 24.497), city('tallinn-demo', 'Tallinn (demo)', 59.437, 24.754)],
    restaurants: [
      restaurant(1, 'demo-tide-and-timber', 'Tide & Timber', 'Seafood', 'parnu-demo', 58.3874, 24.4932, 3, HOURS_OPEN),
      restaurant(2, 'demo-birch-and-barley', 'Birch & Barley', 'Nordic', 'parnu-demo', 58.3851, 24.4999, 2, HOURS_OPEN),
      restaurant(3, 'demo-salt-and-ember', 'Salt & Ember', 'Grill', 'parnu-demo', 58.3889, 24.4921, 4, HOURS_CLOSED),
      // rating_avg is set but there are no reviews: it must still read as "unrated".
      restaurant(4, 'demo-quiet-harbour', 'Quiet Harbour', 'Seafood', 'parnu-demo', 58.3862, 24.5011, 2, HOURS_OPEN, { rating_avg: 4.8, review_count: 0 }),
      restaurant(5, 'demo-old-town-pasta', 'Old Town Pasta', 'Italian', 'tallinn-demo', 59.4372, 24.7459, 2, HOURS_OPEN),
      restaurant(6, 'demo-harju-kitchen', 'Harju Kitchen', 'Nordic', 'tallinn-demo', 59.4355, 24.7512, 3, HOURS_OPEN),
    ],
    dishes: [
      dish(1, 1, 'demo-birch-grilled-perch', 'Birch-grilled perch', 'Mains', 24.5),
      dish(2, 1, 'demo-smoked-pike', 'Smoked pike', 'Mains', 19, { is_available: false }),
      dish(3, 2, 'demo-barley-risotto', 'Barley risotto', 'Mains', 16),
      dish(4, 3, 'demo-ember-ribeye', 'Ember ribeye', 'Mains', 38),
      dish(5, 4, 'demo-harbour-chowder', 'Harbour chowder', 'Starters', 9),
      dish(6, 5, 'demo-cacio-e-pepe', 'Cacio e pepe', 'Mains', 14),
      dish(7, 6, 'demo-rye-pancakes', 'Rye pancakes', 'Desserts', 8),
    ],
    restaurant_hours: [],
    cuisines: [],
  };
}

/** Real-looking statistics for one restaurant and one dish, switched on with /__control?rated=1. */
export function applyRatings(data) {
  const r = data.restaurants.find((x) => x.slug === 'demo-tide-and-timber');
  r.rating_avg = 4.6; r.review_count = 12;
  const d = data.dishes.find((x) => x.slug === 'demo-birch-grilled-perch');
  d.rating_avg = 4.4; d.review_count = 5;
}
