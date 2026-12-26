"use client";

import { useState } from "react";
import { Clapperboard, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { normalizeSearch } from "@/lib/text";
import { youtubeEmbedUrl } from "@/lib/youtube";
import type { MediaItem } from "@/types/media";

/** An anime may carry fifteen or more, in as many scripts. */
const ALT_TITLES_SHOWN = 3;

/** Titles worth listing: not the one in the heading, nor the same one twice. */
function otherTitles(title: string, altTitles: string[]): string[] {
  const seen = new Set([normalizeSearch(title.trim())]);
  return altTitles.filter((alt) => {
    const key = normalizeSearch(alt.trim());
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Other titles, trailer and credits of a title. Draws nothing when it has none. */
export function TitleDetails({ item }: { item: MediaItem }) {
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [allTitles, setAllTitles] = useState(false);
  const { details } = item;
  if (!details) return null;

  const credits = [
    { label: "Estudio", names: details.studios },
    { label: item.type === "series" ? "Creación" : "Dirección", names: details.directors },
    { label: item.type === "anime" ? "Voces" : "Reparto", names: details.cast },
  ].filter(({ names }) => names.length > 0);

  const titles = otherTitles(item.title, details.altTitles);
  const hiddenTitles = titles.length - ALT_TITLES_SHOWN;

  if (credits.length === 0 && titles.length === 0 && !details.trailerYoutubeId) return null;

  return (
    <div className="flex flex-col gap-4">
      {titles.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="label-caps text-outline">También conocido como</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground/90">
            {(allTitles ? titles : titles.slice(0, ALT_TITLES_SHOWN)).map((title) => (
              // Isolated: an Arabic or Hebrew title must not reorder its neighbours.
              <li key={title} className="min-w-0 break-words">
                <bdi>{title}</bdi>
              </li>
            ))}
          </ul>
          {hiddenTitles > 0 && (
            <button
              type="button"
              onClick={() => setAllTitles((shown) => !shown)}
              aria-expanded={allTitles}
              className="w-fit text-sm font-medium text-primary hover:underline"
            >
              {allTitles ? "Ver menos" : `Ver ${hiddenTitles} más`}
            </button>
          )}
        </div>
      )}

      {details.trailerYoutubeId && (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            aria-expanded={trailerOpen}
            onClick={() => setTrailerOpen((open) => !open)}
          >
            {trailerOpen ? <X className="size-4" /> : <Clapperboard className="size-4" />}
            {trailerOpen ? "Cerrar tráiler" : "Ver tráiler"}
          </Button>
          {/* Mounted on demand: nobody contacts YouTube without asking for it. */}
          {trailerOpen && (
            <iframe
              src={youtubeEmbedUrl(details.trailerYoutubeId)}
              title={`Tráiler de ${item.title}`}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
              className="aspect-video w-full max-w-2xl rounded-lg bg-black"
            />
          )}
        </div>
      )}

      {credits.map(({ label, names }) => (
        <div key={label} className="flex flex-col gap-1.5">
          <p className="label-caps text-outline">{label}</p>
          <div className="flex flex-wrap gap-1.5">
            {names.map((name) => (
              // A full navigation on purpose: a soft one to "/" would leave the
              // dialog open, since the @modal slot keeps what it was showing.
              <a
                key={name}
                href={`/?${new URLSearchParams({ credit: name })}`}
                title={`Ver todo lo de ${name}`}
                className="rounded-lg bg-surface px-2.5 py-1 text-sm text-foreground transition-colors hover:bg-surface-high hover:text-primary"
              >
                {name}
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
