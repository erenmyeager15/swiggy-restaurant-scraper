import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeInput } from './input.js';

test('uses a one-result, India residential default', () => {
  const input = normalizeInput(null);

  assert.deepEqual(input.cities, ['Bangalore']);
  assert.deepEqual(input.cuisines, []);
  assert.equal(input.maxResults, 1);
  assert.deepEqual(input.proxyConfiguration, {
    useApifyProxy: true,
    apifyProxyGroups: ['RESIDENTIAL'],
    apifyProxyCountry: 'IN',
  });
});

test('omitted cuisines keep all options and an explicit pizza filter is preserved', () => {
  assert.deepEqual(normalizeInput({ cities: ['Bangalore'] }).cuisines, []);
  assert.deepEqual(normalizeInput({ cities: ['Bangalore'], cuisines: ['pizza'] }).cuisines, ['pizza']);
});

test('direct and custom connections do not inherit residential proxy options', () => {
  const parse = (proxyConfiguration: any) => normalizeInput({ cities: [], proxyConfiguration }).proxyConfiguration;
  assert.deepEqual(parse({ useApifyProxy: false, proxyUrls: [] }), { useApifyProxy: false });
  const urls = ['http://proxy.example:8080'];
  assert.deepEqual(parse({ proxyUrls: urls }), { useApifyProxy: false, proxyUrls: urls });
  assert.throws(() => parse({ useApifyProxy: true, proxyUrls: urls }), /either custom/);
  assert.throws(() => parse({ useApifyProxy: 'false' }), /Invalid proxy/);
  assert.throws(() => parse({ proxyUrls: [''] }), /proxy URLs/);
});

test('cleans lists, clamps result limits, and completes partial proxy input', () => {
  const input = normalizeInput({
    cities: [' Mumbai ', ''],
    localities: [' Bandra ', ' '],
    cuisines: [],
    maxResults: 999,
    proxyConfiguration: { apifyProxyCountry: 'IN' },
  });

  assert.deepEqual(input.cities, ['Mumbai']);
  assert.deepEqual(input.localities, ['Bandra']);
  assert.deepEqual(input.cuisines, []);
  assert.equal(input.maxResults, 300);
  assert.deepEqual(input.proxyConfiguration, {
    useApifyProxy: true,
    apifyProxyGroups: ['RESIDENTIAL'],
    apifyProxyCountry: 'IN',
  });
});
