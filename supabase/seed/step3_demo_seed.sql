-- RESTO Step 3: DEVELOPMENT-ONLY demo seed (1 city, 6 restaurants, 42 opening-hours rows, 24 dishes, 0 media).
--
-- ALL DATA HERE IS FICTIONAL. The restaurants do not exist. Addresses and coordinates are synthetic.
-- Ratings and follower counts are demo values stored only in the *_seed columns (the schema allows them on demo rows only).
-- The city centre (58.386, 24.497) is approximate and NOT verified: Maa-amet verification is still required before Step 15.
-- Restaurant coordinates are synthetic points near that centre and say nothing about any real place.
--
-- Step 4 requirement: the app must show a clear "Demo" label for rows with is_demo = true and must never present the
-- *_seed ratings, review counts and follower counts as real statistics.
--
-- NOT A MIGRATION. Never place this file in supabase/migrations/ and never run it on Production.
-- Run it by hand, on the Development project only, as role postgres (SQL Editor), after supabase/tests/run_tests.sh has passed.
-- It is one DO statement, so it is atomic: any failed check or error leaves the database unchanged.
--
-- Safety, in order, all before the first write:
--   G1 current_user must be postgres.
--   G2 public.app_environment must hold exactly one row and its name must be 'development'.
--   G3 session_replication_role must be 'origin' and the 5 demo guard triggers must be enabled.
--   I1 every existing row matching a Step 3 id, slug or legacy_key must match ALL of them (fixed UUID, slug,
--      legacy_key, is_demo = true, correct parent). Otherwise the whole seed aborts.
--   I2 unexpected dishes, any media, or other restaurants under Step 3 records abort the seed.
--   I4 an existing Step 3 restaurant that is not published, or is archived or suspended, or an archived Step 3 dish,
--      aborts the seed (it never silently restores lifecycle state; run step3_demo_remove.sql first, then the seed).
-- The database itself also refuses demo rows while the marker says 'production' (trigger assert_demo_allowed).
--
-- Idempotent: a second run changes nothing (rows are updated only when their content differs).
-- Never changed on existing rows: id, slug, legacy_key, is_demo, parents, and the lifecycle columns status, published_at,
-- suspended_at and archived_at (a row that is not published and active makes the seed abort, see I4).
-- Cuisines are shared reference data (no is_demo column): missing ones are added, existing ones are reused untouched.

