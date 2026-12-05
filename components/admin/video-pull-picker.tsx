"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  listPullableVideos,
  type PullableCollection,
  type PullableVideo,
} from "@/lib/actions/pull-videos";
import { formatStreamDate } from "@/lib/stream-date";
import { cn } from "@/lib/utils";
import { MEDIA_TYPE_TAGS } from "@/types/media";

interface VideoPullPickerProps {
  /** The collection being edited; absent while it is being created. */
  mediaItemId?: string;
  /** Keys (`episode:<id>` / `item:<id>`) already staged in the form. */
  takenKeys: string[];
  onAdd: (videos: PullableVideo[]) => void;
  onClose: () => void;
}

/**
 * Searches every collection of the catalog for videos to bring into this one.
 * Picking only stages the move: the video leaves its current collection when
 * the form is saved — and a single-movie collection, left empty, is deleted.
 */
export function VideoPullPicker({ mediaItemId, takenKeys, onAdd, onClose }: VideoPullPickerProps) {
  const [query, setQuery] = useState("");
  const [collections, setCollections] = useState<PullableCollection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, PullableVideo>>({});
  const [isLoading, startLoading] = useTransition();

  // Debounced so typing a title doesn't fire one request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      startLoading(async () => {
        const result = await listPullableVideos(query, mediaItemId);
        if (result.error) {
          setError(result.error);
          setCollections(null);
        } else {
          setError(null);
          setCollections(result.collections ?? []);
        }
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, mediaItemId]);

  const taken = new Set(takenKeys);
  const selectedList = Object.values(selected);

  function toggle(video: PullableVideo) {
    setSelected((current) => {
      const next = { ...current };
      if (next[video.key]) delete next[video.key];
      else next[video.key] = video;
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Busca en todas las colecciones. Los videos que elijas se moverán aquí al guardar; una
          película suelta que traigas se elimina como colección aparte.
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cerrar
        </Button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar colección por título…"
          className="pl-8"
          aria-label="Buscar colección por título"
          autoFocus
        />
      </div>

      {isLoading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Buscando…
        </p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {collections && collections.length === 0 && !error && !isLoading && (
        <p className="text-sm text-muted-foreground">Ninguna colección coincide.</p>
      )}

      {collections && collections.length > 0 && (
        <div className="flex max-h-96 flex-col gap-4 overflow-y-auto">
          {collections.map((collection) => (
            <div key={collection.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-foreground">{collection.title}</span>
                <Badge variant="outline">{MEDIA_TYPE_TAGS[collection.type]}</Badge>
                {!collection.published && <Badge variant="outline">Borrador</Badge>}
                {collection.singleVideo && (
                  <Badge variant="secondary">Se eliminará como colección al guardar</Badge>
                )}
              </div>

              <div className="flex flex-col gap-1">
                {collection.videos.map((video) => {
                  const alreadyTaken = taken.has(video.key);
                  const isSelected = Boolean(selected[video.key]);
                  return (
                    <button
                      key={video.key}
                      type="button"
                      disabled={alreadyTaken}
                      onClick={() => toggle(video)}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-md border px-2 py-1.5 text-left text-sm transition-colors",
                        alreadyTaken
                          ? "cursor-not-allowed border-dashed border-border text-muted-foreground"
                          : "border-border hover:border-primary",
                        isSelected && "border-primary bg-primary/10"
                      )}
                    >
                      <span className="truncate">{video.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {alreadyTaken
                          ? "ya añadido"
                          : [formatStreamDate(video.streamedAt), video.duration]
                              .filter(Boolean)
                              .join(" · ")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedList.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">
            {selectedList.length} video{selectedList.length === 1 ? "" : "s"} seleccionado
            {selectedList.length === 1 ? "" : "s"}
          </span>
          <Button
            type="button"
            onClick={() => {
              onAdd(selectedList);
              setSelected({});
            }}
          >
            Añadir a esta colección
          </Button>
        </div>
      )}
    </div>
  );
}
