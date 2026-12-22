import { expect, test } from '@playwright/test';
import { createSupabaseRepository, LIST_LIMIT, SupabaseQueryError } from '@/lib/data/supabase-repository';
import { DISH_SELECT, RESTAURANT_SELECT } from '@/lib/data/supabase-columns';
import { createPublicFetch, createSupabasePublicClient, PUBLIC_REVALIDATE_SECONDS } from '@/lib/supabase/public';
import { SupabaseMapError } from '@/lib/data/supabase-mappers';
import { RESTAURANTS } from '@/lib/data/seed';
import { repo } from '@/lib/repository';
import { cityRow, dishRow, DISH_ID, RESTAURANT_ID, restaurantRow } from './fixtures';
import { startStub, STUB_ANON_KEY, type RecordedRequest, type StubResponse } from './stub-postgrest';

type Answer = (req: RecordedRequest) => StubResponse;

async function withStub<T>(answer: Answer, run: (ctx: { url: string; requests: RecordedRequest[]; repository: ReturnType<typeof createSupabaseRepository> }) => Promise<T>): Promise<T> {
  const stub = await startStub(answer);
  try {
    const client = createSupabasePublicClient({ url: stub.url, anonKey: STUB_ANON_KEY });
    return await run({ url: stub.url, requests: stub.requests, repository: createSupabaseRepository(() => client) });
  } finally {
    await stub.close();
  }
}

const table = (req: RecordedRequest) => req.pathname.replace('/rest/v1/', '');
const byTable = (data: Record<string, unknown[]>): Answer => (req) => ({ body: data[table(req)] ?? [] });

