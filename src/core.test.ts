import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import { buildListUrl, collectRestaurants, fetchSwiggyJson, getCityLocation, matchesLocality, toRecord } from './core.js';
import { normalizeInput } from './input.js';

test('aliases use the same coordinates and unknown cities fail before a request', () => {
  assert.deepEqual(getCityLocation('Bengaluru'), getCityLocation('Bangalore'));
  assert.deepEqual(getCityLocation(' New-Delhi '), getCityLocation('Delhi'));
  assert.deepEqual(getCityLocation('Bombay'), getCityLocation('Mumbai'));
  assert.throws(() => getCityLocation('constructor'), /Unsupported/);
  assert.throws(() => getCityLocation('typo'), /Unsupported/);
  assert.match(buildListUrl('Bangalore', 'next', 'RATING'), /offset=next/);
});
test('records disclose city-center context and preserve unknown availability', () => {
  const row = toRecord({ id: '1', name: 'Cafe', costForTwo: '₹1,200 for two', sla: { slaString: '20-30 mins' } }, { cuisines: [] }, 'Bangalore', null, 1);
  assert.equal(row.priceForTwo, 1200);
  assert.equal(row.currency, 'INR');
  assert.equal(row.openClosedStatus, null);
  assert.equal(row.pureVeg, null);
  assert.equal(row.deliveryTimeText, '20-30 mins');
  assert.equal(row.locationMethod, 'city_center');
  assert.equal(row.searchCoordinates.latitude, 12.9715987);
});
test('explicit false availability is not lost', () => {
  const row = toRecord({ id: '1', name: 'Cafe', isOpen: false, veg: false }, { cuisines: [] }, 'Mumbai', null, 1);
  assert.equal(row.openClosedStatus, false);
  assert.equal(row.pureVeg, false);
});
test('candidate deduplication and locality matching', () => {
  const rows: any[] = [];
  collectRestaurants({ cards: [{ info: { id: '1', name: 'Cafe', locality: 'HSR Layout' } }, { info: { id: '1', name: 'Cafe' } }] }, rows, new Set());
  assert.equal(rows.length, 1);
  assert.equal(matchesLocality(rows[0], 'hsr'), true);
  assert.equal(matchesLocality(rows[0], 'Whitefield'), false);
});
test('reject invalid direct API inputs rather than silently producing empty data', () => {
  for (const maxResults of [NaN, 1.5, -1, 0]) assert.throws(() => normalizeInput({ cities: [], maxResults }));
  assert.throws(() => normalizeInput({ cities: [4] } as any));
  assert.throws(() => normalizeInput({ cities: [], sortBy: 'wrong' } as any));
});
test('nested cards preserve matching Swiggy links and exclude promotions, foreign links and broken IDs', () => {
  const rows: any[] = [];
  const card = (id: string, link: string) => ({ info: { id, name: 'Cafe', cuisines: [null, 'Bakery'] }, cta: { link } });
  collectRestaurants({ cards: [{ card: { card: { gridElements: { infoWithStyle: { restaurants: [
    { info: { id: '1', name: 'Deals' } },
    card('2', '/city/mumbai/cafe-rest2?utm=bad'),
    card('3', 'https://other.example/city/mumbai/cafe-rest3'),
    card('4', '/city/mumbai/cafe-rest44'),
    card('bad', '/city/mumbai/cafe-restbad'),
  ] } } } } }] }, rows, new Set());
  assert.deepEqual(rows.map((item) => item.id), ['2', '3', '4']);
  assert.deepEqual(rows[0].cuisines, ['Bakery']);
  assert.equal(toRecord(rows[0], { cuisines: [] }, 'Mumbai', null, 1).restaurantUrl, 'https://www.swiggy.com/city/mumbai/cafe-rest2');
  assert.equal(rows[1].listingUrl, undefined);
  assert.equal(rows[2].listingUrl, undefined);
});

test('retry incomplete responses once and reject invalid listing shapes immediately', async () => {
  const original = getGlobalDispatcher();
  const agent = new MockAgent();
  agent.disableNetConnect();
  setGlobalDispatcher(agent);
  try {
    const pool = agent.get('https://www.swiggy.com');
    pool.intercept({ path: '/fixture' }).reply(200, 'not-json');
    pool.intercept({ path: '/fixture' }).reply(200, { data: { cards: [] } });
    assert.deepEqual(await fetchSwiggyJson('https://www.swiggy.com/fixture'), { data: { cards: [] } });
    pool.intercept({ path: '/bad' }).reply(200, {});
    await assert.rejects(fetchSwiggyJson('https://www.swiggy.com/bad'), /recognizable/);
    pool.intercept({ path: '/oversized' }).reply(200, 'X'.repeat(6 * 1024 * 1024 + 1));
    await assert.rejects(fetchSwiggyJson('https://www.swiggy.com/oversized'), /6 MiB/);
    await assert.rejects(fetchSwiggyJson('https://www.swiggy.com/late', undefined, 1), /time limit/);
    await assert.rejects(fetchSwiggyJson('https://www.swiggy.com/no-proxy', { newUrl: () => undefined }), /proxy/);
    agent.assertNoPendingInterceptors();
  } finally {
    setGlobalDispatcher(original);
    await agent.close();
  }
});
