"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { Loader2, Search, WandSparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { loadMetadata, searchMetadata, type LoadedMetadata } from "@/lib/actions/metadata";
import { cn } from "@/lib/utils";
import { youtubeWatchUrl } from "@/lib/youtube";
import { ageRatingLabel, MEDIA_STATUS_LABELS, MEDIA_TYPE_TAGS, type MediaType } from "@/types/media";
import type { MetadataCandidate, MetadataFields, MetadataKind } from "@/types/metadata";

/** The form fields this panel can write to. */
export type AutofillValues = Omit<MetadataFields, "descriptionLanguage">;
type FieldName = keyof AutofillValues;

const KIND_LABELS: Record<MetadataKind, string> = {
  anime: "Anime",
  movie: "Película",
  series: "Serie",
};

const FIELD_LABELS: Record<FieldName, string> = {
  title: "Título",
  altTitles: "Otros títulos",
  description: "Descripción",
  type: "Tipo",
  year: "Año",
  rating: "Calificación",
  duration: "Duración",
  status: "Estado",
  genres: "Géneros",
  posterUrl: "Póster",
  studios: "Estudio",
  directors: "Dirección",
  cast: "Reparto",
  ageRating: "Edad",
  trailerYoutubeId: "Tráiler",
};
const FIELD_ORDER = Object.keys(FIELD_LABELS) as FieldName[];

interface MetadataAutofillProps {
  /** What the form holds now: seeds the search and the type of title to look for. */
  currentTitle: string;
  currentType: MediaType;
  /** Fields the admin already filled in; offered, but not ticked. */
  filled: FieldName[];
  onApply: (values: AutofillValues) => void;
}

function kindForType(type: MediaType): MetadataKind {
  return type === "movie" || type === "series" ? type : "anime";
}

function displayValue(name: FieldName, values: AutofillValues): string {
  if (name === "type") return values.type ? MEDIA_TYPE_TAGS[values.type] : "";
  if (name === "status") return values.status ? MEDIA_STATUS_LABELS[values.status] : "";
  if (name === "ageRating") {
    return values.ageRating !== undefined ? ageRatingLabel(values.ageRating) : "";
  }
  if (name === "trailerYoutubeId") {
    return values.trailerYoutubeId ? youtubeWatchUrl(values.trailerYoutubeId) : "";
  }
  const value = values[name];
  if (Array.isArray(value)) return value.join(", ");
  return String(value ?? "");
}

/**
 * Looks a title up in AniList/TMDB and offers its data field by field. It only
 * ever writes to the form: the admin reviews and saves as usual.
 */
