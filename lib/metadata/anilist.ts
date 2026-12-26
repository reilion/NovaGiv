import "server-only";

import { formatMinutes } from "@/lib/metadata/format";
import type { MetadataCandidate, MetadataFields } from "@/types/metadata";

/**
 * AniList's public GraphQL API: no key needed for reading. It has no Spanish —
 * titles come in romaji/English/native and descriptions in English — which is
 * why lib/metadata/tmdb.ts supplies the texts.
 */

const ENDPOINT = "https://graphql.anilist.co";
const TIMEOUT_MS = 8_000;

const FORMAT_LABELS: Record<string, string> = {
  TV: "TV",
  TV_SHORT: "TV (corto)",
  MOVIE: "Película",
  SPECIAL: "Especial",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Video musical",
};

/** Every value of AniList's GenreCollection that a non-adult title can carry. */
const GENRES_ES: Record<string, string> = {
  Action: "Acción",
  Adventure: "Aventura",
  Comedy: "Comedia",
  Drama: "Drama",
  Ecchi: "Ecchi",
  Fantasy: "Fantasía",
  Horror: "Terror",
  "Mahou Shoujo": "Mahou Shoujo",
  Mecha: "Mecha",
  Music: "Musical",
  Mystery: "Misterio",
  Psychological: "Psicológico",
  Romance: "Romance",
  "Sci-Fi": "Ciencia ficción",
  "Slice of Life": "Slice of Life",
  Sports: "Deportes",
  Supernatural: "Sobrenatural",
  Thriller: "Suspenso",
};

interface AniListTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
}

interface AniListSummary {
  id: number;
  title: AniListTitle;
  format: string | null;
  episodes: number | null;
  startDate: { year: number | null } | null;
  coverImage: { medium: string | null } | null;
}

interface AniListDetails {
  id: number;
  title: AniListTitle;
  format: string | null;
  status: string | null;
  description: string | null;
  duration: number | null;
  averageScore: number | null;
  genres: string[] | null;
  startDate: { year: number | null } | null;
  coverImage: { extraLarge: string | null } | null;
}

export interface AnimeDetails {
  fields: MetadataFields;
  titles: { romaji?: string; english?: string; native?: string };
  isMovie: boolean;
}

async function query<T>(document: string, variables: Record<string, unknown>): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: document, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`AniList respondió ${response.status}`);

  const body = (await response.json()) as { data?: T; errors?: { message: string }[] };
  if (!body.data || body.errors?.length) {
    throw new Error(`AniList: ${body.errors?.[0]?.message ?? "respuesta vacía"}`);
  }
  return body.data;
}

export async function searchAnime(search: string): Promise<MetadataCandidate[]> {
  const data = await query<{ Page: { media: AniListSummary[] } }>(
    `query ($search: String) {
      Page(perPage: 10) {
        media(search: $search, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
          id
          title { romaji english native }
          format
          episodes
          startDate { year }
          coverImage { medium }
        }
      }
    }`,
    { search }
  );

  return data.Page.media.map((media) => {
    const title = media.title.english ?? media.title.romaji ?? media.title.native ?? "Sin título";
    return {
      id: media.id,
      title,
      subtitle: [
        media.title.romaji !== title ? media.title.romaji : null,
        media.format ? (FORMAT_LABELS[media.format] ?? media.format) : null,
        media.episodes && media.episodes > 1 ? `${media.episodes} episodios` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      year: media.startDate?.year ?? undefined,
      thumbnailUrl: media.coverImage?.medium ?? undefined,
    };
  });
}

/** AniList descriptions carry HTML even with `asHtml: false`, and credit their source. */
function plainText(value: string | null): string | undefined {
  if (!value) return undefined;
  return (
    value
      .replace(/\r?\n/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\(Source:[^)]*\)/gi, "")
      .replace(/[ \t]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() || undefined
  );
}

export async function getAnime(id: number): Promise<AnimeDetails> {
  const { Media: media } = await query<{ Media: AniListDetails }>(
    `query ($id: Int) {
      Media(id: $id, type: ANIME, isAdult: false) {
        id
        title { romaji english native }
        format
        status
        description(asHtml: false)
        duration
        averageScore
        genres
        startDate { year }
        coverImage { extraLarge }
      }
    }`,
    { id }
  );

  const isMovie = media.format === "MOVIE";
  const description = plainText(media.description);

  return {
    isMovie,
    titles: {
      romaji: media.title.romaji ?? undefined,
      english: media.title.english ?? undefined,
      native: media.title.native ?? undefined,
    },
    fields: {
      title: media.title.english ?? media.title.romaji ?? undefined,
      description,
      descriptionLanguage: description ? "en" : undefined,
      type: isMovie ? "movie" : "anime",
      year: media.startDate?.year ?? undefined,
      rating: media.averageScore ? media.averageScore / 10 : undefined,
      duration: isMovie ? formatMinutes(media.duration) : undefined,
      status:
        media.status === "FINISHED" || media.status === "CANCELLED"
          ? "completed"
          : media.status === "RELEASING" || media.status === "HIATUS"
            ? "ongoing"
            : undefined,
      genres: (media.genres ?? []).map((genre) => GENRES_ES[genre] ?? genre),
      posterUrl: media.coverImage?.extraLarge ?? undefined,
    },
  };
}
