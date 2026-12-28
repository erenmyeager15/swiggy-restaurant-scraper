import { Actor, ActorInputError, log } from 'apify';
import { wasPushedRecordSaved } from './billing.js';
import { normalizeInput } from './input.js';
import type { ActorInput, SwiggyRestaurantInfo } from './types.js';
import {
  buildListUrl, collectRestaurants, delay, fetchSwiggyJson, getCityLocation, ListingError,
  matchesCuisine, matchesLocality, normalizeText, toRecord,
} from './core.js';

const event = 'restaurant-scraped';
const maxPages = 8;

async function readInput() {
  try {
    return normalizeInput(await Actor.getInput<ActorInput>());
  } catch (error) {
    if (error instanceof ActorInputError && error.code === 'NOT_FOUND') return normalizeInput(null);
    throw error;
  }
}

function distinctCities(cities: string[]): string[] {
  const coordinates = new Set<string>();
  return cities.filter((city) => {
    const { lat, lng } = getCityLocation(city);
    const key = `${lat},${lng}`;
    if (coordinates.has(key)) return false;
    coordinates.add(key);
    return true;
  });
}

await Actor.main(async () => {
  const input = await readInput();
  const cities = distinctCities(input.cities);
  const deadline = (Actor.configuration.timeoutAt?.getTime() ?? Date.now() + 3_600_000) - 10_000;
  const charging = Actor.getChargingManager();
  const seen = new Set<string>();
  const stopReasons: string[] = [];
  let pagesFetched = 0;
  let candidatesChecked = 0;
  let spendingLimitReached = charging.isEventChargeLimitReached(event);
  let failedPage: { city: string; page: number; reason: string } | undefined;
  const savedMessage = () => `Saved ${seen.size} restaurant${seen.size === 1 ? '' : 's'}.`;

  async function saveSummary(outcome: string, message: string) {
    await Actor.setValue('OUTPUT', {
      savedCount: seen.size, pagesFetched, candidatesChecked, spendingLimitReached, stopReasons,
      coverage: 'City-center listings only; locality filters do not select a delivery address.',
      requestedLimitReached: seen.size >= input.maxResults,
      partial: seen.size < input.maxResults && (spendingLimitReached || stopReasons.some((s) => s !== 'source_end')),
      outcome, message, failedPage,
    });
    try {
      await Actor.setStatusMessage(message);
    } catch {
      log.warning('Could not update the status message. The run summary is stored in OUTPUT.');
    }
  }

  if (spendingLimitReached) {
    await saveSummary('spending_limit', 'The remaining budget cannot cover one restaurant.');
    return;
  }

  let proxy;
  try {
    proxy = await Actor.createProxyConfiguration(input.proxyConfiguration);
    if ((input.proxyConfiguration.useApifyProxy || input.proxyConfiguration.proxyUrls?.length) && !proxy) {
      throw new Error('Missing proxy.');
    }
  } catch {
    const message = 'Could not initialize the selected proxy. Check the proxy configuration.';
    stopReasons.push('proxy_unavailable');
    await saveSummary('source_error', message);
    throw new Error(message);
  }

  log.info('Starting Swiggy restaurant search', {
    cityCount: cities.length, maxResults: input.maxResults, proxyEnabled: Boolean(proxy),
  });

  search: for (const city of cities) {
    let offset: string | null = null;
    const visitedOffsets = new Set<string>();
    const candidateIds = new Set<string>();
    const label = getCityLocation(city).label;

    for (let page = 1; page <= maxPages; page++) {
      if (Date.now() >= deadline) {
        stopReasons.push('time_limit');
        break search;
      }
      const restaurants: SwiggyRestaurantInfo[] = [];
      let nextOffset: string | null;
      try {
        const json = await fetchSwiggyJson(buildListUrl(city, offset, input.sortBy), proxy, deadline);
        pagesFetched++;
        const data = json.data as { cards?: unknown; pageOffset?: { nextOffset?: unknown } };
        collectRestaurants(data, restaurants, new Set());
        const token = data.pageOffset?.nextOffset;
        nextOffset = typeof token === 'string' || typeof token === 'number' ? normalizeText(token) : null;
        if (!restaurants.length) {
          if (page > 1 && Array.isArray(data.cards) && !data.cards.length && !nextOffset) {
            stopReasons.push('source_end');
            break;
          }
          throw new ListingError('invalid_listing', 'Swiggy returned no recognizable restaurant cards.');
        }
      } catch (error) {
        if (!(error instanceof ListingError)) throw error;
        failedPage = { city: label, page, reason: error.code };
        stopReasons.push(error.code);
        const message = `${label}, page ${page}. ${error.message}`;
        if (seen.size === 0) {
          await saveSummary('source_error', message);
          throw new Error(message);
        }
        log.warning(message);
        break search;
      }

      const priorCount = candidateIds.size;
      for (const info of restaurants) {
        const id = String(info.id);
        if (!candidateIds.has(id)) {
          candidateIds.add(id);
          candidatesChecked++;
        }
        if (seen.has(id) || !matchesCuisine(info, input.cuisines)) continue;
        const locality = input.localities.find((value) => matchesLocality(info, value)) ?? null;
        if (input.localities.length && locality === null) continue;
        if (Date.now() >= deadline) {
          stopReasons.push('time_limit');
          break search;
        }

        const record = toRecord(info, input, city, locality, seen.size + 1);
        // A dataset or billing error must escape immediately. Retrying a push can duplicate the row.
        const receipt = await Actor.pushData(record, event);
        if (wasPushedRecordSaved(receipt, charging.isPayPerEvent)) seen.add(id);
        spendingLimitReached = receipt.eventChargeLimitReached;
        if (spendingLimitReached || seen.size >= input.maxResults) break search;
      }

      log.info('Checked Swiggy page', { city: label, page, candidates: restaurants.length, savedCount: seen.size });
      if (candidateIds.size === priorCount) { stopReasons.push('repeated_page'); break; }
      if (!nextOffset) { stopReasons.push('source_end'); break; }
      if (visitedOffsets.has(nextOffset)) { stopReasons.push('repeated_offset'); break; }
      if (page === maxPages) { stopReasons.push('page_limit'); break; }
      visitedOffsets.add(nextOffset);
      offset = nextOffset;
      await delay(Math.min(1000 + Math.floor(Math.random() * 1500), Math.max(0, deadline - Date.now())));
    }
  }

  if (seen.size >= input.maxResults) {
    await saveSummary('limit_reached', `${savedMessage()} Requested limit reached.`);
  } else if (spendingLimitReached) {
    await saveSummary('spending_limit', `Stopped at the spending limit after ${seen.size} restaurants.`);
  } else if (seen.size === 0 && stopReasons.includes('time_limit')) {
    const message = 'The search time limit was reached before any restaurants could be saved.';
    await saveSummary('time_limit', message);
    throw new Error(message);
  } else if (seen.size === 0 && candidatesChecked > 0 && (input.localities.length || input.cuisines.length)) {
    await saveSummary('no_matches', `No matches among ${candidatesChecked} listings checked. Try fewer locality or cuisine filters.`);
  } else if (seen.size === 0) {
    const message = 'No usable Swiggy restaurant listings were found.';
    await saveSummary('source_error', message);
    throw new Error(message);
  } else if (failedPage) {
    await saveSummary('partial', `${savedMessage()} Stopped at ${failedPage.city} page ${failedPage.page} (${failedPage.reason}).`);
  } else if (stopReasons.some((reason) => reason !== 'source_end')) {
    await saveSummary('partial', `${savedMessage()} Search stopped early. See OUTPUT for stop reasons.`);
  } else {
    await saveSummary('source_end', `${savedMessage()} Reached the end of the available listings.`);
  }
});
