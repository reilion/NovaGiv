import type { MediaStatus, MediaType } from "@/types/media";

/**
 * What the admin form's autofill panel asks for. "anime" searches AniList and
 * takes its Spanish texts from TMDB; the other two live entirely in TMDB.
 */
export type MetadataKind = "anime" | "movie" | "series";

/** One search result, before its details are loaded. */
export interface MetadataCandidate {
  id: number;
  title: string;
  /** Original title, format, episode count… whatever tells two results apart. */
  subtitle?: string;
  year?: number;
  thumbnailUrl?: string;
}

/** Values offered to the form. Absent = the source does not know. */
export interface MetadataFields {
  title?: string;
  description?: string;
  /** Only "es" is filled in without the admin asking for it. */
  descriptionLanguage?: "es" | "en";
  type?: MediaType;
  year?: number;
  rating?: number;
  duration?: string;
  status?: MediaStatus;
  genres?: string[];
  posterUrl?: string;
  altTitles?: string[];
  studios?: string[];
  directors?: string[];
  cast?: string[];
  ageRating?: number;
  trailerYoutubeId?: string;
}

/**
 * A TMDB entry that may be the chosen anime. AniList and TMDB share no id, so
 * the pairing is a guess the admin confirms.
 */
export interface SpanishMatch {
  id: number;
  title?: string;
  originalTitle: string;
  year?: number;
  /** In Spanish, or absent. */
  description?: string;
  thumbnailUrl?: string;
  /** AniList has no ratings by age, and TMDB's trailers may be in Spanish. */
  ageRating?: number;
  trailerYoutubeId?: string;
  /** Close enough to be picked without asking. */
  confident: boolean;
}
