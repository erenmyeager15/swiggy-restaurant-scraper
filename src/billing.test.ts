import assert from 'node:assert/strict';
import test from 'node:test';
import { wasPushedRecordSaved } from './billing.js';

test('counts an explicitly charged restaurant as saved', () => {
  assert.equal(wasPushedRecordSaved({
    chargedCount: 1,
    eventChargeLimitReached: true,
  }), true);
});

test('does not count a restaurant rejected at the spending limit', () => {
  assert.equal(wasPushedRecordSaved({
    chargedCount: 0,
    eventChargeLimitReached: true,
  }), false);
});

test('counts a free or non-monetized dataset push as saved', () => {
  assert.equal(wasPushedRecordSaved({
    chargedCount: 0,
    eventChargeLimitReached: false,
  }), true);
});

test('paid saves must have a valid acknowledgement for exactly one event', () => {
  const receipt = { chargedCount: 1, eventChargeLimitReached: false };
  assert.equal(wasPushedRecordSaved(receipt, true), true);
  assert.equal(wasPushedRecordSaved({ chargedCount: 0, eventChargeLimitReached: true }, true), false);
  for (const chargedCount of [0, 2, -1, NaN]) {
    assert.throws(() => wasPushedRecordSaved({ ...receipt, chargedCount }, true));
  }
  assert.throws(() => wasPushedRecordSaved({ chargedCount: 1 } as any, true));
});
