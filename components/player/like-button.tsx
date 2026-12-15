"use client";

import { useState, useTransition } from "react";
import { Heart } from "lucide-react";

import { SignupPromptDialog } from "@/components/auth/signup-prompt-dialog";
import { Button } from "@/components/ui/button";
import { toggleVideoLike } from "@/lib/actions/likes";
import { formatLikesLabel } from "@/lib/text";
import { cn } from "@/lib/utils";

interface LikeButtonProps {
  mediaItemId: string;
  /** Omitted for a collection's own video: a movie, karaoke or especial. */
  episodeId?: string;
  likes: number;
  liked: boolean;
  /** False while nobody is signed in — the button turns into a way to do that. */
  canLike: boolean;
}

/**
 * The like on the video currently playing. Mounted with a key of that video's
 * id (see the player modal), so switching episodes gets a button that starts
 * from the new video's own state instead of syncing it through an effect.
 */
export function LikeButton({ mediaItemId, episodeId, likes, liked, canLike }: LikeButtonProps) {
  const [state, setState] = useState({ liked, likes });
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [promptOpen, setPromptOpen] = useState(false);

  if (!canLike) {
    return (
      <>
        <Button
          type="button"
          onClick={() => setPromptOpen(true)}
          variant="secondary"
          size="sm"
          className="shrink-0 bg-surface"
          title="Crea una cuenta para dar me gusta"
        >
          <Heart className="size-4 text-live" />
          {state.likes > 0 && <span>{state.likes}</span>}
          <span className="hidden sm:inline">Me gusta</span>
        </Button>
        <SignupPromptDialog
          open={promptOpen}
          onOpenChange={setPromptOpen}
          icon={Heart}
          title="¿Te gustó este video?"
          description="Crea una cuenta gratis para dar me gusta y tener todos tus favoritos en un solo lugar."
        />
      </>
    );
  }

  function toggle() {
    const previous = state;

    // Flipped before the round trip: the count is one number on a button, and
    // waiting on the network to move it makes the click feel broken.
    setState({ liked: !previous.liked, likes: previous.likes + (previous.liked ? -1 : 1) });
    setError(null);

    startTransition(async () => {
      const result = await toggleVideoLike(mediaItemId, episodeId);

      if (result.error) {
        setState(previous);
        setError(result.error);
        return;
      }

      setState({ liked: result.liked, likes: result.likes });
    });
  }

  return (
    <Button
      type="button"
      onClick={toggle}
      disabled={isPending}
      variant="secondary"
      size="sm"
      className={cn(
        "shrink-0 bg-surface",
        state.liked && "bg-live text-live-foreground shadow-live hover:bg-live/85"
      )}
      aria-pressed={state.liked}
      title={error ?? formatLikesLabel(state.likes)}
    >
      <Heart className={cn("size-4", state.liked ? "fill-current" : "text-live")} />
      {state.likes > 0 && <span>{state.likes}</span>}
      <span className="hidden sm:inline">{state.liked ? "Te gusta" : "Me gusta"}</span>
    </Button>
  );
}
