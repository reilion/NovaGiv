"use server";

import { z } from "zod";

import { requireAdminClient } from "@/lib/auth";
import { getAnime, searchAnime } from "@/lib/metadata/anilist";
import {
  findSpanishMatches,
  getTmdbFields,
  isTmdbConfigured,
  searchTmdb,
} from "@/lib/metadata/tmdb";
import type { MetadataCandidate, MetadataFields, SpanishMatch } from "@/types/metadata";

/**
 * Autofill for the admin form. Read-only: these return suggestions, the form
 * applies the ones the admin ticks, and nothing is stored until it is saved
 * through upsertMediaItem like anything typed by hand.
 */

const kindSchema = z.enum(["anime", "movie", "series"]);
const searchSchema = z.object({ kind: kindSchema, query: z.string().trim().min(2).max(200) });
const loadSchema = z.object({ kind: kindSchema, id: z.number().int().positive() });

const NO_TMDB_KEY =
  "Falta TMDB_API_KEY en el servidor: sin ella no hay búsqueda de películas ni series, ni textos en español para los animes.";

export async function searchMetadata(
  input: z.input<typeof searchSchema>
): Promise<{ candidates?: MetadataCandidate[]; error?: string }> {
  await requireAdminClient();

  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) return { error: "Escribe al menos dos letras del título." };
  const { kind, query } = parsed.data;

  if (kind !== "anime" && !isTmdbConfigured()) return { error: NO_TMDB_KEY };

  try {
    return {
      candidates:
        kind === "anime"
          ? await searchAnime(query)
          : await searchTmdb(kind === "movie" ? "movie" : "tv", query),
    };
  } catch (error) {
    console.error("searchMetadata error —", error);
    return {
      error: `${kind === "anime" ? "AniList" : "TMDB"} no respondió bien. Inténtalo de nuevo en un momento.`,
    };
  }
}

export interface LoadedMetadata {
  fields: MetadataFields;
  /** Anime only: where the Spanish texts may come from. */
  matches: SpanishMatch[];
  /** Something that went half right, e.g. AniList answered and TMDB did not. */
  notice?: string;
}

export async function loadMetadata(
  input: z.input<typeof loadSchema>
): Promise<{ data?: LoadedMetadata; error?: string }> {
  await requireAdminClient();

  const parsed = loadSchema.safeParse(input);
  if (!parsed.success) return { error: "Resultado no válido." };
  const { kind, id } = parsed.data;

  if (kind !== "anime") {
    if (!isTmdbConfigured()) return { error: NO_TMDB_KEY };
    try {
      const fields = await getTmdbFields(kind === "movie" ? "movie" : "tv", id);
      return { data: { fields, matches: [] } };
    } catch (error) {
      console.error("loadMetadata error —", error);
      return { error: "TMDB no respondió bien. Inténtalo de nuevo en un momento." };
    }
  }

  let anime;
  try {
    anime = await getAnime(id);
  } catch (error) {
    console.error("loadMetadata error —", error);
    return { error: "AniList no respondió bien. Inténtalo de nuevo en un momento." };
  }

  if (!isTmdbConfigured()) {
    return { data: { fields: anime.fields, matches: [], notice: NO_TMDB_KEY } };
  }

  // The AniList half is useful on its own, so TMDB failing does not lose it.
  try {
    const matches = await findSpanishMatches(anime);
    return {
      data: {
        fields: anime.fields,
        matches,
        notice: matches.length ? undefined : "TMDB no tiene ninguna ficha que se parezca a este anime.",
      },
    };
  } catch (error) {
    console.error("loadMetadata error —", error);
    return {
      data: {
        fields: anime.fields,
        matches: [],
        notice: "TMDB no respondió bien, así que faltan los textos en español.",
      },
    };
  }
}