do $seed$
declare
  v_data    jsonb := $json${
  "city": {"id": "3c17a000-0000-4000-8000-000000000001", "slug": "parnu-demo", "name": "Pärnu", "country_code": "EE", "lat": 58.386, "lng": 24.497, "timezone": "Europe/Tallinn", "is_active": true},
  "cuisines": [
    {"id": "3c17a000-0000-4000-8000-000000000301", "slug": "seafood", "name": "Seafood"},
    {"id": "3c17a000-0000-4000-8000-000000000302", "slug": "bakery-cafe", "name": "Bakery & café"},
    {"id": "3c17a000-0000-4000-8000-000000000303", "slug": "estonian", "name": "Estonian"},
    {"id": "3c17a000-0000-4000-8000-000000000304", "slug": "japanese", "name": "Japanese"},
    {"id": "3c17a000-0000-4000-8000-000000000305", "slug": "italian", "name": "Italian"},
    {"id": "3c17a000-0000-4000-8000-000000000306", "slug": "vegetarian", "name": "Vegetarian"}
  ],
  "restaurants": [
    {"id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber", "legacy_key": "step3:demo-tide-and-timber", "name": "Tide & Timber", "tagline": "Baltic seafood cooked over birch wood", "description": "A fictional seafood restaurant serving Baltic fish grilled over birch wood and finished with brown butter and sea buckthorn. Fictional demo venue. Location is synthetic.", "cuisine": "seafood", "default_locale": "en", "address_line": "Demo tänav 1 (fictional address)", "postal_code": null, "lat": 58.3874, "lng": 24.4932, "timezone": "Europe/Tallinn", "price_level": 3, "currency": "EUR", "tags": ["demo", "seafood", "wood-fired"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.6, "review_count_seed": 124, "follower_count_seed": 560},
    {"id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery", "legacy_key": "step3:demo-dune-bakery", "name": "Dune Bakery", "tagline": "Sourdough, buns and good coffee", "description": "A fictional neighbourhood bakery with sourdough, cinnamon-rye knots and carefully pulled coffee. Fictional demo venue. Location is synthetic.", "cuisine": "bakery-cafe", "default_locale": "en", "address_line": "Demo tänav 2 (fictional address)", "postal_code": null, "lat": 58.3841, "lng": 24.5004, "timezone": "Europe/Tallinn", "price_level": 1, "currency": "EUR", "tags": ["demo", "bakery", "coffee"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.5, "review_count_seed": 212, "follower_count_seed": 890},
    {"id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen", "legacy_key": "step3:demo-rye-street-kitchen", "name": "Rye Street Kitchen", "tagline": "Honest Estonian comfort food", "description": "A fictional kitchen cooking classic Estonian comfort food: soups, slow-roasted pork and rye desserts. Fictional demo venue. Location is synthetic.", "cuisine": "estonian", "default_locale": "en", "address_line": "Demo tänav 3 (fictional address)", "postal_code": null, "lat": 58.3868, "lng": 24.5011, "timezone": "Europe/Tallinn", "price_level": 2, "currency": "EUR", "tags": ["demo", "estonian", "comfort-food"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.4, "review_count_seed": 98, "follower_count_seed": 310},
    {"id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern", "legacy_key": "step3:demo-paper-lantern", "name": "Paper Lantern", "tagline": "Japanese home cooking and sushi", "description": "A fictional Japanese restaurant serving home-style curries, small plates and a short nigiri menu. Fictional demo venue. Location is synthetic.", "cuisine": "japanese", "default_locale": "en", "address_line": "Demo tänav 4 (fictional address)", "postal_code": null, "lat": 58.3852, "lng": 24.4958, "timezone": "Europe/Tallinn", "price_level": 3, "currency": "EUR", "tags": ["demo", "japanese", "sushi"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.7, "review_count_seed": 156, "follower_count_seed": 720},
    {"id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works", "legacy_key": "step3:demo-harbour-pizza-works", "name": "Harbour Pizza Works", "tagline": "Slow-fermented dough, wood-fired", "description": "A fictional pizzeria with slow-fermented dough, a wood-fired oven and a short list of classics. Fictional demo venue. Location is synthetic.", "cuisine": "italian", "default_locale": "en", "address_line": "Demo tänav 5 (fictional address)", "postal_code": null, "lat": 58.3889, "lng": 24.4975, "timezone": "Europe/Tallinn", "price_level": 2, "currency": "EUR", "tags": ["demo", "pizza", "family"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.3, "review_count_seed": 187, "follower_count_seed": 640},
    {"id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier", "legacy_key": "step3:demo-green-pier", "name": "Green Pier", "tagline": "Plant-based plates and fresh juices", "description": "A fictional plant-based cafe with seasonal vegetarian plates, bowls and cold-pressed juices. Fictional demo venue. Location is synthetic.", "cuisine": "vegetarian", "default_locale": "en", "address_line": "Demo tänav 6 (fictional address)", "postal_code": null, "lat": 58.3835, "lng": 24.4921, "timezone": "Europe/Tallinn", "price_level": 2, "currency": "EUR", "tags": ["demo", "vegetarian", "vegan-options"], "contact_email": null, "contact_phone": null, "website_url": null, "rating_seed": 4.5, "review_count_seed": 73, "follower_count_seed": 280}
  ],
  "hours": [
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 0, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 1, "opens": null, "closes": null, "is_closed": true},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 2, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 3, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 4, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 5, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000101", "weekday": 6, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 0, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 1, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 2, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 3, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 4, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 5, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000102", "weekday": 6, "opens": "08:00", "closes": "18:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 0, "opens": null, "closes": null, "is_closed": true},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 1, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 2, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 3, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 4, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 5, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000103", "weekday": 6, "opens": "11:00", "closes": "21:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 0, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 1, "opens": null, "closes": null, "is_closed": true},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 2, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 3, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 4, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 5, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000104", "weekday": 6, "opens": "17:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 0, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 1, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 2, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 3, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 4, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 5, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000105", "weekday": 6, "opens": "12:00", "closes": "22:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 0, "opens": "10:00", "closes": "20:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 1, "opens": "10:00", "closes": "20:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 2, "opens": null, "closes": null, "is_closed": true},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 3, "opens": "10:00", "closes": "20:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 4, "opens": "10:00", "closes": "20:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 5, "opens": "10:00", "closes": "20:00", "is_closed": false},
    {"restaurant_id": "3c17a000-0000-4000-8000-000000000106", "weekday": 6, "opens": "10:00", "closes": "20:00", "is_closed": false}
  ],
  "dishes": [
    {"id": "3c17a000-0000-4000-8000-000000000201", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-smoked-herring-on-rye", "legacy_key": "step3:demo-tide-and-timber-smoked-herring-on-rye", "name": "Smoked herring on rye", "description": "Baltic herring smoked over alder, cultured butter and pickled red onion on dark rye.", "menu_category": "Starters", "price": 9.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 0, "rating_seed": 4.5, "review_count_seed": 64},
    {"id": "3c17a000-0000-4000-8000-000000000202", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-pikeperch-with-brown-butter", "legacy_key": "step3:demo-tide-and-timber-pikeperch-with-brown-butter", "name": "Pikeperch with brown butter", "description": "Pan-seared pikeperch, brown butter, dill potatoes and a splash of lemon.", "menu_category": "Mains", "price": 26.0, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 1, "rating_seed": 4.7, "review_count_seed": 88},
    {"id": "3c17a000-0000-4000-8000-000000000203", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-sea-buckthorn-panna-cotta", "legacy_key": "step3:demo-tide-and-timber-sea-buckthorn-panna-cotta", "name": "Sea buckthorn panna cotta", "description": "Vanilla panna cotta with a tart sea buckthorn glaze. Temporarily unavailable.", "menu_category": "Desserts", "price": 8.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": false, "position": 2, "rating_seed": 4.6, "review_count_seed": 41},
    {"id": "3c17a000-0000-4000-8000-000000000204", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-tide-platter-for-two", "legacy_key": "step3:demo-tide-and-timber-tide-platter-for-two", "name": "Tide platter for two", "description": "Hot- and cold-smoked fish, mussels, shrimp and warm rye bread to share.", "menu_category": "Signature", "price": 48.0, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 3, "rating_seed": 4.8, "review_count_seed": 57},
    {"id": "3c17a000-0000-4000-8000-000000000205", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-sourdough-toast-and-jam", "legacy_key": "step3:demo-dune-bakery-sourdough-toast-and-jam", "name": "Sourdough toast and jam", "description": "Thick-cut sourdough, salted butter and house berry jam.", "menu_category": "Starters", "price": 4.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 0, "rating_seed": 4.4, "review_count_seed": 73},
    {"id": "3c17a000-0000-4000-8000-000000000206", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-ham-and-cheese-croissant", "legacy_key": "step3:demo-dune-bakery-ham-and-cheese-croissant", "name": "Ham and cheese croissant", "description": "Buttery croissant filled with smoked ham and aged cheddar.", "menu_category": "Mains", "price": 5.8, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 1, "rating_seed": 4.5, "review_count_seed": 95},
    {"id": "3c17a000-0000-4000-8000-000000000207", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-cinnamon-rye-knot", "legacy_key": "step3:demo-dune-bakery-cinnamon-rye-knot", "name": "Cinnamon-rye knot", "description": "Soft knot of rye dough with cinnamon sugar and a vanilla glaze.", "menu_category": "Desserts", "price": 3.2, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 2, "rating_seed": 4.7, "review_count_seed": 112},
    {"id": "3c17a000-0000-4000-8000-000000000208", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-flat-white", "legacy_key": "step3:demo-dune-bakery-flat-white", "name": "Flat white", "description": "Double espresso with silky steamed milk.", "menu_category": "Drinks", "price": 3.4, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 3, "rating_seed": 4.3, "review_count_seed": 140},
    {"id": "3c17a000-0000-4000-8000-000000000209", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-beetroot-soup", "legacy_key": "step3:demo-rye-street-kitchen-beetroot-soup", "name": "Beetroot soup", "description": "Warm beetroot soup with sour cream, dill and a rye crisp.", "menu_category": "Starters", "price": 6.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 0, "rating_seed": 4.4, "review_count_seed": 52},
    {"id": "3c17a000-0000-4000-8000-000000000210", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-pork-with-sauerkraut-and-barley", "legacy_key": "step3:demo-rye-street-kitchen-pork-with-sauerkraut-and-barley", "name": "Pork with sauerkraut and barley", "description": "Slow-roasted pork shoulder, braised sauerkraut and pearl barley.", "menu_category": "Mains", "price": 14.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 1, "rating_seed": 4.5, "review_count_seed": 77},
    {"id": "3c17a000-0000-4000-8000-000000000211", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-kama-mousse", "legacy_key": "step3:demo-rye-street-kitchen-kama-mousse", "name": "Kama mousse", "description": "Light mousse made with kama flour and sour cream, served with lingonberries.", "menu_category": "Desserts", "price": 6.0, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 2, "rating_seed": 4.6, "review_count_seed": 39},
    {"id": "3c17a000-0000-4000-8000-000000000212", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-rye-kvass-lemonade", "legacy_key": "step3:demo-rye-street-kitchen-rye-kvass-lemonade", "name": "Rye-kvass lemonade", "description": "House rye kvass lightened with lemon and mint.", "menu_category": "Drinks", "price": 3.8, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 3, "rating_seed": 4.2, "review_count_seed": 48},
    {"id": "3c17a000-0000-4000-8000-000000000213", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-edamame", "legacy_key": "step3:demo-paper-lantern-edamame", "name": "Edamame", "description": "Steamed soybeans with flaky sea salt.", "menu_category": "Starters", "price": 5.0, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 0, "rating_seed": 4.3, "review_count_seed": 61},
    {"id": "3c17a000-0000-4000-8000-000000000214", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-chicken-katsu-curry", "legacy_key": "step3:demo-paper-lantern-chicken-katsu-curry", "name": "Chicken katsu curry", "description": "Crisp panko chicken, mild Japanese curry and steamed rice.", "menu_category": "Mains", "price": 15.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 1, "rating_seed": 4.6, "review_count_seed": 83},
    {"id": "3c17a000-0000-4000-8000-000000000215", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-salmon-nigiri-set", "legacy_key": "step3:demo-paper-lantern-salmon-nigiri-set", "name": "Salmon nigiri set", "description": "Eight pieces of salmon nigiri with pickled ginger and wasabi.", "menu_category": "Signature", "price": 21.0, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 2, "rating_seed": 4.8, "review_count_seed": 92},
    {"id": "3c17a000-0000-4000-8000-000000000216", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-matcha-ice-cream", "legacy_key": "step3:demo-paper-lantern-matcha-ice-cream", "name": "Matcha ice cream", "description": "Creamy green tea ice cream with a sesame crisp.", "menu_category": "Desserts", "price": 5.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 3, "rating_seed": 4.5, "review_count_seed": 44},
    {"id": "3c17a000-0000-4000-8000-000000000217", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-garlic-focaccia", "legacy_key": "step3:demo-harbour-pizza-works-garlic-focaccia", "name": "Garlic focaccia", "description": "Rosemary focaccia baked in a hot oven with garlic oil.", "menu_category": "Starters", "price": 5.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 0, "rating_seed": 4.3, "review_count_seed": 58},
    {"id": "3c17a000-0000-4000-8000-000000000218", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-margherita", "legacy_key": "step3:demo-harbour-pizza-works-margherita", "name": "Margherita", "description": "Tomato, mozzarella and basil on slow-fermented dough.", "menu_category": "Mains", "price": 11.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 1, "rating_seed": 4.4, "review_count_seed": 130},
    {"id": "3c17a000-0000-4000-8000-000000000219", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-smoked-ham-and-mushroom-pizza", "legacy_key": "step3:demo-harbour-pizza-works-smoked-ham-and-mushroom-pizza", "name": "Smoked ham and mushroom pizza", "description": "Smoked ham, roasted mushrooms and mozzarella, finished with thyme.", "menu_category": "Signature", "price": 14.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 2, "rating_seed": 4.6, "review_count_seed": 71},
    {"id": "3c17a000-0000-4000-8000-000000000220", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-lemon-sorbet", "legacy_key": "step3:demo-harbour-pizza-works-lemon-sorbet", "name": "Lemon sorbet", "description": "Sharp, refreshing lemon sorbet.", "menu_category": "Desserts", "price": 4.5, "currency": "EUR", "default_locale": "en", "tags": ["demo"], "is_available": true, "position": 3, "rating_seed": 4.2, "review_count_seed": 36},
    {"id": "3c17a000-0000-4000-8000-000000000221", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-roasted-carrot-hummus", "legacy_key": "step3:demo-green-pier-roasted-carrot-hummus", "name": "Roasted carrot hummus", "description": "Hummus with roasted carrot, tahini, seeds and warm flatbread.", "menu_category": "Starters", "price": 7.0, "currency": "EUR", "default_locale": "en", "tags": ["demo", "vegetarian"], "is_available": true, "position": 0, "rating_seed": 4.4, "review_count_seed": 45},
    {"id": "3c17a000-0000-4000-8000-000000000222", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-lentil-and-mushroom-burger", "legacy_key": "step3:demo-green-pier-lentil-and-mushroom-burger", "name": "Lentil and mushroom burger", "description": "Lentil and mushroom patty, pickles and vegan aioli in a toasted bun.", "menu_category": "Mains", "price": 13.0, "currency": "EUR", "default_locale": "en", "tags": ["demo", "vegetarian"], "is_available": true, "position": 1, "rating_seed": 4.5, "review_count_seed": 66},
    {"id": "3c17a000-0000-4000-8000-000000000223", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-chia-berry-pudding", "legacy_key": "step3:demo-green-pier-chia-berry-pudding", "name": "Chia berry pudding", "description": "Chia pudding with oat milk and mixed berries.", "menu_category": "Desserts", "price": 6.2, "currency": "EUR", "default_locale": "en", "tags": ["demo", "vegetarian"], "is_available": true, "position": 2, "rating_seed": 4.3, "review_count_seed": 34},
    {"id": "3c17a000-0000-4000-8000-000000000224", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-cold-pressed-apple-juice", "legacy_key": "step3:demo-green-pier-cold-pressed-apple-juice", "name": "Cold-pressed apple juice", "description": "Fresh apple juice pressed to order.", "menu_category": "Drinks", "price": 4.2, "currency": "EUR", "default_locale": "en", "tags": ["demo", "vegetarian"], "is_available": true, "position": 3, "rating_seed": 4.2, "review_count_seed": 52}
  ]
}$json$::jsonb;
  c_id      uuid  := (v_data #>> '{city,id}')::uuid;
  c_slug    text  := v_data #>> '{city,slug}';
  r_ids     uuid[];
  dish_ids  uuid[];
  env_rows  int;
  env_name  text;
  problem   text;
  n         int;
  w_cu int := 0; w_ci int := 0; w_re int := 0; w_ho int := 0; w_di int := 0;
begin
  -- G1. Only the trusted owner role runs this.
  if current_user <> 'postgres' then
    raise exception 'STEP3 ABORT: run as role postgres (current_user = %)', current_user using errcode = '42501';
  end if;

  -- G2. The environment marker must hold exactly one row, and it must say development.
  select count(*), min(e.name) into env_rows, env_name from public.app_environment e;
  if env_rows <> 1 or env_name is distinct from 'development' then
    raise exception 'STEP3 ABORT: app_environment must hold exactly one row with name = development (rows = %, name = %)',
      env_rows, coalesce(env_name, '(none)') using errcode = '23514';
  end if;

  -- G3. The database guard triggers must be active in this session.
  if current_setting('session_replication_role') <> 'origin' then
    raise exception 'STEP3 ABORT: session_replication_role must be origin (triggers would be bypassed), is %',
      current_setting('session_replication_role') using errcode = '55000';
  end if;
  select count(*) into n
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'O'
    and c.relname || '.' || t.tgname in ('cities.cities_assert_demo', 'restaurants.restaurants_assert_demo',
      'restaurants.restaurants_city_demo', 'dishes.dishes_assert_demo', 'dishes.dishes_demo_consistency');
  if n <> 5 then
    raise exception 'STEP3 ABORT: the 5 demo guard triggers are not all present and enabled (found %)', n using errcode = '55000';
  end if;

  -- Keep other sessions from changing these tables between the checks and the writes.
  lock table public.cities, public.cuisines, public.restaurants, public.restaurant_hours, public.dishes, public.restaurant_media
    in share row exclusive mode;

  select array_agg((x ->> 'id')::uuid) into r_ids    from jsonb_array_elements(v_data -> 'restaurants') x;
  select array_agg((x ->> 'id')::uuid) into dish_ids from jsonb_array_elements(v_data -> 'dishes') x;

  -- I1. Identity checks. Every existing row that matches a Step 3 id, slug or legacy_key must match ALL of them
  --     (and be a demo row under the right parent). Anything else is foreign: abort before any write or delete.
  select string_agg(format('city %s (%s)', c.slug, c.id), ', ') into problem
  from public.cities c
  where (c.id = c_id or c.slug = c_slug)
    and not coalesce(c.id = c_id and c.slug = c_slug and c.is_demo and c.country_code = 'EE', false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on cities: %', problem using errcode = '23505';
  end if;

  select string_agg(format('restaurant %s (%s)', r.slug, r.id), ', ') into problem
  from public.restaurants r
  join jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid, slug text, legacy_key text)
    on r.id = x.id or r.slug = x.slug or r.legacy_key = x.legacy_key
  where not coalesce(r.id = x.id and r.slug = x.slug and r.legacy_key is not distinct from x.legacy_key
                     and r.is_demo and r.city_id = c_id, false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on restaurants: %', problem using errcode = '23505';
  end if;

  select string_agg(format('dish %s (%s)', d.slug, d.id), ', ') into problem
  from public.dishes d
  join jsonb_to_recordset(v_data -> 'dishes') as x(id uuid, restaurant_id uuid, slug text, legacy_key text)
    on d.id = x.id or d.slug = x.slug or d.legacy_key = x.legacy_key
  where not coalesce(d.id = x.id and d.slug = x.slug and d.legacy_key is not distinct from x.legacy_key
                     and d.is_demo and d.restaurant_id = x.restaurant_id, false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on dishes: %', problem using errcode = '23505';
  end if;

  -- I2. Unexpected children or siblings under Step 3 records.
  select string_agg(format('dish %s (%s)', d.slug, d.id), ', ') into problem
  from public.dishes d where d.restaurant_id = any (r_ids) and d.id <> all (dish_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: unexpected dishes under Step 3 restaurants: %', problem using errcode = '23514';
  end if;

  select string_agg(format('media %s', m.id), ', ') into problem
  from public.restaurant_media m where m.restaurant_id = any (r_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: media rows exist under Step 3 restaurants (Step 3 has none): %', problem using errcode = '23514';
  end if;

  select string_agg(format('restaurant %s (%s)', r.slug, r.id), ', ') into problem
  from public.restaurants r where r.city_id = c_id and r.id <> all (r_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: unexpected restaurants in the Step 3 city: %', problem using errcode = '23514';
  end if;

  -- I3. A fixed cuisine id must not already belong to a different cuisine.
  select string_agg(format('cuisine %s (%s)', u.slug, u.id), ', ') into problem
  from public.cuisines u join jsonb_to_recordset(v_data -> 'cuisines') as x(id uuid, slug text, name text) on u.id = x.id
  where u.slug <> x.slug;
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on cuisines: %', problem using errcode = '23505';
  end if;

  -- I4. Existing Step 3 rows must still be in their seeded lifecycle state. The seed never restores or changes it.
  select string_agg(format('restaurant %s (status %s, archived %s, suspended %s, published_at %s)', r.slug, r.status,
           case when r.archived_at is not null then 'yes' else 'no' end, case when r.suspended_at is not null then 'yes' else 'no' end,
           case when r.published_at is not null then 'yes' else 'no' end), ', ') into problem
  from public.restaurants r
  where r.id = any (r_ids)
    and not (r.status = 'published' and r.archived_at is null and r.suspended_at is null and r.published_at is not null);
  if problem is not null then
    raise exception 'STEP3 ABORT: Step 3 restaurants are not published and active: %; run step3_demo_remove.sql first, then the seed', problem
      using errcode = '23514';
  end if;
  select string_agg(format('dish %s (%s)', d.slug, d.id), ', ') into problem
  from public.dishes d where d.id = any (dish_ids) and d.archived_at is not null;
  if problem is not null then
    raise exception 'STEP3 ABORT: Step 3 dishes are archived: %; run step3_demo_remove.sql first, then the seed', problem using errcode = '23514';
  end if;

  -- W1. Cuisines (add the missing ones only; existing ones are reused and never modified).
  insert into public.cuisines (id, slug, name)
  select x.id, x.slug, x.name from jsonb_to_recordset(v_data -> 'cuisines') as x(id uuid, slug text, name text)
  where not exists (select 1 from public.cuisines u where u.slug = x.slug or u.id = x.id);
  get diagnostics n = row_count; w_cu := n;

  -- W2. City.
  insert into public.cities (id, slug, name, country_code, lat, lng, timezone, is_active, is_demo)
  select x.id, x.slug, x.name, x.country_code, x.lat, x.lng, x.timezone, x.is_active, true
  from jsonb_to_record(v_data -> 'city') as x(id uuid, slug text, name text, country_code text, lat numeric, lng numeric, timezone text, is_active boolean)
  where not exists (select 1 from public.cities c where c.id = x.id);
  get diagnostics n = row_count; w_ci := n;
  update public.cities c set name = x.name, country_code = x.country_code, lat = x.lat, lng = x.lng,
         timezone = x.timezone, is_active = x.is_active
  from jsonb_to_record(v_data -> 'city') as x(id uuid, slug text, name text, country_code text, lat numeric, lng numeric, timezone text, is_active boolean)
  where c.id = x.id
    and (c.name, c.country_code::text, c.lat, c.lng, c.timezone, c.is_active)
        is distinct from (x.name, x.country_code, x.lat, x.lng, x.timezone, x.is_active);
  get diagnostics n = row_count; w_ci := w_ci + n;

  -- W3. Restaurants.
  insert into public.restaurants (id, slug, legacy_key, cuisine_id, city_id, name, tagline, description, default_locale, address_line, postal_code, lat, lng, timezone, price_level, currency, tags, contact_email, contact_phone, website_url, rating_seed, review_count_seed, follower_count_seed, status, published_at, is_demo)
  select x.id, x.slug, x.legacy_key, u.id, c_id, x.name, x.tagline, x.description, x.default_locale, x.address_line, x.postal_code, x.lat, x.lng, x.timezone, x.price_level, x.currency, x.tags, x.contact_email, x.contact_phone, x.website_url, x.rating_seed, x.review_count_seed, x.follower_count_seed, 'published', now(), true
  from jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid, slug text, legacy_key text, cuisine text, name text, tagline text, description text, default_locale text, address_line text, postal_code text, lat numeric, lng numeric, timezone text, price_level smallint, currency text, tags text[], contact_email text, contact_phone text, website_url text, rating_seed numeric, review_count_seed int, follower_count_seed int)
  join public.cuisines u on u.slug = x.cuisine
  where not exists (select 1 from public.restaurants r where r.id = x.id);
  get diagnostics n = row_count; w_re := n;
  update public.restaurants r set cuisine_id = u.id,
      name = x.name,
      tagline = x.tagline,
      description = x.description,
      default_locale = x.default_locale,
      address_line = x.address_line,
      postal_code = x.postal_code,
      lat = x.lat,
      lng = x.lng,
      timezone = x.timezone,
      price_level = x.price_level,
      currency = x.currency,
      tags = x.tags,
      contact_email = x.contact_email,
      contact_phone = x.contact_phone,
      website_url = x.website_url,
      rating_seed = x.rating_seed,
      review_count_seed = x.review_count_seed,
      follower_count_seed = x.follower_count_seed
  from jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid, slug text, legacy_key text, cuisine text, name text, tagline text, description text, default_locale text, address_line text, postal_code text, lat numeric, lng numeric, timezone text, price_level smallint, currency text, tags text[], contact_email text, contact_phone text, website_url text, rating_seed numeric, review_count_seed int, follower_count_seed int)
  join public.cuisines u on u.slug = x.cuisine
  where r.id = x.id
    and (r.cuisine_id, r.name, r.tagline, r.description, r.default_locale, r.address_line, r.postal_code, r.lat, r.lng, r.timezone, r.price_level, r.currency, r.tags, r.contact_email, r.contact_phone, r.website_url, r.rating_seed, r.review_count_seed, r.follower_count_seed)
        is distinct from (u.id, x.name, x.tagline, x.description, x.default_locale, x.address_line, x.postal_code, x.lat, x.lng, x.timezone, x.price_level, x.currency, x.tags, x.contact_email, x.contact_phone, x.website_url, x.rating_seed, x.review_count_seed, x.follower_count_seed);
  get diagnostics n = row_count; w_re := w_re + n;

  -- W4. Opening hours (primary key restaurant_id + weekday; only for the Step 3 restaurants verified above).
  insert into public.restaurant_hours (restaurant_id, weekday, opens, closes, is_closed)
  select x.restaurant_id, x.weekday, x.opens, x.closes, x.is_closed
  from jsonb_to_recordset(v_data -> 'hours') as x(restaurant_id uuid, weekday smallint, opens time, closes time, is_closed boolean)
  on conflict (restaurant_id, weekday) do update
    set opens = excluded.opens, closes = excluded.closes, is_closed = excluded.is_closed
    where (restaurant_hours.opens, restaurant_hours.closes, restaurant_hours.is_closed)
          is distinct from (excluded.opens, excluded.closes, excluded.is_closed);
  get diagnostics n = row_count; w_ho := n;

  -- W5. Dishes.
  insert into public.dishes (id, restaurant_id, slug, legacy_key, name, description, menu_category, price, currency, default_locale, tags, is_available, "position", rating_seed, review_count_seed, is_demo)
  select x.id, x.restaurant_id, x.slug, x.legacy_key, x.name, x.description, x.menu_category::public.dish_category, x.price, x.currency, x.default_locale, x.tags, x.is_available, x."position", x.rating_seed, x.review_count_seed, true
  from jsonb_to_recordset(v_data -> 'dishes') as x(id uuid, restaurant_id uuid, slug text, legacy_key text, name text, description text, menu_category text, price numeric, currency text, default_locale text, tags text[], is_available boolean, "position" smallint, rating_seed numeric, review_count_seed int)
  where not exists (select 1 from public.dishes d where d.id = x.id);
  get diagnostics n = row_count; w_di := n;
  update public.dishes d set
      name = x.name,
      description = x.description,
      menu_category = x.menu_category::public.dish_category,
      price = x.price,
      currency = x.currency,
      default_locale = x.default_locale,
      tags = x.tags,
      is_available = x.is_available,
      "position" = x."position",
      rating_seed = x.rating_seed,
      review_count_seed = x.review_count_seed
  from jsonb_to_recordset(v_data -> 'dishes') as x(id uuid, restaurant_id uuid, slug text, legacy_key text, name text, description text, menu_category text, price numeric, currency text, default_locale text, tags text[], is_available boolean, "position" smallint, rating_seed numeric, review_count_seed int)
  where d.id = x.id
    and (d.name, d.description, d.menu_category::text, d.price, d.currency, d.default_locale, d.tags, d.is_available, d."position", d.rating_seed, d.review_count_seed)
        is distinct from (x.name, x.description, x.menu_category, x.price, x.currency, x.default_locale, x.tags, x.is_available, x."position", x.rating_seed, x.review_count_seed);
  get diagnostics n = row_count; w_di := w_di + n;

  -- F. Final self-check. Any mismatch raises and rolls everything back.
  select count(*) into n from public.cities c where c.id = c_id and c.is_demo;
  if n <> 1 then raise exception 'STEP3 ABORT: self-check: expected 1 city, found %', n; end if;
  select count(*) into n from public.restaurants r where r.id = any (r_ids) and r.is_demo and r.city_id = c_id and r.status = 'published' and r.archived_at is null;
  if n <> jsonb_array_length(v_data -> 'restaurants') then raise exception 'STEP3 ABORT: self-check: expected % restaurants, found %', jsonb_array_length(v_data -> 'restaurants'), n; end if;
  select count(*) into n from public.restaurant_hours h where h.restaurant_id = any (r_ids);
  if n <> jsonb_array_length(v_data -> 'hours') then raise exception 'STEP3 ABORT: self-check: expected % hours rows, found %', jsonb_array_length(v_data -> 'hours'), n; end if;
  select count(*) into n from public.dishes d where d.id = any (dish_ids) and d.is_demo and d.archived_at is null;
  if n <> jsonb_array_length(v_data -> 'dishes') then raise exception 'STEP3 ABORT: self-check: expected % dishes, found %', jsonb_array_length(v_data -> 'dishes'), n; end if;

  raise notice 'STEP3 seed OK. Rows written (inserted or updated): cuisines %, city %, restaurants %, hours %, dishes % (all 0 on an unchanged re-run).',
    w_cu, w_ci, w_re, w_ho, w_di;
end
$seed$;
