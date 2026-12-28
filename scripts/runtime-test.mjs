import assert from 'node:assert/strict';
import { Actor } from 'apify';
import { readFileSync } from 'node:fs';
import { MockAgent, setGlobalDispatcher } from 'undici';
import { buildListUrl } from '../dist/core.js';

const agent = new MockAgent();
const manifest = JSON.parse(readFileSync(new URL('../.actor/actor.json', import.meta.url), 'utf8'));
const schema = JSON.parse(readFileSync(new URL('../INPUT_SCHEMA.json', import.meta.url), 'utf8'));
const starter = Object.fromEntries(Object.entries(schema.properties).map(([key, field]) => [key, field.prefill ?? field.default]));
assert.deepEqual(JSON.parse(manifest.exampleRunInput.body), starter);
assert.deepEqual(starter.cuisines, []);
assert.deepEqual(starter.localities, []);
assert.equal(manifest.defaultRunOptions.memoryMbytes, 256);
assert.equal(manifest.minMemoryMbytes, 256);
assert.equal(manifest.pricingInfo.pricingPerEvent.actorChargeEvents['restaurant-scraped'].eventPriceUsd, 0.003);
assert.equal(manifest.pricingInfo.pricingPerEvent.actorChargeEvents['apify-actor-start'].eventPriceUsd, 0.00005);
agent.disableNetConnect();
setGlobalDispatcher(agent);
const pool = agent.get('https://www.swiggy.com');
const path = (offset) => { const u = new URL(buildListUrl('Bangalore', offset, 'RELEVANCE')); return u.pathname + u.search; };
const cards = [
  { info: { id: '1', name: 'Pizza A', locality: 'HSR', cuisines: ['Pizza'] } },
  { info: { id: '2', name: 'Pizza B', locality: 'Whitefield', cuisines: ['Pizza'] } },
];
const first = (items = cards, nextOffset) => ({ data: { cards: items, pageOffset: { nextOffset } } });
const base = { cities: ['Bangalore'], cuisines: [], maxResults: 10, proxyConfiguration: { useApifyProxy: false } };
const receipt = { chargedCount: 1, eventChargeLimitReached: false };
let tests = 0;
Actor.main = async (fn) => fn();
async function check({ input = {}, responses = [], capped = false, paid = true, push, error, expected, saves = 0, proxy } = {}) {
  const rows = [];
  let summary, status;
  for (const [offset, code, body] of responses) pool.intercept({ path: path(offset) }).reply(code, body);
  Actor.getInput = async () => ({ ...base, ...input });
  Actor.createProxyConfiguration = proxy ?? (async () => undefined);
  Actor.getChargingManager = () => ({
    isPayPerEvent: paid,
    isEventChargeLimitReached: (event) => { assert.equal(event, 'restaurant-scraped'); return capped; },
  });
  Actor.pushData = async (row, event) => {
    assert.equal(event, 'restaurant-scraped');
    rows.push(row);
    return push ? push(row) : receipt;
  };
  Actor.setValue = async (key, value) => { assert.equal(key, 'OUTPUT'); summary = value; };
  Actor.setStatusMessage = async (message) => { status = message; };
  const execution = import('../dist/main.js?scenario=' + (++tests));
  if (error) await assert.rejects(execution, error);
  else await execution;
  agent.assertNoPendingInterceptors();
  assert.equal(rows.length, saves);
  assert.equal(new Set(rows.map((row) => row.restaurantId)).size, rows.length);
  if (expected) {
    assert.equal(summary.outcome, expected);
    assert.equal(status, summary.message);
    assert.equal(summary.savedCount, saves);
  }
  return { rows, summary };
}

