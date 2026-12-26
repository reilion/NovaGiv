"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarSearch, Film, ListOrdered, Plus, Scissors, Trash2 } from "lucide-react";

import { ChannelEpisodePicker } from "@/components/admin/channel-episode-picker";
import { ExtractEpisodeDialog } from "@/components/admin/extract-episode-dialog";
import { GenrePicker } from "@/components/admin/genre-picker";
import { MetadataAutofill, type AutofillValues } from "@/components/admin/metadata-autofill";
import { OkRuChannelPicker } from "@/components/admin/okru-channel-picker";
import { VideoPullPicker } from "@/components/admin/video-pull-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { extractEpisodeToCollection } from "@/lib/actions/channel-collections";
import type { ChannelSiblingEpisode } from "@/lib/actions/channel-collections";
import { upsertMediaItem } from "@/lib/actions/media";
import type { PullableVideo } from "@/lib/actions/pull-videos";
import { SELECTABLE_MEDIA_TYPES } from "@/lib/constants";
import type { GenreCount } from "@/lib/media-filter";
import { formatStreamDate, formatStreamRange, parseStreamTitle } from "@/lib/stream-date";
import { normalizeSearch, slugify } from "@/lib/text";
import { cn } from "@/lib/utils";
import { youtubeWatchUrl } from "@/lib/youtube";
import {
  canHoldVideoList,
  isMonthlyVariety,
  isEpisodic,
  MEDIA_STATUS_LABELS,
  MEDIA_TYPE_LABELS,
  type EpisodeInput,
  type MediaFormInput,
  type MediaItem,
  type MediaStatus,
  type MediaType,
  type OkRuChannelRef,
} from "@/types/media";

/** Prefill for a brand-new title — e.g. from the ok.ru import wizard. Ignored when `item` is set. */
interface MediaFormInitialValues {
  title?: string;
  type?: MediaType;
  posterUrl?: string;
  genres?: string[];
  published?: boolean;
  episodes?: EpisodeInput[];
  /** Channel the wizard imported from, so the new collection is linked from the start. */
  okruChannel?: OkRuChannelRef;
}

interface MediaFormProps {
  item?: MediaItem;
  initialValues?: MediaFormInitialValues;
  /** Genres already in the catalog, offered by the genre picker. */
  genreOptions?: GenreCount[];
}

interface EpisodeDraft extends EpisodeInput {
  key: string;
}

/** Names are edited one per line: a studio's may carry a comma ("Toei Animation Co., Ltd."). */
const toLines = (names: string[] | undefined) => (names ?? []).join("\n");
const fromLines = (text: string) =>
  text
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);

let draftKeySeq = 0;
function nextDraftKey() {
  draftKeySeq += 1;
  return `draft-${draftKeySeq}`;
}


