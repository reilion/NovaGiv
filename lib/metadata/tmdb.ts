import "server-only";

import type { AnimeDetails } from "@/lib/metadata/anilist";
import { formatMinutes, hasCjk, titleKey } from "@/lib/metadata/format";
import type { MetadataCandidate, MetadataFields, SpanishMatch } from "@/types/metadata";

/** The Movie Database, for everything that has to be in Spanish. Needs a free key. */

const API = "https://api.themoviedb.org/3";
const IMAGES = "https://image.tmdb.org/t/p";
const TIMEOUT_MS = 8_000;

/** Tried in this order; most titles have at least one of the two. */
const SPANISH_REGIONS = ["MX", "ES"];
const ANIMATION_GENRE_ID = 16;
const MAX_MATCHES = 5;

export type TmdbKind = "movie" | "tv";

/**
 * TMDB's genre ids. Mapped by hand because its own Spanish list leaves some
 * untranslated ("Sci-Fi & Fantasy") and joins others the catalog keeps apart.
 */
const GENRES_ES: Record<number, string[]> = {
  12: ["Aventura"],
  14: ["Fantasía"],
  16: ["Animación"],
  18: ["Drama"],
  27: ["Terror"],
  28: ["Acción"],
  35: ["Comedia"],
  36: ["Historia"],
  37: ["Western"],
  53: ["Suspenso"],
  80: ["Crimen"],
  99: ["Documental"],
  878: ["Ciencia ficción"],
  9648: ["Misterio"],
  10402: ["Musical"],
  10749: ["Romance"],
  10751: ["Familiar"],
  10752: ["Guerra"],
  10759: ["Acción", "Aventura"],
  10762: ["Infantil"],
  10764: ["Reality"],
  10765: ["Ciencia ficción", "Fantasía"],
  10766: ["Telenovela"],
  10767: ["Talk show"],
  10768: ["Guerra"],
};

/** Movies say title/release_date where series say name/first_air_date. */
interface TmdbBase {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language: string;
  release_date?: string;
  first_air_date?: string;
  poster_path: string | null;
}

interface TmdbSearchResult extends TmdbBase {
  genre_ids: number[];
}

interface TmdbDetails extends TmdbBase {
  genres: { id: number }[];
  runtime?: number | null;
  status?: string;
  vote_average: number;
  vote_count: number;
  translations: {
    translations: {
      iso_639_1: string;
      iso_3166_1: string;
      data: { title?: string; name?: string; overview?: string };
    }[];
  };
}