try {
  const noPizza = Array.from({ length: 26 }, (_, i) => ({ info: { id: String(100 + i), name: 'Cafe ' + i, cuisines: ['South Indian'] } }));
  const starterCheck = await check({
    input: { ...starter, proxyConfiguration: base.proxyConfiguration },
    responses: [[null, 200, first(noPizza, 'next')]], saves: 1, expected: 'limit_reached',
  });
  assert.equal(starterCheck.rows[0].restaurantId, '100');
  assert.equal(starterCheck.rows[0].searchCuisine, null);
  const filtered = await check({
    input: { cuisines: ['pizza'], maxResults: 1 },
    responses: [[null, 200, first(noPizza, 'next')], ['next', 200, first(noPizza, 'next')]],
    expected: 'no_matches',
  });
  assert.equal(filtered.summary.candidatesChecked, 26);
  assert.equal(filtered.summary.partial, true);
  assert.deepEqual(filtered.summary.stopReasons, ['repeated_page']);
  const matching = await check({
    input: { cuisines: ['pizza'], maxResults: 1 },
    responses: [[null, 200, first([...noPizza, ...cards])]], saves: 1, expected: 'limit_reached',
  });
  assert.equal(matching.rows[0].restaurantName, 'Pizza A');
  assert.equal(matching.rows[0].searchCuisine, 'pizza');
  const repeated = await check({
    input: { cities: ['Bangalore', 'Bengaluru'], localities: ['HSR', 'Whitefield'] },
    responses: [[null, 200, first(cards, 'next')], ['next', 200, first(cards, 'more')]],
    saves: 2, expected: 'partial',
  });
  assert.deepEqual(repeated.rows.map((row) => row.searchLocality), ['HSR', 'Whitefield']);
  assert.equal(repeated.summary.pagesFetched, 2);
  assert.equal(repeated.summary.candidatesChecked, 2);
  assert.deepEqual(repeated.summary.stopReasons, ['repeated_page']);
  for (const input of [{ localities: ['Other area'] }, { cuisines: ['Sushi'] }]) {
    const { summary } = await check({ input, responses: [[null, 200, first()]], expected: 'no_matches' });
    assert.equal(summary.candidatesChecked, 2);
    assert.equal(summary.partial, false);
    assert.equal(summary.requestedLimitReached, false);
  }
  for (const [code, body, reason] of [
    [403, 'denied', 'http_403'], [429, 'limited', 'http_429'], [302, '', 'http_302'],
    [200, '<html>blocked</html>', 'unexpected_html'], [200, first([]), 'invalid_listing'],
    [200, { ...first(), statusCode: 1 }, 'source_error'],
    [200, first([{ info: { name: 'Sale', id: 42 } }]), 'invalid_listing'],
  ]) {
    const { summary } = await check({ responses: [[null, code, body]], expected: 'source_error', error: /Bangalore, page 1/ });
    assert.deepEqual(summary.failedPage, { city: 'Bangalore', page: 1, reason });
  }
  const later = await check({
    responses: [[null, 200, first(cards, 'more')], ['more', 503, 'down'], ['more', 503, 'down']],
    saves: 2, expected: 'partial',
  });
  assert.equal(later.summary.failedPage.reason, 'http_503');
  assert.equal(later.summary.partial, true);
  assert.equal(later.summary.requestedLimitReached, false);
  await check({ responses: [[null, 502, 'gateway'], [null, 200, first()]], saves: 2, expected: 'source_end' });
  await check({ input: { maxResults: 1 }, responses: [[null, 200, first()]], saves: 1, expected: 'limit_reached' });
  await check({ capped: true, expected: 'spending_limit', proxy: async () => assert.fail('No proxy needed') });
  await check({ responses: [[null, 200, first()]], push: () => ({ ...receipt, eventChargeLimitReached: true }), saves: 1, expected: 'spending_limit' });
  await check({ responses: [[null, 200, first()]], paid: false, push: () => ({ ...receipt, chargedCount: 0 }), saves: 2, expected: 'source_end' });
  await check({ responses: [[null, 200, first()]], push: () => ({ ...receipt, chargedCount: 0 }), saves: 1, error: /confirm the restaurant charge/ });
  await check({ responses: [[null, 200, first()]], push: () => { throw new Error('write interrupted'); }, saves: 1, error: /write interrupted/ });
  await check({ input: { proxyConfiguration: { useApifyProxy: true } }, error: /initialize the selected proxy/, expected: 'source_error' });
  await check({ input: { cities: ['Bangalore', 'Unknown'] }, error: /Unsupported/ });
  console.log(tests + ' offline Actor scenarios passed.');
} finally { await agent.close(); }
