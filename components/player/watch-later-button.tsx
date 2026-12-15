"use client";

import { useState, useTransition } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";

import { SignupPromptDialog } from "@/components/auth/signup-prompt-dialog";
import { Button } from "@/components/ui/button";
import { toggleWatchLater } from "@/lib/actions/watch-later";
import { cn } from "@/lib/utils";

interface WatchLaterButtonProps {
  mediaItemId: string;
  /** Omitted for a collection's own video: a movie, karaoke or especial. */
  episodeId?: string;
  saved: boolean;
  /** False while nobody is signed in — the button turns into a way to do that. */
  canSave: boolean;
}

/**
 * Puts the video currently playing on the "Ver después" list. Keyed by that
 * video's id in the player, like the like button beside it, so switching
 * episodes gets a button that starts from the new video's own state.
 */
export function WatchLaterButton({ mediaItemId, episodeId, saved, canSave }: WatchLaterButtonProps) {
  const [isSaved, setIsSaved] = useState(saved);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [promptOpen, setPromptOpen] = useState(false);

  if (!canSave) {
    return (
      <>
        <Button
          type="button"
          onClick={() => setPromptOpen(true)}
          variant="secondary"
          size="sm"
          className="shrink-0 bg-surface"
          aria-label="Ver después"
          title="Crea una cuenta para guardar videos"
        >
          <Bookmark className="size-4" />
          <span className="hidden sm:inline">Ver después</span>
        </Button>
        <SignupPromptDialog
          open={promptOpen}
          onOpenChange={setPromptOpen}
          icon={Bookmark}
          title="Guárdalo para después"
          description="Crea una cuenta gratis para armar tu lista de «Ver después» y retomar tus videos cuando quieras."
        />
      </>
    );
  }

  function toggle() {
    const previous = isSaved;

    // Flipped before the round trip, for the same reason as a like.
    setIsSaved(!previous);
    setError(null);

    startTransition(async () => {
      const result = await toggleWatchLater(mediaItemId, episodeId);

      if (result.error) {
        setIsSaved(previous);
        setError(result.error);
        return;
      }

      setIsSaved(result.saved);
    });
  }

  const Icon = isSaved ? BookmarkCheck : Bookmark;

  return (
    <Button
      type="button"
      onClick={toggle}
      disabled={isPending}
      variant="secondary"
      size="sm"
      className={cn("shrink-0 bg-surface", isSaved && "bg-primary/15 text-primary hover:bg-primary/25")}
      aria-pressed={isSaved}
      // Without the visible label on a phone, this is what says what it does.
      aria-label="Ver después"
      title={error ?? (isSaved ? "En tu lista de Ver después — quitar" : "Guardar para ver después")}
    >
      <Icon className={cn("size-4", isSaved && "fill-current")} />
      <span className="hidden sm:inline">Ver después</span>
    </Button>
  );
}
