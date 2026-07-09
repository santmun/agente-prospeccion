import type { Env } from "./env";

export interface Place {
  placeId?: string;
  title: string;
  categoryName?: string;
  address?: string;
  city?: string;
  phone?: string;
  website?: string;
  totalScore?: number; // rating (0-5)
  reviewsCount?: number;
  mapsUrl?: string;
}

/**
 * Corre el actor de Apify (compass/crawler-google-places) de forma síncrona
 * y devuelve los negocios directamente. Una sola llamada HTTP.
 * `searchString` ya viene limpio (ej. "dentistas Madrid"), sin verbos ni números.
 */
export async function scrapeGoogleMaps(
  env: Env,
  searchString: string,
  maxResults: number,
): Promise<Place[]> {
  const input = {
    searchStringsArray: [searchString],
    maxCrawledPlacesPerSearch: maxResults,
    language: "es",
  };

  const url =
    "https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items" +
    `?token=${env.APIFY_TOKEN}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Apify ${res.status}: ${t.slice(0, 300)}`);
  }

  const items = (await res.json()) as any[];
  if (!Array.isArray(items)) return [];
  return items.map(mapPlace).filter((p) => p.title);
}

function mapPlace(r: any): Place {
  return {
    placeId: r.placeId,
    title: r.title ?? r.name ?? "",
    categoryName: r.categoryName ?? (Array.isArray(r.categories) ? r.categories[0] : undefined),
    address: r.address ?? r.street,
    city: r.city,
    phone: r.phone ?? r.phoneUnformatted,
    website: r.website,
    totalScore: typeof r.totalScore === "number" ? r.totalScore : undefined,
    reviewsCount: typeof r.reviewsCount === "number" ? r.reviewsCount : undefined,
    mapsUrl: r.url,
  };
}
