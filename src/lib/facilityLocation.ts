/** Display + timezone helpers for facility address (not GeoIP). */

export interface FacilityAddressParts {
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
  siteAddress?: string | null;
  geoLocation?: string | null;
}

/** Prefer City, ST ZIP → siteAddress → GeoIP → —. */
export function formatFacilityLocation(parts: FacilityAddressParts): string {
  const city = parts.facilityCity?.trim() ?? '';
  const state = parts.facilityState?.trim().toUpperCase() ?? '';
  const zip = parts.facilityZip?.trim() ?? '';
  if (city || state || zip) {
    const cityState = [city, state].filter(Boolean).join(', ');
    return [cityState, zip].filter(Boolean).join(' ').trim();
  }
  const site = parts.siteAddress?.trim();
  if (site) return site;
  const geo = parts.geoLocation?.trim();
  if (geo) return geo;
  return '—';
}

/** Compose a single address line for offline-alert emails / legacy siteAddress. */
export function composeSiteAddress(parts: {
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
}): string | null {
  const street = parts.facilityAddress?.trim() ?? '';
  const city = parts.facilityCity?.trim() ?? '';
  const state = parts.facilityState?.trim().toUpperCase() ?? '';
  const zip = parts.facilityZip?.trim() ?? '';
  const cityStateZip = [city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const line = [street, cityStateZip].filter(Boolean).join(', ');
  return line || null;
}

/** True when street, city, state, and ZIP are all present. */
export function isFacilityAddressComplete(input: {
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
}): boolean {
  return (
    Boolean(input.facilityAddress?.trim()) &&
    Boolean(input.facilityCity?.trim()) &&
    Boolean(input.facilityState?.trim()) &&
    Boolean(input.facilityZip?.trim())
  );
}

/** US state → candidate IANA zones (instant local hint while lookup runs). */
const STATE_TIMEZONES: Record<string, string[]> = {
  AL: ['America/Chicago'],
  AK: ['America/Anchorage', 'America/Adak'],
  AZ: ['America/Phoenix'],
  AR: ['America/Chicago'],
  CA: ['America/Los_Angeles'],
  CO: ['America/Denver'],
  CT: ['America/New_York'],
  DE: ['America/New_York'],
  FL: ['America/New_York', 'America/Chicago'],
  GA: ['America/New_York'],
  HI: ['Pacific/Honolulu'],
  ID: ['America/Boise', 'America/Los_Angeles'],
  IL: ['America/Chicago'],
  IN: ['America/Indiana/Indianapolis', 'America/Chicago'],
  IA: ['America/Chicago'],
  KS: ['America/Chicago', 'America/Denver'],
  KY: ['America/New_York', 'America/Chicago'],
  LA: ['America/Chicago'],
  ME: ['America/New_York'],
  MD: ['America/New_York'],
  MA: ['America/New_York'],
  MI: ['America/Detroit', 'America/Chicago'],
  MN: ['America/Chicago'],
  MS: ['America/Chicago'],
  MO: ['America/Chicago'],
  MT: ['America/Denver'],
  NE: ['America/Chicago', 'America/Denver'],
  NV: ['America/Los_Angeles', 'America/Denver'],
  NH: ['America/New_York'],
  NJ: ['America/New_York'],
  NM: ['America/Denver'],
  NY: ['America/New_York'],
  NC: ['America/New_York'],
  ND: ['America/Chicago', 'America/Denver'],
  OH: ['America/New_York'],
  OK: ['America/Chicago'],
  OR: ['America/Los_Angeles', 'America/Denver'],
  PA: ['America/New_York'],
  RI: ['America/New_York'],
  SC: ['America/New_York'],
  SD: ['America/Chicago', 'America/Denver'],
  TN: ['America/Chicago', 'America/New_York'],
  TX: ['America/Chicago', 'America/Denver'],
  UT: ['America/Denver'],
  VT: ['America/New_York'],
  VA: ['America/New_York'],
  WA: ['America/Los_Angeles'],
  WV: ['America/New_York'],
  WI: ['America/Chicago'],
  WY: ['America/Denver'],
  DC: ['America/New_York'],
};

/** Instant local suggestion from a known US state code only — never a US default list. */
export function suggestTimezonesForFacility(input: {
  facilityState?: string | null;
  facilityZip?: string | null;
}): string[] {
  const state = (input.facilityState ?? '').trim().toUpperCase();
  const fromState = state ? STATE_TIMEZONES[state] : undefined;
  return fromState?.length ? [fromState[0]!] : [];
}

/**
 * Year-round zone labels. US uses generic letters (ET, PT).
 * DST regions use the standard/daylight pair so the label stays correct
 * in both seasons. Date-specific names such as GMT-only or BST-only are unused.
 * Stored schedule values remain the IANA identifier.
 */
const GENERIC_TIME_ZONE_ABBR: Record<string, string> = {
  'America/New_York': 'ET',
  'America/Detroit': 'ET',
  'America/Indiana/Indianapolis': 'ET',
  'America/Indiana/Marengo': 'ET',
  'America/Indiana/Petersburg': 'ET',
  'America/Indiana/Vevay': 'ET',
  'America/Indiana/Vincennes': 'ET',
  'America/Indiana/Winamac': 'ET',
  'America/Kentucky/Louisville': 'ET',
  'America/Kentucky/Monticello': 'ET',
  'America/Chicago': 'CT',
  'America/Indiana/Knox': 'CT',
  'America/Indiana/Tell_City': 'CT',
  'America/Menominee': 'CT',
  'America/Denver': 'MT',
  'America/Boise': 'MT',
  'America/Phoenix': 'MT',
  'America/Los_Angeles': 'PT',
  'America/Anchorage': 'AKT',
  'America/Juneau': 'AKT',
  'America/Metlakatla': 'AKT',
  'America/Nome': 'AKT',
  'America/Sitka': 'AKT',
  'America/Yakutat': 'AKT',
  'America/Adak': 'HT',
  'Pacific/Honolulu': 'HT',
  'America/Puerto_Rico': 'AT',
  'America/St_Thomas': 'AT',
  'Europe/London': 'GMT/BST',
  'Europe/Belfast': 'GMT/BST',
  'Europe/Guernsey': 'GMT/BST',
  'Europe/Isle_of_Man': 'GMT/BST',
  'Europe/Jersey': 'GMT/BST',
  'Europe/Dublin': 'GMT/IST',
  'Europe/Lisbon': 'WET/WEST',
  'Atlantic/Canary': 'WET/WEST',
  'Atlantic/Faroe': 'WET/WEST',
  'Atlantic/Madeira': 'WET/WEST',
  'Europe/Paris': 'CET/CEST',
  'Europe/Berlin': 'CET/CEST',
  'Europe/Amsterdam': 'CET/CEST',
  'Europe/Brussels': 'CET/CEST',
  'Europe/Madrid': 'CET/CEST',
  'Europe/Rome': 'CET/CEST',
  'Europe/Zurich': 'CET/CEST',
  'Europe/Vienna': 'CET/CEST',
  'Europe/Stockholm': 'CET/CEST',
  'Europe/Oslo': 'CET/CEST',
  'Europe/Copenhagen': 'CET/CEST',
  'Europe/Warsaw': 'CET/CEST',
  'Europe/Prague': 'CET/CEST',
  'Europe/Budapest': 'CET/CEST',
  'Europe/Athens': 'EET/EEST',
  'Europe/Bucharest': 'EET/EEST',
  'Europe/Helsinki': 'EET/EEST',
  'Europe/Kyiv': 'EET/EEST',
  'Europe/Riga': 'EET/EEST',
  'Europe/Sofia': 'EET/EEST',
  'Europe/Tallinn': 'EET/EEST',
  'Europe/Vilnius': 'EET/EEST',
  UTC: 'UTC',
  'Atlantic/Reykjavik': 'GMT',
  'Asia/Dubai': 'GST',
  'Asia/Karachi': 'PKT',
  'Asia/Kolkata': 'IST',
  'Asia/Dhaka': 'BST',
  'Asia/Bangkok': 'ICT',
  'Asia/Singapore': 'SGT',
  'Asia/Hong_Kong': 'HKT',
  'Asia/Shanghai': 'CST',
  'Asia/Tokyo': 'JST',
  'Asia/Seoul': 'KST',
  'Australia/Perth': 'AWST',
  'Australia/Adelaide': 'ACST/ACDT',
  'Australia/Darwin': 'ACST',
  'Australia/Brisbane': 'AEST',
  'Australia/Sydney': 'AEST/AEDT',
  'Australia/Melbourne': 'AEST/AEDT',
  'Pacific/Auckland': 'NZST/NZDT',
};

/** Portal label only. The stored schedule value stays the IANA name. */
export function formatScheduleTimeZoneLabel(zone: string | null | undefined): string {
  const value = zone?.trim() ?? '';
  if (!value) return '—';
  const abbreviation = GENERIC_TIME_ZONE_ABBR[value];
  if (abbreviation) return `${value} (${abbreviation})`;
  try {
    const shortName = new Intl.DateTimeFormat('en-US', {
      timeZone: value,
      timeZoneName: 'short',
    }).formatToParts(new Date()).find(({ type }) => type === 'timeZoneName')?.value;
    return shortName ? `${value} (${shortName})` : value;
  } catch {
    return value;
  }
}

type OpenMeteoSearchResult = {
  timezone?: string;
  name?: string;
  admin1?: string;
  country?: string;
  population?: number;
};

type OpenMeteoSearchResponse = {
  results?: OpenMeteoSearchResult[];
};

function buildGeocodeQuery(input: {
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
}): string {
  const city = input.facilityCity?.trim() ?? '';
  const state = input.facilityState?.trim() ?? '';
  const zip = input.facilityZip?.trim() ?? '';
  const street = input.facilityAddress?.trim() ?? '';
  // City + region + postal is enough for Open-Meteo; street adds noise for small towns.
  const primary = [city, state, zip].filter(Boolean).join(', ');
  if (primary) return primary;
  return street;
}

function uniqueZones(zones: string[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const zone of zones) {
    const value = zone.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    ordered.push(value);
  }
  return ordered;
}

/**
 * Resolve IANA zones for a completed facility address via Open-Meteo geocoding.
 * Falls back to US state map when the network lookup finds nothing.
 */
export async function fetchTimezonesForFacility(input: {
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
  signal?: AbortSignal;
}): Promise<string[]> {
  const query = buildGeocodeQuery(input);
  if (!query) return [];

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', query);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      signal: input.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return suggestTimezonesForFacility(input);
    }
    const data = (await response.json()) as OpenMeteoSearchResponse;
    const results = Array.isArray(data.results) ? data.results : [];
    // Prefer higher-population matches first so "Kasur" beats obscure villages.
    const sorted = [...results].sort(
      (a, b) => (b.population ?? 0) - (a.population ?? 0),
    );
    const fromApi = uniqueZones(
      sorted.map((row) => row.timezone ?? '').filter(Boolean),
    );
    // One zone per address: the highest-population match. Extra zones such as
    // America/Kentucky/Monticello stay hidden.
    if (fromApi.length > 0) return [fromApi[0]!];
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    // Network failure → local US hint only when applicable.
  }

  return suggestTimezonesForFacility(input);
}

/** One dropdown row. A saved zone is shown only before a lookup result exists. */
export function timezoneSelectOptions(
  preferred: string[],
  preserveValue?: string | null,
): Array<{ value: string; label: string }> {
  const primary = uniqueZones(preferred).slice(0, 1);
  const saved = preserveValue?.trim() ?? '';
  const ordered = primary.length > 0 ? primary : saved ? [saved] : [];
  return ordered.map((value) => ({
    value,
    label: formatScheduleTimeZoneLabel(value),
  }));
}

export function titleCaseEnumLabel(value: string | null | undefined): string {
  if (!value?.trim()) return '—';
  return value
    .trim()
    .toLowerCase()
    .split(/[_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