export function isTmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_API_KEY?.trim());
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = process.env.TMDB_API_KEY?.trim() ?? "";
  const url = new URL(`${API}${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);

  // TMDB's settings page shows two credentials side by side, and either works:
  // the "read access token" (a JWT) as a header, the short API key as a param.
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set("api_key", key);

  const response = await fetch(url, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Path only: the full URL may carry the key, and this ends up in the log.
  if (!response.ok) throw new Error(`TMDB respondió ${response.status} en ${path}`);
  return (await response.json()) as T;
}

const originalTitleOf = (entry: TmdbBase) => entry.original_title ?? entry.original_name ?? "";

function yearOf(entry: TmdbBase): number | undefined {
  return Number((entry.release_date ?? entry.first_air_date ?? "").slice(0, 4)) || undefined;
}

function imageUrl(path: string | null, size: "w92" | "w780"): string | undefined {
  return path ? `${IMAGES}/${size}${path}` : undefined;
}

async function search(kind: TmdbKind, query: string): Promise<TmdbSearchResult[]> {
  const data = await get<{ results: TmdbSearchResult[] }>(`/search/${kind}`, {
    query,
    language: "es-MX",
    include_adult: "false",
  });
  return data.results;
}

function details(kind: TmdbKind, id: number): Promise<TmdbDetails> {
  return get<TmdbDetails>(`/${kind}/${id}`, {
    language: "es-MX",
    append_to_response: "translations",
  });
}

/**
 * Title and overview in Spanish, each from the first region that has it. Read
 * from the translations rather than the localized response, which falls back
 * to other languages without saying so.
 */
function localizedTexts(entry: TmdbDetails) {
  const { translations } = entry.translations;
  const spanish = SPANISH_REGIONS.flatMap((region) =>
    translations.filter((t) => t.iso_639_1 === "es" && t.iso_3166_1 === region)
  );
  const fallbackTitle = entry.title ?? entry.name;

  return {
    title:
      spanish.map((t) => t.data.title || t.data.name).find(Boolean) ??
      (fallbackTitle && !hasCjk(fallbackTitle) ? fallbackTitle : undefined),
    overview: spanish.map((t) => t.data.overview?.trim()).find(Boolean),
    englishOverview: translations
      .filter((t) => t.iso_639_1 === "en")
      .map((t) => t.data.overview?.trim())
      .find(Boolean),
  };
}

export async function searchTmdb(kind: TmdbKind, query: string): Promise<MetadataCandidate[]> {
  const results = await search(kind, query);
  return results.slice(0, 10).map((entry) => {
    const original = originalTitleOf(entry);
    const title = entry.title ?? entry.name ?? original;
    return {
      id: entry.id,
      title,
      subtitle: original !== title ? original : undefined,
      year: yearOf(entry),
      thumbnailUrl: imageUrl(entry.poster_path, "w92"),
    };
  });
}

export async function getTmdbFields(kind: TmdbKind, id: number): Promise<MetadataFields> {
  const entry = await details(kind, id);
  const texts = localizedTexts(entry);
  const description = texts.overview ?? texts.englishOverview;

  return {
    title: texts.title ?? originalTitleOf(entry),
    description,
    descriptionLanguage: texts.overview ? "es" : description ? "en" : undefined,
    type: kind === "movie" ? "movie" : "series",
    year: yearOf(entry),
    rating: entry.vote_count > 0 ? Math.round(entry.vote_average * 10) / 10 : undefined,
    duration: kind === "movie" ? formatMinutes(entry.runtime) : undefined,
    status:
      kind === "movie"
        ? undefined
        : entry.status === "Ended" || entry.status === "Canceled"
          ? "completed"
          : entry.status === "Returning Series"
            ? "ongoing"
            : undefined,
    genres: [...new Set(entry.genres.flatMap((genre) => GENRES_ES[genre.id] ?? []))],
    posterUrl: imageUrl(entry.poster_path, "w780"),
  };
}

/** "X Season 2", "X 2nd Season", "X Part 2" -> "X": TMDB lists the show once. */
function withoutSeason(title: string): string {
  return title
    .replace(/[\s:–-]*\b(the\s+)?final season\b.*$/i, "")
    .replace(/[\s:–-]*\b\d+(st|nd|rd|th) season\b.*$/i, "")
    .replace(/[\s:–-]*\b(season|part|cour)\s+\d+\b.*$/i, "")
    .trim();
}

/** Search terms for an anime, from the most specific to the loosest. */
function searchTerms({ english, romaji, native }: AnimeDetails["titles"]): string[] {
  const titles = [english, romaji, native].filter((title): title is string => Boolean(title));
  const terms = [
    ...titles,
    ...titles.map(withoutSeason),
    // "Kimetsu no Yaiba: Yuukaku-hen" -> "Kimetsu no Yaiba"
    ...titles.map((title) => title.split(/:\s/)[0].trim()),
  ];
  return [...new Set(terms.filter((term) => term.length > 1))];
}

/** TMDB entries that may be this anime, best guess first. */
export async function findSpanishMatches(anime: AnimeDetails): Promise<SpanishMatch[]> {
  const kind: TmdbKind = anime.isMovie ? "movie" : "tv";

  // Every term, not just the first that finds something: "Your Name." turns up
  // unrelated cartoons, and only the original title finds the movie.
  const terms = searchTerms(anime.titles);
  const results = (await Promise.all(terms.map((term) => search(kind, term)))).flat();
  // Live-action remakes share the title; only the animated one is the anime.
  const found = [
    ...new Map(
      results
        .filter((entry) => entry.genre_ids.includes(ANIMATION_GENRE_ID))
        .map((entry) => [entry.id, entry])
    ).values(),
  ];

  const exactKeys = new Set(
    Object.values(anime.titles)
      .filter((title): title is string => Boolean(title))
      .map(titleKey)
  );
  const looseKeys = new Set(terms.map(titleKey));
  const score = (entry: TmdbSearchResult) => {
    const keys = [entry.title, entry.name, originalTitleOf(entry)]
      .filter((title): title is string => Boolean(title))
      .map(titleKey);
    const year = yearOf(entry);
    // A year apart is a festival or time-zone difference, not another title.
    const sameYear =
      year !== undefined &&
      anime.fields.year !== undefined &&
      Math.abs(year - anime.fields.year) <= 1;
    const titlePoints = keys.some((key) => exactKeys.has(key))
      ? 4
      : keys.some((key) => looseKeys.has(key))
        ? 2
        : 0;
    return titlePoints + (sameYear ? 1 : 0);
  };

  const ranked = found
    .map((entry) => ({ entry, score: score(entry) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES);

  return Promise.all(
    ranked.map(async ({ entry, score: points }, index) => {
      const texts = localizedTexts(await details(kind, entry.id));
      return {
        id: entry.id,
        title: texts.title,
        originalTitle: originalTitleOf(entry),
        year: yearOf(entry),
        description: texts.overview,
        thumbnailUrl: imageUrl(entry.poster_path, "w92"),
        // Title and year both agree, and nothing else fits as well.
        confident: index === 0 && points === 5 && ranked[1]?.score !== 5,
      };
    })
  );
}