test.describe('Supabase repository (loopback stub, no real project)', () => {
  test('lists restaurants with explicit columns, stable ordering and a limit', async () => {
    await withStub(byTable({ restaurants: [restaurantRow()] }), async ({ repository, requests }) => {
      const list = await repository.listRestaurants();
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ name: 'Tide & Timber', rating: 0, reviewCount: 0, followerCount: 0, cover: null });
      expect(requests).toHaveLength(1);
      const [req] = requests;
      expect(req.method).toBe('GET');
      expect(req.pathname).toBe('/rest/v1/restaurants');
      expect(req.query.get('select')).toBe(RESTAURANT_SELECT);
      expect(req.query.get('select')).not.toContain('*');
      expect(req.query.get('select')).not.toMatch(/seed/);
      expect(req.query.get('order')).toBe('name.asc,id.asc');
      expect(req.query.get('limit')).toBe(String(LIST_LIMIT));
    });
  });

  test('lists cities and dishes; dishes never request seed columns', async () => {
    await withStub(byTable({ cities: [cityRow()], dishes: [dishRow(), dishRow({ id: 'x', slug: 'b', is_available: false })] }), async ({ repository, requests }) => {
      expect((await repository.listCities())[0]).toMatchObject({ slug: 'parnu-demo', isDemo: true });
      const dishes = await repository.listDishes();
      expect(dishes.map((d) => d.isAvailable)).toEqual([true, false]);
      const dishReq = requests.find((r) => table(r) === 'dishes');
      expect(dishReq?.query.get('select')).toBe(DISH_SELECT);
      expect(dishReq?.query.get('select')).not.toMatch(/\*|seed/);
      expect(requests.every((r) => !(r.query.get('select') ?? '').includes('*'))).toBe(true);
    });
  });

  test('every request carries only the anon key and goes to /rest/v1 reads', async () => {
    await withStub(byTable({ cities: [cityRow()], restaurants: [], dishes: [] }), async ({ repository, requests }) => {
      await repository.listCities();
      await repository.listRestaurants();
      await repository.listDishes();
      expect(requests).toHaveLength(3);
      for (const r of requests) {
        expect(r.method).toBe('GET');
        expect(r.pathname.startsWith('/rest/v1/')).toBe(true);
        expect(r.headers.apikey).toBe(STUB_ANON_KEY);
        expect(r.headers.authorization).toBe(`Bearer ${STUB_ANON_KEY}`);
        expect(r.headers.cookie).toBeUndefined();
      }
    });
  });

  test('single lookups use eq filters and limit 1; a missing row is undefined', async () => {
    await withStub(byTable({ restaurants: [restaurantRow()], dishes: [] }), async ({ repository, requests }) => {
      expect((await repository.getRestaurantBySlug('demo-tide-and-timber'))?.id).toBe(RESTAURANT_ID);
      expect((await repository.getRestaurantById(RESTAURANT_ID))?.slug).toBe('demo-tide-and-timber');
      expect(await repository.getDish(DISH_ID)).toBeUndefined();
      expect(requests.map((r) => [table(r), r.query.get('slug') ?? r.query.get('id'), r.query.get('limit')])).toEqual([
        ['restaurants', 'eq.demo-tide-and-timber', '1'],
        ['restaurants', `eq.${RESTAURANT_ID}`, '1'],
        ['dishes', `eq.${DISH_ID}`, '1'],
      ]);
    });
  });

  test('getDish accepts a slug as well as an id', async () => {
    await withStub(byTable({ dishes: [dishRow()] }), async ({ repository, requests }) => {
      expect((await repository.getDish('demo-birch-grilled-perch'))?.slug).toBe('demo-birch-grilled-perch');
      expect(requests[0].query.get('slug')).toBe('eq.demo-birch-grilled-perch');
      expect(requests[0].query.get('id')).toBeNull();
    });
  });

  test('malformed identifiers return undefined / [] without any request', async () => {
    await withStub(byTable({}), async ({ repository, requests }) => {
      expect(await repository.getRestaurantBySlug("x'; drop table restaurants;--")).toBeUndefined();
      expect(await repository.getRestaurantBySlug('Has Capitals')).toBeUndefined();
      expect(await repository.getRestaurantById('not-a-uuid')).toBeUndefined();
      expect(await repository.getDish('a/b')).toBeUndefined();
      expect(await repository.getCity('A B')).toBeUndefined();
      expect(await repository.listDishesForRestaurant('not-a-uuid')).toEqual([]);
      expect(requests).toHaveLength(0);
    });
  });

  test('a failing query throws (never an empty result, never demo data)', async () => {
    await withStub(() => ({ status: 500, body: { code: 'XX000', message: 'boom' } }), async ({ repository }) => {
      await expect(repository.listRestaurants()).rejects.toBeInstanceOf(SupabaseQueryError);
      await expect(repository.listDishes()).rejects.toThrow(/dishes failed/);
      await expect(repository.getRestaurantBySlug('demo-tide-and-timber')).rejects.toBeInstanceOf(SupabaseQueryError);
    });
    await withStub(() => ({ status: 401, body: { code: 'PGRST301', message: 'JWT invalid' } }), async ({ repository }) => {
      await expect(repository.listCities()).rejects.toThrow(/cities failed \(PGRST301\)/);
    });
  });

  test('a response that is not a list, or a row that does not match the schema, throws', async () => {
    await withStub(() => ({ body: { not: 'a list' } }), async ({ repository }) => {
      await expect(repository.listRestaurants()).rejects.toBeInstanceOf(SupabaseQueryError);
    });
    await withStub(byTable({ restaurants: [restaurantRow({ price_level: 7 })] }), async ({ repository }) => {
      await expect(repository.listRestaurants()).rejects.toBeInstanceOf(SupabaseMapError);
    });
  });

  test('a list that reaches the row limit throws instead of silently truncating', async () => {
    const many = Array.from({ length: LIST_LIMIT }, (_, i) => dishRow({ id: String(i), slug: `d-${i}` }));
    await withStub(byTable({ dishes: many }), async ({ repository }) => {
      await expect(repository.listDishes()).rejects.toThrow(/row limit/);
    });
    await withStub(byTable({ dishes: many.slice(0, LIST_LIMIT - 1) }), async ({ repository }) => {
      expect(await repository.listDishes()).toHaveLength(LIST_LIMIT - 1);
    });
  });

  test('unsupported reads are empty, and createReview rejects, without touching the network', async () => {
    await withStub(byTable({}), async ({ repository, requests }) => {
      expect(await repository.listUsers()).toEqual([]);
      expect(await repository.getUser('u1')).toBeUndefined();
      expect(await repository.listReviews()).toEqual([]);
      expect(await repository.listReviewsFor('dish', 'd')).toEqual([]);
      expect(await repository.listReviewsByAuthor('u1')).toEqual([]);
      expect(await repository.listPosts()).toEqual([]);
      expect(await repository.listPostsForRestaurant('r')).toEqual([]);
      expect(await repository.listRewardTransactions()).toEqual([]);
      expect(await repository.listLoyaltyCards()).toEqual([]);
      expect(await repository.listRedeemableRewards()).toEqual([]);
      await expect(repository.createReview({ id: 'x', authorId: 'u', target: { type: 'dish', id: 'd' }, rating: 5, text: '', createdAt: '2026-01-01', photos: [] })).rejects.toThrow(/not available/);
      expect(requests).toHaveLength(0);
    });
  });
});

