export interface ActorInput {
  cities: string[];
  localities?: string[];
  cuisines?: string[];
  sortBy?: 'RELEVANCE' | 'RATING' | 'DELIVERY_TIME' | 'COST_LOW_TO_HIGH' | 'COST_HIGH_TO_LOW';
  maxResults?: number;
  proxyConfiguration?: {
    useApifyProxy?: boolean;
    apifyProxyGroups?: string[];
    apifyProxyCountry?: string;
    proxyUrls?: string[];
  };
}

export interface SwiggyRestaurantInfo {
  id: string | number;
  name?: string;
  listingUrl?: string;
  slug?: string;
  cloudinaryImageId?: string;
  locality?: string;
  areaName?: string;
  costForTwo?: string;
  cuisines?: string[];
  avgRating?: string | number;
  avgRatingString?: string;
  totalRatings?: string | number;
  totalRatingsString?: string;
  veg?: boolean;
  isPureVeg?: boolean;
  isOpen?: boolean;
  adTrackingId?: string;
  sla?: {
    deliveryTime?: number;
    lastMileTravel?: number;
    lastMileTravelString?: string;
    slaString?: string;
  };
  availability?: {
    opened?: boolean;
  };
  aggregatedDiscountInfoV3?: {
    header?: string;
    subHeader?: string;
    discountTag?: string;
  };
  aggregatedDiscountInfoV2?: {
    descriptionList?: Array<{
      meta?: string;
      description?: string;
    }>;
  };
}

export interface RestaurantRecord {
  source: 'swiggy';
  imageUrl: string | null;
  searchCity: string;
  searchCoordinates: { latitude: number; longitude: number };
  locationMethod: 'city_center';
  localityFilterMode: 'text_match_not_delivery_location';
  currency: 'INR';
  deliveryTimeText: string | null;
  searchLocality: string | null;
  searchCuisine: string | null;
  position: number;
  restaurantId: string;
  restaurantName: string;
  cuisineTypes: string[];
  costForTwo: string | null;
  priceForTwo: number | null;
  overallRating: number | null;
  totalRatingsCount: number | null;
  deliveryTimeEstimate: number | null;
  distance: string | null;
  offersAndDiscounts: string[];
  pureVeg: boolean | null;
  openClosedStatus: boolean | null;
  restaurantUrl: string;
  locality: string | null;
  city: string;
  promotedSponsored: boolean;
  scrapedAt: string;
}