export function MediaForm({ item, initialValues, genreOptions = [] }: MediaFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [detectResult, setDetectResult] = useState<string | null>(null);

  const [title, setTitle] = useState(item?.title ?? initialValues?.title ?? "");
  const [slug, setSlug] = useState(item?.slug ?? (initialValues?.title ? slugify(initialValues.title) : ""));
  const [slugTouched, setSlugTouched] = useState(Boolean(item));
  const [type, setType] = useState<MediaType>(item?.type ?? initialValues?.type ?? "movie");
  const [posterUrl, setPosterUrl] = useState(item?.posterUrl ?? initialValues?.posterUrl ?? "");
  const [genres, setGenres] = useState<string[]>(item?.genres ?? initialValues?.genres ?? []);
  const [year, setYear] = useState(item?.year?.toString() ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [rating, setRating] = useState(item?.rating?.toString() ?? "");
  const [duration, setDuration] = useState(item?.duration ?? "");
  const [altTitles, setAltTitles] = useState(toLines(item?.details?.altTitles));
  const [studios, setStudios] = useState(toLines(item?.details?.studios));
  const [directors, setDirectors] = useState(toLines(item?.details?.directors));
  const [cast, setCast] = useState(toLines(item?.details?.cast));
  const [ageRating, setAgeRating] = useState(item?.details?.ageRating?.toString() ?? "");
  const [trailer, setTrailer] = useState(
    item?.details?.trailerYoutubeId ? youtubeWatchUrl(item.details.trailerYoutubeId) : ""
  );
  const [okRuEmbedUrl, setOkRuEmbedUrl] = useState(item?.okRuEmbedUrl ?? "");
  // Single-video collections (a movie extracted from a channel, say) keep the
  // stream date here; episodic ones derive it from their episodes.
  const [streamedAt, setStreamedAt] = useState(item?.firstStreamedAt?.slice(0, 10) ?? "");
  const [status, setStatus] = useState<MediaStatus>(item?.status ?? "ongoing");
  const [published, setPublished] = useState(item?.published ?? initialValues?.published ?? true);
  const [okruChannel, setOkruChannel] = useState<OkRuChannelRef | null>(() => {
    if (item?.okruChannelId) {
      return {
        id: item.okruChannelId,
        name: item.okruChannelName ?? item.okruChannelId,
        url: item.okruChannelUrl,
      };
    }
    return initialValues?.okruChannel ?? null;
  });
  const [episodes, setEpisodes] = useState<EpisodeDraft[]>(() => {
    if (item?.episodes) {
      return item.episodes.map((episode) => ({
        key: episode.id,
        seasonNumber: episode.seasonNumber,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        okRuEmbedUrl: episode.okRuEmbedUrl,
        duration: episode.duration,
        thumbnailUrl: episode.thumbnailUrl,
        streamedAt: episode.streamedAt,
      }));
    }
    if (initialValues?.episodes) {
      return initialValues.episodes.map((episode) => ({
        key: nextDraftKey(),
        seasonNumber: episode.seasonNumber,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        okRuEmbedUrl: episode.okRuEmbedUrl,
        duration: episode.duration,
        thumbnailUrl: episode.thumbnailUrl,
        streamedAt: episode.streamedAt,
      }));
    }
    return [];
  });

  // Splitting a channel into several collections: which episode is being
  // pulled out, and whether the "take episodes from a sibling" panel is open.
  const [extractingKey, setExtractingKey] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isExtracting, startExtracting] = useTransition();
  const [isPickingEpisodes, setIsPickingEpisodes] = useState(false);
  const [isPullingVideos, setIsPullingVideos] = useState(false);

  // A movie collection may hold several movies: then it plays from the same
  // list a series does, instead of from its own single embed.
  const [multiVideo, setMultiVideo] = useState(
    () => (item?.episodes?.length ?? initialValues?.episodes?.length ?? 0) > 0
  );

  const episodic = isEpisodic(type);
  const multiMovie = canHoldVideoList(type) && multiVideo;
  /** Whether the collection is edited (and saved) as a list of videos. */
  const usesList = episodic || multiMovie;
  const variety = isMonthlyVariety(type);
  const entryNoun = multiMovie ? "película" : variety ? "stream" : "episodio";

  const missingDateCount = episodes.filter((episode) => !episode.streamedAt).length;

  // Mirrors what upsertMediaItem derives, so the admin sees the range that
  // will actually be stored.
  const streamRange = useMemo(() => {
    const dates = episodes
      .map((episode) => episode.streamedAt?.trim())
      .filter((value): value is string => Boolean(value))
      .sort();
    return formatStreamRange(dates[0], dates[dates.length - 1]);
  }, [episodes]);

  // Read-only: a cut only ever happens through the extract dialog, which
  // redirects away from this page, so nothing here ever writes to this list.
  const cutEpisodes = useMemo(
    () =>
      [...(item?.cutEpisodes ?? [])].sort(
        (a, b) => (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) || a.episodeNumber - b.episodeNumber
      ),
    [item?.cutEpisodes]
  );

  function handleTitleChange(value: string) {
    setTitle(value);
    if (!slugTouched) setSlug(slugify(value));
  }

  /** Fields the autofill panel should not overwrite unless told to. */
  const filledFields = (
    [
      ["title", title],
      ["description", description],
      ["year", year],
      ["rating", rating],
      ["duration", duration],
      ["posterUrl", posterUrl],
      ["genres", genres.length > 0],
      ["altTitles", altTitles.trim()],
      ["studios", studios.trim()],
      ["directors", directors.trim()],
      ["cast", cast.trim()],
      ["ageRating", ageRating],
      ["trailerYoutubeId", trailer.trim()],
      // Always has a value; it was only *chosen* on a saved or imported title.
      ["type", item || initialValues?.type],
      ["status", item],
    ] as const
  )
    .filter(([, value]) => Boolean(value))
    .map(([name]) => name);

  function applyMetadata(values: AutofillValues) {
    if (values.title !== undefined) handleTitleChange(values.title);
    if (values.description !== undefined) setDescription(values.description);
    if (values.year !== undefined) setYear(String(values.year));
    if (values.rating !== undefined) setRating(String(values.rating));
    if (values.duration !== undefined) setDuration(values.duration);
    if (values.status !== undefined) setStatus(values.status);
    if (values.posterUrl !== undefined) setPosterUrl(values.posterUrl);
    if (values.altTitles !== undefined) setAltTitles(toLines(values.altTitles));
    if (values.studios !== undefined) setStudios(toLines(values.studios));
    if (values.directors !== undefined) setDirectors(toLines(values.directors));
    if (values.cast !== undefined) setCast(toLines(values.cast));
    if (values.ageRating !== undefined) setAgeRating(String(values.ageRating));
    if (values.trailerYoutubeId !== undefined) {
      setTrailer(youtubeWatchUrl(values.trailerYoutubeId));
    }
    if (values.type !== undefined) {
      setType(values.type);
      // A movie without this switch drops its video list on save.
      if (canHoldVideoList(values.type) && episodes.length > 0) setMultiVideo(true);
    }
    if (values.genres) {
      // Keep the catalog's own spelling of a genre, and add rather than replace.
      const merged = new Map(genres.map((genre) => [normalizeSearch(genre.trim()), genre]));
      for (const genre of values.genres) {
        const key = normalizeSearch(genre);
        const known = genreOptions.find((option) => normalizeSearch(option.genre.trim()) === key);
        if (!merged.has(key)) merged.set(key, known?.genre ?? genre);
      }
      setGenres([...merged.values()]);
    }
  }

  function addEpisode() {
    const lastEpisode = episodes[episodes.length - 1];
    setEpisodes([
      ...episodes,
      {
        key: nextDraftKey(),
        seasonNumber: lastEpisode?.seasonNumber,
        episodeNumber: (lastEpisode?.episodeNumber ?? 0) + 1,
        title: "",
        okRuEmbedUrl: "",
        duration: "",
      },
    ]);
  }

  function updateEpisode(key: string, patch: Partial<EpisodeDraft>) {
    setEpisodes((current) => current.map((ep) => (ep.key === key ? { ...ep, ...patch } : ep)));
  }

  function removeEpisode(key: string) {
    setEpisodes((current) => current.filter((ep) => ep.key !== key));
  }

  /** Closes the gaps left by episodes moved to another collection. */
  function renumberEpisodes() {
    setEpisodes((current) => {
      const counters = new Map<number | null, number>();
      return current.map((episode) => {
        const season = episode.seasonNumber ?? null;
        const next = (counters.get(season) ?? 0) + 1;
        counters.set(season, next);
        return { ...episode, episodeNumber: next };
      });
    });
  }

  /**
   * Videos taken from another collection of the same channel. They're only
   * staged here: `claimedFromEpisodeId` tells the save to delete the original
   * row, so the video ends up in one collection and not two.
   */
  function addEpisodesFromChannel(picked: ChannelSiblingEpisode[]) {
    setEpisodes((current) => {
      const lastEpisode = current[current.length - 1];
      let nextNumber = (lastEpisode?.episodeNumber ?? 0) + 1;
      return [
        ...current,
        ...picked.map((episode) => ({
          key: nextDraftKey(),
          seasonNumber: lastEpisode?.seasonNumber,
          episodeNumber: nextNumber++,
          title: episode.title,
          okRuEmbedUrl: episode.okRuEmbedUrl,
          duration: episode.duration,
          thumbnailUrl: episode.thumbnailUrl,
          streamedAt: episode.streamedAt,
          claimedFromEpisodeId: episode.id,
        })),
      ];
    });
  }

  /**
   * Videos taken from any other collection of the catalog. Same staging as
   * above; a single-movie collection brought in is merged and deleted on save.
   */
  function addPulledVideos(picked: PullableVideo[]) {
    setEpisodes((current) => {
      const lastEpisode = current[current.length - 1];
      let nextNumber = (lastEpisode?.episodeNumber ?? 0) + 1;
      return [
        ...current,
        ...picked.map((video) => ({
          key: nextDraftKey(),
          seasonNumber: multiMovie ? undefined : lastEpisode?.seasonNumber,
          episodeNumber: nextNumber++,
          title: video.title,
          okRuEmbedUrl: video.okRuEmbedUrl,
          duration: video.duration,
          thumbnailUrl: video.thumbnailUrl,
          streamedAt: video.streamedAt,
          claimedFromEpisodeId: video.claimedFromEpisodeId,
          claimedFromMediaItemId: video.claimedFromMediaItemId,
        })),
      ];
    });
  }

  /**
   * Turns a single movie into a collection of movies and back. The video the
   * form already holds becomes the first entry of the list (and the only entry
   * goes back to being the single video), so nothing typed is lost either way.
   */
  function handleMultiVideoChange(next: boolean) {
    setError(null);
    if (next) {
      if (episodes.length === 0 && okRuEmbedUrl.trim()) {
        setEpisodes([
          {
            key: nextDraftKey(),
            episodeNumber: 1,
            title: title.trim() || "Película 1",
            okRuEmbedUrl,
            duration: duration || undefined,
            streamedAt: streamedAt || undefined,
          },
        ]);
      }
      setMultiVideo(true);
      return;
    }

    if (episodes.length > 1) {
      setError(
        "Para volver a una sola película deja un solo video en la lista (quita o extrae los demás)."
      );
      return;
    }
    const only = episodes[0];
    if (only) {
      if (only.claimedFromEpisodeId || only.claimedFromMediaItemId) {
        setError("Ese video viene de otra colección: guarda primero o quítalo de la lista.");
        return;
      }
      setOkRuEmbedUrl(only.okRuEmbedUrl);
      setDuration(only.duration ?? "");
      setStreamedAt(only.streamedAt?.slice(0, 10) ?? "");
    }
    setEpisodes([]);
    setIsPullingVideos(false);
    setMultiVideo(false);
  }

  /**
   * Backfill for collections saved before stream dates existed: their episode
   * titles usually still are the raw ok.ru name ("2026-07-14 23-13-15"), so
   * the date can be recovered from there. Only fills episodes that have no
   * date yet, and tidies the title the same way the importer does. Applied to
   * form state only — nothing is written until the admin saves.
   */
  function detectDatesFromTitles() {
    let found = 0;
    let missing = 0;

    setEpisodes((current) =>
      current.map((episode) => {
        if (episode.streamedAt) return episode;

        const { streamedAt, cleanTitle } = parseStreamTitle(episode.title);
        if (!streamedAt) {
          missing += 1;
          return episode;
        }

        found += 1;
        return {
          ...episode,
          streamedAt,
          title: cleanTitle || formatStreamDate(streamedAt) || episode.title,
        };
      })
    );

    setDetectResult(
      found === 0
        ? `No se encontró ninguna fecha en los títulos${
            missing ? ` (${missing} sin fecha)` : ""
          }. Complétalas a mano abajo.`
        : `${found} fecha${found === 1 ? "" : "s"} detectada${found === 1 ? "" : "s"}` +
            `${missing ? ` · ${missing} sin fecha en el título` : ""}. Revisa y guarda.`
    );
  }

  /** The form as the server expects it — shared by "guardar" and by extracting an episode. */
  function currentInput(): MediaFormInput {
    return {
      id: item?.id,
      title,
      slug,
      type,
      posterUrl,
      genres: genres.map((genre) => genre.trim()).filter(Boolean),
      year: year ? Number(year) : undefined,
      description: description || undefined,
      rating: rating ? Number(rating) : undefined,
      duration: usesList ? undefined : duration || undefined,
      okRuEmbedUrl: usesList ? undefined : okRuEmbedUrl || undefined,
      status: episodic ? status : undefined,
      streamedAt: usesList ? undefined : streamedAt || undefined,
      published,
      okruChannel,
      cutEpisodes: item?.cutEpisodes ?? [],
      details: {
        altTitles: fromLines(altTitles),
        studios: fromLines(studios),
        directors: fromLines(directors),
        cast: fromLines(cast),
        ageRating: ageRating ? Number(ageRating) : undefined,
        trailerYoutubeId: trailer.trim() || undefined,
      },
      episodes: usesList
        ? episodes.map((episode) => ({
            seasonNumber: episode.seasonNumber,
            episodeNumber: episode.episodeNumber,
            title: episode.title,
            okRuEmbedUrl: episode.okRuEmbedUrl,
            duration: episode.duration,
            thumbnailUrl: episode.thumbnailUrl,
            streamedAt: episode.streamedAt,
            claimedFromEpisodeId: episode.claimedFromEpisodeId,
            claimedFromMediaItemId: episode.claimedFromMediaItemId,
          }))
        : [],
    };
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (usesList && episodes.length === 0) {
      setError(`Añade al menos un${multiMovie ? "a" : ""} ${entryNoun}.`);
      return;
    }
    if (usesList && episodes.some((ep) => !ep.title.trim() || !ep.okRuEmbedUrl.trim())) {
      setError(`Cada ${entryNoun} necesita título y URL de embed.`);
      return;
    }
    if (!usesList && !okRuEmbedUrl.trim()) {
      setError("La URL de embed es obligatoria.");
      return;
    }

    startTransition(async () => {
      const result = await upsertMediaItem(currentInput());
      if (result?.error) setError(result.error);
    });
  }

  /**
   * Pulls one episode out into a collection of its own. The action saves this
   * collection too — otherwise the video would exist in both places — and then
   * navigates to the new one.
   */
  function handleExtract(values: { title: string; type: MediaType }) {
    const episodeIndex = episodes.findIndex((episode) => episode.key === extractingKey);
    if (episodeIndex === -1) return;

    setExtractError(null);
    startExtracting(async () => {
      const result = await extractEpisodeToCollection({
        source: currentInput(),
        episodeIndex,
        title: values.title,
        type: values.type,
      });
      if (result?.error) setExtractError(result.error);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 pb-16">
      <MetadataAutofill
        currentTitle={title}
        currentType={type}
        filled={filledFields}
        onApply={applyMetadata}
      />

      <Card>
        <CardHeader>
          <CardTitle>Datos generales</CardTitle>
          <CardDescription>Información base del título, visible en el catálogo.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 sm:col-span-2">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">Publicado</span>
              <span className="text-xs text-muted-foreground">
                Apagado = borrador, oculto del catálogo público hasta que lo actives.
              </span>
            </div>
            <Switch checked={published} onCheckedChange={setPublished} />
          </div>

          <Field label="Título" htmlFor="title" className="sm:col-span-2">
            <Input
              id="title"
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              required
            />
          </Field>

          <Field label="Slug (URL)" htmlFor="slug">
            <Input
              id="slug"
              value={slug}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(event.target.value);
              }}
              required
            />
          </Field>

          <Field label="Tipo" htmlFor="type">
            <Select value={type} onValueChange={(value) => setType(value as MediaType)}>
              <SelectTrigger id="type" className="w-full">
                <SelectValue>{MEDIA_TYPE_LABELS[type]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {/* A hidden type stays listed for a collection that already has it. */}
                {(SELECTABLE_MEDIA_TYPES.includes(type)
                  ? SELECTABLE_MEDIA_TYPES
                  : [...SELECTABLE_MEDIA_TYPES, type]
                ).map((value) => (
                  <SelectItem key={value} value={value}>
                    {MEDIA_TYPE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Año" htmlFor="year">
            <Input
              id="year"
              type="number"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            />
          </Field>

          <Field label="Calificación (0-10)" htmlFor="rating">
            <Input
              id="rating"
              type="number"
              min={0}
              max={10}
              step={0.1}
              value={rating}
              onChange={(event) => setRating(event.target.value)}
            />
          </Field>

          <Field
            label="Géneros"
            htmlFor="genres"
            hint="Elige de la lista o escribe uno nuevo y pulsa «Crear género»."
            className="sm:col-span-2"
          >
            <GenrePicker id="genres" value={genres} onChange={setGenres} options={genreOptions} />
          </Field>

          <Field
            label="URL del póster"
            htmlFor="posterUrl"
            hint="Debe alojarse en Supabase Storage o un dominio permitido en next.config.ts (images.remotePatterns)."
            className="sm:col-span-2"
          >
            <Input
              id="posterUrl"
              value={posterUrl}
              onChange={(event) => setPosterUrl(event.target.value)}
              placeholder="https://..."
              required
            />
          </Field>

          <Field label="Descripción" htmlFor="description" className="sm:col-span-2">
            <Textarea
              id="description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ficha</CardTitle>
          <CardDescription>
            Opcional. En la ficha pública, cada nombre enlaza a todo lo que tengas suyo en el
            catálogo.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Otros títulos"
            htmlFor="altTitles"
            hint="En otros idiomas o abreviado, uno por línea. Se muestran en la ficha (los tres primeros a la vista) y el buscador también los usa."
            className="sm:col-span-2"
          >
            <Textarea
              id="altTitles"
              value={altTitles}
              onChange={(event) => setAltTitles(event.target.value)}
              rows={4}
            />
          </Field>
          <Field label="Estudio" htmlFor="studios" hint="Un nombre por línea.">
            <Textarea
              id="studios"
              value={studios}
              onChange={(event) => setStudios(event.target.value)}
              rows={2}
            />
          </Field>
          <Field
            label="Dirección"
            htmlFor="directors"
            hint="Un nombre por línea. En una serie, quienes la crearon."
          >
            <Textarea
              id="directors"
              value={directors}
              onChange={(event) => setDirectors(event.target.value)}
              rows={2}
            />
          </Field>
          <Field
            label="Reparto o voces"
            htmlFor="cast"
            hint="Un nombre por línea."
            className="sm:col-span-2"
          >
            <Textarea
              id="cast"
              value={cast}
              onChange={(event) => setCast(event.target.value)}
              rows={4}
            />
          </Field>
          <Field
            label="Edad mínima"
            htmlFor="ageRating"
            hint="0 = todo público. Vacío = sin clasificar."
          >
            <Input
              id="ageRating"
              type="number"
              min={0}
              max={21}
              value={ageRating}
              onChange={(event) => setAgeRating(event.target.value)}
            />
          </Field>
          <Field label="Tráiler (YouTube)" htmlFor="trailer">
            <Input
              id="trailer"
              value={trailer}
              onChange={(event) => setTrailer(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Canal de ok.ru</CardTitle>
          <CardDescription>
            De dónde salió esta colección. <code>pnpm okru:sync</code> se guía por este
            canal (no por el título), así que puedes renombrarla aquí sin perder la
            referencia: las siguientes sincronizaciones solo añadirán los videos nuevos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OkRuChannelPicker
            value={okruChannel}
            onChange={setOkruChannel}
            savedChannelId={item?.okruChannelId}
            isPrimary={item?.okruChannelPrimary}
          />
        </CardContent>
      </Card>

      {canHoldVideoList(type) && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div className="flex items-start gap-3">
            <Film className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                Colección de varias películas
              </span>
              <span className="text-xs text-muted-foreground">
                Agrupa varias películas (una saga, por ejemplo) en una sola tarjeta. Puedes
                traerlas de cualquier otra colección del catálogo.
              </span>
            </div>
          </div>
          <Switch checked={multiVideo} onCheckedChange={handleMultiVideoChange} />
        </div>
      )}

      {usesList ? (
        <Card>
          <CardHeader>
            <CardTitle>{multiMovie ? "Películas" : variety ? "Streams del mes" : "Episodios"}</CardTitle>
            <CardDescription>
              {multiMovie ? (
                <>
                  Se reproducen en este orden, como una lista. Usa «Traer videos de otra
                  colección» para sumar películas que ya están en el catálogo: se moverán
                  aquí al guardar.
                </>
              ) : variety ? (
                <>
                  Los streams sueltos del mes, sin una temática propia. Usa una colección por
                  mes (p. ej. «Variados · Diciembre 2026») y trae aquí los videos con «Traer
                  videos de otra colección» o «Traer episodios del canal».
                </>
              ) : (
                <>
                  Se agrupan automáticamente por temporada en el reproductor. Deja el número
                  de temporada vacío si el título tiene una sola. Si el canal mezcla contenido
                  sin relación, el botón <Scissors className="inline size-3" /> de cada
                  episodio lo saca a una colección propia (una película, por ejemplo) sin
                  perder la referencia al canal.
                </>
              )}
              {streamRange && (
                <>
                  {" "}
                  Rango de emisión (calculado desde las fechas de abajo):{" "}
                  <strong className="text-foreground">{streamRange}</strong>.
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {episodic && (
              <Field label="Estado" htmlFor="status" className="max-w-xs">
                <Select value={status} onValueChange={(value) => setStatus(value as MediaStatus)}>
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue>{MEDIA_STATUS_LABELS[status]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ongoing">{MEDIA_STATUS_LABELS.ongoing}</SelectItem>
                    <SelectItem value="completed">{MEDIA_STATUS_LABELS.completed}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}

            <div className="flex flex-col gap-3">
              {episodes.map((episode) => (
                <div
                  key={episode.key}
                  className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3 sm:grid-cols-6"
                >
                  <Field
                    label="Temporada"
                    htmlFor={`season-${episode.key}`}
                    className={multiMovie ? "hidden" : undefined}
                  >
                    <Input
                      id={`season-${episode.key}`}
                      type="number"
                      min={1}
                      value={episode.seasonNumber ?? ""}
                      onChange={(event) =>
                        updateEpisode(episode.key, {
                          seasonNumber: event.target.value ? Number(event.target.value) : undefined,
                        })
                      }
                    />
                  </Field>
                  <Field
                    label={multiMovie ? "Orden #" : "Episodio #"}
                    htmlFor={`number-${episode.key}`}
                  >
                    <Input
                      id={`number-${episode.key}`}
                      type="number"
                      min={1}
                      value={episode.episodeNumber}
                      onChange={(event) =>
                        updateEpisode(episode.key, { episodeNumber: Number(event.target.value) })
                      }
                      required
                    />
                  </Field>
                  <Field
                    label="Título"
                    htmlFor={`title-${episode.key}`}
                    className={cn("col-span-2", multiMovie ? "sm:col-span-3" : "sm:col-span-2")}
                  >
                    <Input
                      id={`title-${episode.key}`}
                      value={episode.title}
                      onChange={(event) => updateEpisode(episode.key, { title: event.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Duración" htmlFor={`duration-${episode.key}`}>
                    <Input
                      id={`duration-${episode.key}`}
                      value={episode.duration ?? ""}
                      onChange={(event) =>
                        updateEpisode(episode.key, { duration: event.target.value })
                      }
                      placeholder="24m"
                    />
                  </Field>
                  <Field label="Fecha del stream" htmlFor={`streamed-${episode.key}`}>
                    <Input
                      id={`streamed-${episode.key}`}
                      type="date"
                      // The stored value may carry a time; the date input only
                      // accepts YYYY-MM-DD, so show/keep just the day part.
                      value={episode.streamedAt?.slice(0, 10) ?? ""}
                      onChange={(event) =>
                        updateEpisode(episode.key, {
                          streamedAt: event.target.value || undefined,
                        })
                      }
                    />
                  </Field>
                  <div className="flex items-end justify-between gap-2 sm:col-span-6">
                    <Field
                      label="URL de embed (ok.ru)"
                      htmlFor={`embed-${episode.key}`}
                      hint="Si pegas el enlace normal (ok.ru/video/...) se convierte solo al guardar."
                      className="flex-1"
                    >
                      <Input
                        id={`embed-${episode.key}`}
                        value={episode.okRuEmbedUrl}
                        onChange={(event) =>
                          updateEpisode(episode.key, { okRuEmbedUrl: event.target.value })
                        }
                        placeholder="https://ok.ru/videoembed/..."
                        required
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="mb-0.5 shrink-0"
                      disabled={!item?.id || episodes.length < 2}
                      onClick={() => {
                        setExtractError(null);
                        setExtractingKey(episode.key);
                      }}
                      aria-label={`Extraer "${episode.title}" a una colección nueva`}
                      title={
                        !item?.id
                          ? "Guarda la colección antes de extraer episodios"
                          : episodes.length < 2
                            ? "Es el único episodio: cambia el tipo de esta colección en vez de extraerlo"
                            : "Extraer a una colección nueva (película, especial…)"
                      }
                    >
                      <Scissors className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="mb-0.5 shrink-0"
                      onClick={() => removeEpisode(episode.key)}
                      aria-label={`Eliminar ${entryNoun}`}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>

                  {(episode.claimedFromEpisodeId || episode.claimedFromMediaItemId) && (
                    <div className="col-span-2 sm:col-span-6">
                      <Badge variant="secondary">
                        {episode.claimedFromMediaItemId
                          ? "Se traerá de su propia colección al guardar (esa colección se eliminará)"
                          : "Se moverá desde otra colección al guardar"}
                      </Badge>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {cutEpisodes.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="label-caps text-outline">Episodios cortados de esta colección</p>
                {cutEpisodes.map((cut, index) => (
                  <div
                    key={index}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border bg-surface-low p-3 text-sm"
                  >
                    <Scissors className="size-4 shrink-0 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {cut.seasonNumber ? `T${cut.seasonNumber} · ` : ""}Ep. {cut.episodeNumber}:{" "}
                      <span className="text-foreground">{cut.title}</span>
                    </span>
                    <Badge variant="secondary">
                      Cortado a{" "}
                      {cut.cutToMediaItemId ? (
                        <Link
                          href={`/admin/media/${cut.cutToMediaItemId}`}
                          className="underline underline-offset-2"
                        >
                          «{cut.cutToTitle}»
                        </Link>
                      ) : (
                        <>«{cut.cutToTitle}»</>
                      )}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={addEpisode}>
                <Plus className="size-4" />
                Añadir {entryNoun}
              </Button>
              {!isPullingVideos && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsPickingEpisodes(false);
                    setIsPullingVideos(true);
                  }}
                >
                  <Plus className="size-4" />
                  Traer videos de otra colección
                </Button>
              )}
              {item?.id && okruChannel && !isPickingEpisodes && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsPullingVideos(false);
                    setIsPickingEpisodes(true);
                  }}
                >
                  <Plus className="size-4" />
                  Traer episodios del canal
                </Button>
              )}
              {episodes.length > 1 && (
                <Button type="button" variant="outline" onClick={renumberEpisodes}>
                  <ListOrdered className="size-4" />
                  Renumerar
                </Button>
              )}
              {missingDateCount > 0 && (
                <Button type="button" variant="outline" onClick={detectDatesFromTitles}>
                  <CalendarSearch className="size-4" />
                  Detectar fechas desde los títulos ({missingDateCount})
                </Button>
              )}
            </div>
            {detectResult && <p className="text-sm text-muted-foreground">{detectResult}</p>}

            {isPickingEpisodes && item?.id && okruChannel && (
              <ChannelEpisodePicker
                mediaItemId={item.id}
                channelId={okruChannel.id}
                claimedEpisodeIds={episodes
                  .map((episode) => episode.claimedFromEpisodeId)
                  .filter((id): id is string => Boolean(id))}
                onAdd={addEpisodesFromChannel}
                onClose={() => setIsPickingEpisodes(false)}
              />
            )}

            {isPullingVideos && (
              <VideoPullPicker
                mediaItemId={item?.id}
                takenKeys={episodes.flatMap((episode) => [
                  ...(episode.claimedFromEpisodeId ? [`episode:${episode.claimedFromEpisodeId}`] : []),
                  ...(episode.claimedFromMediaItemId ? [`item:${episode.claimedFromMediaItemId}`] : []),
                ])}
                onAdd={addPulledVideos}
                onClose={() => setIsPullingVideos(false)}
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Video</CardTitle>
            <CardDescription>
              Para películas, especiales/votaciones y karaokes (un solo embed).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Duración" htmlFor="duration">
              <Input
                id="duration"
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder="1h 52m"
              />
            </Field>
            <Field
              label="URL de embed (ok.ru)"
              htmlFor="okRuEmbedUrl"
              hint="Si pegas el enlace normal (ok.ru/video/...) se convierte solo al guardar."
            >
              <Input
                id="okRuEmbedUrl"
                value={okRuEmbedUrl}
                onChange={(event) => setOkRuEmbedUrl(event.target.value)}
                placeholder="https://ok.ru/videoembed/..."
              />
            </Field>
            <Field
              label="Fecha del stream"
              htmlFor="streamedAt"
              hint="Ordena y filtra el catálogo por fecha de emisión. Se rellena sola al extraer el video de un canal."
            >
              <Input
                id="streamedAt"
                type="date"
                value={streamedAt}
                onChange={(event) => setStreamedAt(event.target.value)}
              />
            </Field>
          </CardContent>
        </Card>
      )}

      {extractingKey && (
        <ExtractEpisodeDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setExtractingKey(null);
              setExtractError(null);
            }
          }}
          episodeTitle={episodes.find((episode) => episode.key === extractingKey)?.title ?? ""}
          channelName={okruChannel?.name}
          isPending={isExtracting}
          error={extractError}
          onConfirm={handleExtract}
        />
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Guardando…" : item ? "Guardar cambios" : "Crear título"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/admin")}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