export function MetadataAutofill({
  currentTitle,
  currentType,
  filled,
  onApply,
}: MetadataAutofillProps) {
  // Follow the form until the admin says otherwise.
  const [typedQuery, setTypedQuery] = useState<string | null>(null);
  const [pickedKind, setPickedKind] = useState<MetadataKind | null>(null);
  const query = typedQuery ?? currentTitle;
  const kind = pickedKind ?? kindForType(currentType);

  const [candidates, setCandidates] = useState<MetadataCandidate[] | null>(null);
  const [loaded, setLoaded] = useState<LoadedMetadata | null>(null);
  const [matchId, setMatchId] = useState<number | null>(null);
  /** Only the boxes the admin touched; the rest follow defaultChecked(). */
  const [checks, setChecks] = useState<Partial<Record<FieldName, boolean>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setCandidates(null);
    setLoaded(null);
    setMatchId(null);
    setChecks({});
    setMessage(null);
    setError(null);
  }

  function runSearch() {
    if (isPending) return;
    reset();
    startTransition(async () => {
      const result = await searchMetadata({ kind, query });
      if (result.error) setError(result.error);
      else setCandidates(result.candidates ?? []);
    });
  }

  function pick(candidate: MetadataCandidate) {
    setError(null);
    startTransition(async () => {
      const result = await loadMetadata({ kind, id: candidate.id });
      if (!result.data) {
        setError(result.error ?? "No se pudieron cargar los datos.");
        return;
      }
      setChecks({});
      setMatchId(result.data.matches.find((match) => match.confident)?.id ?? null);
      setLoaded(result.data);
    });
  }

  const match = loaded?.matches.find((candidate) => candidate.id === matchId);
  const { descriptionLanguage, ...base } = loaded?.fields ?? {};
  const values: AutofillValues = {
    ...base,
    title: match?.title ?? base.title,
    description: match?.description ?? base.description,
    ageRating: match?.ageRating ?? base.ageRating,
    trailerYoutubeId: match?.trailerYoutubeId ?? base.trailerYoutubeId,
  };
  const inEnglish = !match?.description && descriptionLanguage === "en";
  const offered = FIELD_ORDER.filter((name) => displayValue(name, values));

  function defaultChecked(name: FieldName): boolean {
    // In this catalog the status may describe the streams rather than the
    // original broadcast, so it is never assumed.
    if (name === "status") return false;
    if (name === "description" && inEnglish) return false;
    return !filled.includes(name);
  }
  const isChecked = (name: FieldName) => checks[name] ?? defaultChecked(name);
  const selected = offered.filter(isChecked);

  function apply() {
    onApply(Object.fromEntries(selected.map((name) => [name, values[name]])) as AutofillValues);
    reset();
    setMessage("Datos copiados al formulario. Revísalos y guarda.");
  }

  const animeYear = loaded?.fields.year;
  const differentYear =
    match?.year !== undefined && animeYear !== undefined && Math.abs(match.year - animeYear) > 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Autocompletar datos</CardTitle>
        <CardDescription>
          Busca el título en AniList (anime) o TMDB (películas, series y textos en español) y elige
          qué copiar al formulario. No se guarda nada hasta que tú guardes.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="group" aria-label="Qué buscar">
            {(Object.keys(KIND_LABELS) as MetadataKind[]).map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={kind === value ? "secondary" : "ghost"}
                aria-pressed={kind === value}
                disabled={isPending}
                onClick={() => {
                  setPickedKind(value);
                  // Ids of one source mean nothing in the other.
                  reset();
                }}
              >
                {KIND_LABELS[value]}
              </Button>
            ))}
          </div>
          <Input
            value={query}
            onChange={(event) => setTypedQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              // This input lives inside the media form: Enter must not save it.
              event.preventDefault();
              runSearch();
            }}
            placeholder="Título a buscar…"
            aria-label="Título a buscar"
            maxLength={200}
            className="min-w-48 flex-1"
          />
          <Button
            type="button"
            variant="outline"
            onClick={runSearch}
            disabled={isPending || query.trim().length < 2}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            Buscar
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}

        {candidates && !loaded && (
          <>
            {candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sin resultados. Prueba con el título original o en inglés.
              </p>
            ) : (
              <div className="grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
                {candidates.map((candidate) => (
                  <ResultButton
                    key={candidate.id}
                    {...candidate}
                    disabled={isPending}
                    onClick={() => pick(candidate)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {loaded && (
          <div className="flex flex-col gap-4">
            {loaded.notice && <p className="text-sm text-muted-foreground">{loaded.notice}</p>}

            {loaded.matches.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium text-foreground">
                  ¿Cuál es en TMDB? De ahí salen los textos en español, la edad y el
                  tráiler.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {loaded.matches.map((option) => (
                    <ResultButton
                      key={option.id}
                      title={option.title ?? option.originalTitle}
                      subtitle={option.description ? option.originalTitle : "Sin descripción en español"}
                      year={option.year}
                      thumbnailUrl={option.thumbnailUrl}
                      pressed={option.id === matchId}
                      onClick={() => setMatchId(option.id === matchId ? null : option.id)}
                    />
                  ))}
                </div>
                {differentYear && (
                  <p className="text-xs text-muted-foreground">
                    Los años no coinciden. TMDB junta todas las temporadas en una ficha, que es lo que
                    quieres si la colección también las junta; si no, comprueba que sea el mismo
                    anime.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {offered.map((name) => (
                <label key={name} className="flex cursor-pointer items-start gap-3 p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    checked={isChecked(name)}
                    onChange={(event) => setChecks({ ...checks, [name]: event.target.checked })}
                  />
                  <span className="w-24 shrink-0 font-medium text-foreground">
                    {FIELD_LABELS[name]}
                  </span>
                  <span className="min-w-0 flex-1 break-words whitespace-pre-line text-muted-foreground">
                    {name === "posterUrl" && values.posterUrl ? (
                      <Image
                        src={values.posterUrl}
                        alt="Póster propuesto"
                        width={80}
                        height={120}
                        unoptimized
                        className="rounded-md object-cover"
                      />
                    ) : (
                      displayValue(name, values)
                    )}
                  </span>
                  {name === "description" && inEnglish && <Badge variant="outline">En inglés</Badge>}
                  {filled.includes(name) && (
                    <Badge variant="outline">{name === "genres" ? "Se suman" : "Reemplaza"}</Badge>
                  )}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={apply} disabled={selected.length === 0}>
                <WandSparkles className="size-4" />
                Copiar al formulario ({selected.length})
              </Button>
              <Button type="button" variant="outline" onClick={() => setLoaded(null)}>
                Volver a los resultados
              </Button>
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Datos de AniList y TMDB. This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </p>
      </CardContent>
    </Card>
  );
}

function ResultButton({
  title,
  subtitle,
  year,
  thumbnailUrl,
  pressed,
  disabled,
  onClick,
}: Omit<MetadataCandidate, "id"> & {
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cn(
        "flex items-center gap-3 rounded-md border border-border p-2 text-left text-sm transition-colors hover:border-primary disabled:opacity-60",
        pressed && "border-primary bg-primary/10"
      )}
    >
      {thumbnailUrl ? (
        // Shown once at this size: not worth a billed transformation.
        <Image
          src={thumbnailUrl}
          alt=""
          width={40}
          height={60}
          unoptimized
          className="h-15 w-10 shrink-0 rounded object-cover"
        />
      ) : (
        <span className="h-15 w-10 shrink-0 rounded bg-muted" />
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-foreground">
          {title}
          {year ? ` (${year})` : ""}
        </span>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </span>
    </button>
  );
}
