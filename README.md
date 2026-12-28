# Swiggy Restaurant Scraper - Listings, Ratings & Delivery Data

Scrape public Swiggy restaurant listing data by city, locality, and cuisine. This Actor collects restaurant names, cuisine types, ratings, rating counts, cost for two, delivery time, distance, visible offers, vegetarian status, locality, image URLs, and Swiggy restaurant URLs.

Start with one restaurant in Bangalore and leave both filters empty. Inspect the first row before adding a cuisine or locality. Keep the recommended India residential proxy enabled.

**Existing integrations** now receive all cuisines when they omit `cuisines`. To keep a pizza-only search, send `"cuisines": ["pizza"]`. Saved searches with explicit filters keep those filters.

Use the results for restaurant market research, menu category comparisons, pricing analysis and competitor monitoring. The collector reads Swiggy listing JSON. It can retry a temporary network error or incomplete response once. It stops on HTTP 403, HTTP 429 or unexpected HTML.

This independent Actor extracts public business listing facts only. It is not an official Swiggy API and does not collect accounts, orders, customer data, private partner-dashboard data, hidden contacts, or personal profiles.

## Use Cases

- Food delivery market research by city and cuisine.
- Restaurant competitor tracking across local Swiggy listings.
- Rating, delivery time, and visible offer analysis.
- Local restaurant discovery for BI dashboards and maps.
- Food-tech datasets for pricing, cuisine, and availability trends.

## Pricing and cost control

This Actor uses Apify Pay Per Event pricing. Check the run cost estimate and set a maximum cost per run in Apify Console before scaling. Compute and India residential proxy use affect platform resource consumption.

| Event | Price | When charged |
| --- | ---: | --- |
| `apify-actor-start` | `$0.00005` | Charged at startup according to the live Apify pricing configuration |
| `restaurant-scraped` | `$0.003` | Once per clean restaurant record saved to the dataset |

Restaurant records are charged only when they are successfully saved. A small start event covers request initialization.

Cost-control tips:

- Start with one city, such as `Bangalore`.
- Leave cuisines empty for the first run. A narrow filter may require more pages.
- Use `maxResults: 1` for the first run.
- Leave localities empty unless you need a specific area.
- Keep the recommended India residential proxy enabled for regional reliability.
- Set a maximum cost per run in Apify Console. The Actor stops requesting more pages when Apify reports that limit.
- Increase result limits only after a small run returns the expected restaurant records.

## Input

Tiny test input:

```json
{
  "cities": ["Bangalore"],
  "localities": [],
  "cuisines": [],
  "sortBy": "RELEVANCE",
  "maxResults": 1,
  "proxyConfiguration": {
    "useApifyProxy": true,
    "apifyProxyGroups": ["RESIDENTIAL"],
    "apifyProxyCountry": "IN"
  }
}
```

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `cities` | array | yes | `["Bangalore"]` | Search the listed cities in order until the combined limit is reached. |
| `localities` | array | no | `[]` | Match any area phrase against the locality, area, slug or restaurant name. |
| `cuisines` | array | no | `[]` | Match any cuisine phrase against cuisine labels or the restaurant name. The default includes all cuisines. |
| `sortBy` | string | no | `RELEVANCE` | Preferred result sorting when Swiggy exposes sorting controls. |
| `maxResults` | integer | no | `1` | Maximum unique restaurant records to save. Start with one result. |
| `proxyConfiguration` | object | no | India residential | Proxy settings recommended for regional access. |

Supported cities include Bangalore (Bengaluru), Mumbai (Bombay), Delhi (New Delhi), Delhi NCR, Gurgaon (Gurugram), Pune, Hyderabad, Chennai (Madras), Kolkata (Calcutta), Ahmedabad, Jaipur, Lucknow, Chandigarh and Kochi (Cochin). Delhi NCR and Gurgaon share the same search point. The Actor searches each point once.

## How to read the run summary

Open **Run summary and search coverage** in the Output tab or read the `OUTPUT` record in the default key-value store. Check `candidatesChecked`, `savedCount`, `partial` and `stopReasons` before importing a run into a report.

| Outcome | What happened |
| --- | --- |
| `limit_reached` | The dataset contains the requested number of unique restaurants. |
| `source_end` | The available listings ended before the requested maximum. |
| `no_matches` | The Actor checked real listings and none matched your filters. Clear localities or set `cuisines` to `[]` for a broader search. No restaurant event is charged. The start fee still applies. |
| `partial` | Use the saved rows as incomplete coverage. See `stopReasons` and, for a failed request, `failedPage` for the city, page and reason. |
| `spending_limit` | The remaining spending cap could not cover another restaurant. |
| `source_error` or `time_limit` | The run failed before saving a restaurant. Check the source status and proxy settings. |

The Actor checks at most eight pages per city. A repeated page, repeated offset, page limit or time limit can leave coverage incomplete even when the filters match nothing. A narrow search does not establish that a restaurant is unavailable across a city.

## Output dataset

```json
{
  "source": "swiggy",
  "imageUrl": "https://media-assets.swiggy.com/swiggy/image/upload/...",
  "searchCity": "Bangalore",
  "searchLocality": null,
  "searchCuisine": null,
  "position": 1,
  "restaurantId": "10575",
  "restaurantName": "Pizza Hut",
  "cuisineTypes": ["Pizzas"],
  "costForTwo": "INR 600 for two",
  "priceForTwo": 600,
  "overallRating": 4.3,
  "totalRatingsCount": 12000,
  "deliveryTimeEstimate": 30,
  "distance": "2.6 km",
  "offersAndDiscounts": ["20% off"],
  "pureVeg": false,
  "openClosedStatus": true,
  "locality": "Richmond Town",
  "city": "Bangalore",
  "promotedSponsored": false,
  "restaurantUrl": "https://www.swiggy.com/restaurants/pizza-hut-10575",
  "scrapedAt": "2026-06-21T13:46:45.000Z"
}
```

## How to Scrape Swiggy Restaurants

1. Enter one Indian city, for example `Bangalore`, `Mumbai`, `Delhi`, `Pune`, or `Hyderabad`.
2. Optionally add one locality or cuisine filter.
3. Set `maxResults` to `1` for the first run.
4. Run the Actor.
5. Export results as JSON, CSV, Excel, or via API.

## Notes

- The HTTP collector defaults to 256 MB of memory.
- Each row includes `searchCoordinates`, `locationMethod`, `localityFilterMode`, `currency` and the source's `deliveryTimeText`. Searches use a fixed city-center coordinate. Locality filters leave the delivery address unchanged.
- Unknown vegetarian and open status values are `null`. Cost for two is a listing estimate.
- Swiggy pages can vary by city, locality, and region.
- Some fields may be `null` when Swiggy does not show them on the listing page.
- India residential proxies are recommended for reliable regional access.

## Responsible Use

This Actor is intended for lawful collection of publicly available information only. Users are responsible for ensuring their use complies with the source website's terms, robots.txt, applicable privacy laws, including India's DPDP Act, and all local regulations.

Do not use this Actor to collect, store, sell, or misuse personal data without a lawful basis. The Actor author is not responsible for misuse by end users.

## License

Apache-2.0
