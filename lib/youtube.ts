const ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * The video id in whatever the admin pastes: a watch, short, embed or youtu.be
 * link, or the id itself. Only the id is ever stored, so what ends up as the
 * `src` of the trailer's <iframe> is always built here.
 */
export function youtubeIdFrom(value: string): string | null {
  const text = value.trim();
  if (ID.test(text)) return text;

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const [first, second] = url.pathname.split("/").filter(Boolean);
  const id =
    host === "youtu.be"
      ? first
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? first === "watch"
          ? url.searchParams.get("v")
          : ["embed", "shorts", "live", "v"].includes(first)
            ? second
            : null
        : null;
  return id && ID.test(id) ? id : null;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** The host allowed by `frame-src` in next.config.ts: no cookies until it plays. */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&hl=es`;
}
