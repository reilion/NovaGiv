"use server";

import { requireAdminClient } from "@/lib/auth";
import { isOptionalUuid } from "@/lib/validation/ids";
import type { MediaType } from "@/types/media";

/**
 * The pool a movie collection can pull videos from: ANY other collection, not
 * just the ones sharing an ok.ru channel (see channel-collections.ts for that
 * narrower picker). This is how several movies — each imported on its own, or
 * sitting in a channel of unrelated streams — end up in a single collection.
 */

export interface PullableVideo {
  /** Unique within the picker: `episode:<id>` or `item:<id>`. */
  key: string;
  title: string;
  okRuEmbedUrl: string;
  duration?: string;
  thumbnailUrl?: string;
  streamedAt?: string;
  /** Set for an entry of another collection's list: that row moves out on save. */
  claimedFromEpisodeId?: string;
  /** Set for a single-video collection: it is merged in and deleted on save. */
  claimedFromMediaItemId?: string;
}

export interface PullableCollection {
  id: string;
  title: string;
  type: MediaType;
  published: boolean;
  /** True when the collection IS one video — taking it deletes the collection. */
  singleVideo: boolean;
  videos: PullableVideo[];
}

export interface PullableResult {
  collections?: PullableCollection[];
  error?: string;
}

interface Row {
  id: string;
  title: string;
  type: MediaType;
  published: boolean;
  poster_url: string;
  okru_embed_url: string | null;
  duration: string | null;
  first_streamed_at: string | null;
  episodes:
    | {
        id: string;
        episode_number: number;
        season_number: number | null;
        title: string;
        okru_embed_url: string;
        duration: string | null;
        thumbnail_url: string | null;
        streamed_at: string | null;
      }[]
    | null;
}

const PAGE_SIZE = 20;

/** `%` and `_` are wildcards to ILIKE; a title containing them is matched literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Collections whose title matches `query` (the most recent ones when it is
 * empty), with the videos each could hand over. `excludeId` is the collection
 * being edited — absent while it is still being created.
 */
export async function listPullableVideos(
  query: string,
  excludeId?: string
): Promise<PullableResult> {
  const supabase = await requireAdminClient();

  if (typeof query !== "string" || query.length > 200 || !isOptionalUuid(excludeId)) {
    return { error: "Búsqueda no válida." };
  }

  let request = supabase
    .from("media_items")
    // prettier-ignore
    .select("id, title, type, published, poster_url, okru_embed_url, duration, first_streamed_at, episodes(id, episode_number, season_number, title, okru_embed_url, duration, thumbnail_url, streamed_at)")
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);

  const term = query.trim();
  if (term) request = request.ilike("title", `%${escapeLike(term)}%`);
  if (excludeId) request = request.neq("id", excludeId);

  const { data, error } = await request;
  if (error) return { error: error.message };

  const collections = (data as Row[])
    .map((row): PullableCollection => {
      const episodes = row.episodes ?? [];

      if (episodes.length === 0) {
        return {
          id: row.id,
          title: row.title,
          type: row.type,
          published: row.published,
          singleVideo: true,
          videos: row.okru_embed_url
            ? [
                {
                  key: `item:${row.id}`,
                  title: row.title,
                  okRuEmbedUrl: row.okru_embed_url,
                  duration: row.duration ?? undefined,
                  thumbnailUrl: row.poster_url || undefined,
                  streamedAt: row.first_streamed_at ?? undefined,
                  claimedFromMediaItemId: row.id,
                },
              ]
            : [],
        };
      }

      return {
        id: row.id,
        title: row.title,
        type: row.type,
        published: row.published,
        singleVideo: false,
        videos: [...episodes]
          .sort(
            (a, b) =>
              (a.season_number ?? 0) - (b.season_number ?? 0) ||
              a.episode_number - b.episode_number
          )
          .map((episode) => ({
            key: `episode:${episode.id}`,
            title: episode.title,
            okRuEmbedUrl: episode.okru_embed_url,
            duration: episode.duration ?? undefined,
            thumbnailUrl: episode.thumbnail_url ?? undefined,
            streamedAt: episode.streamed_at ?? undefined,
            claimedFromEpisodeId: episode.id,
          })),
      };
    })
    .filter((collection) => collection.videos.length > 0);

  return { collections };
}