test.describe('public client fetch wrapper', () => {
  test('adds the 60-second revalidate hint and leaves headers and method alone', async () => {
    const seen: RequestInit[] = [];
    const wrapped = createPublicFetch(async (_input, init) => { seen.push(init ?? {}); return new Response('[]'); });
    await wrapped('http://127.0.0.1:1/x', { method: 'GET', headers: { apikey: 'k' } });
    expect(PUBLIC_REVALIDATE_SECONDS).toBe(60);
    expect(seen[0]).toMatchObject({ method: 'GET', headers: { apikey: 'k' } });
    expect((seen[0] as { next?: unknown }).next).toEqual({ revalidate: 60 });
  });
});

test.describe('repo dispatcher (lib/repository.ts)', () => {
  test.describe.configure({ mode: 'serial' });
  const KEYS = ['RESTO_DATA_SOURCE', 'RESTO_ENVIRONMENT', 'RESTO_SUPABASE_PRODUCTION_ENABLED', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] as const;
  const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};
  test.beforeEach(() => { for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
  test.afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

  test('demo is the default and never touches the network', async () => {
    const list = await repo.listRestaurants();
    expect(list).toBe(RESTAURANTS);
    expect((await repo.getRestaurantBySlug(RESTAURANTS[0].slug))?.id).toBe(RESTAURANTS[0].id);
    expect((await repo.listUsers()).length).toBeGreaterThan(0);
  });

  test('RESTO_DATA_SOURCE=supabase without development/production approval stays on demo', async () => {
    process.env.RESTO_DATA_SOURCE = 'supabase';
    expect(await repo.listRestaurants()).toBe(RESTAURANTS);
  });

  test('supabase mode reads from the configured project, not from demo data', async () => {
    await withStub(byTable({ restaurants: [restaurantRow()] }), async ({ url, requests }) => {
      process.env.RESTO_DATA_SOURCE = 'supabase';
      process.env.RESTO_ENVIRONMENT = 'development';
      process.env.NEXT_PUBLIC_SUPABASE_URL = url;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = STUB_ANON_KEY;
      const list = await repo.listRestaurants();
      expect(list.map((r) => r.slug)).toEqual(['demo-tide-and-timber']);
      expect(requests).toHaveLength(1);
      expect(await repo.listUsers()).toEqual([]);
    });
  });

  test('supabase mode with a failing backend or missing settings throws instead of falling back to demo', async () => {
    process.env.RESTO_DATA_SOURCE = 'supabase';
    process.env.RESTO_ENVIRONMENT = 'development';
    await expect(repo.listRestaurants()).rejects.toThrow(/Supabase is not configured/);
    await withStub(() => ({ status: 503, body: { message: 'down' } }), async ({ url }) => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = url;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = STUB_ANON_KEY;
      await expect(repo.listRestaurants()).rejects.toBeInstanceOf(SupabaseQueryError);
    });
  });
});
