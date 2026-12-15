"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { Bookmark, Heart, History } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { loginPath } from "@/lib/url";
import { cn } from "@/lib/utils";

interface SignupPromptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The icon of the action they tried: a heart for a like, a bookmark for "Ver después". */
  icon: LucideIcon;
  title: string;
  description: string;
}

const PERKS: { icon: LucideIcon; label: string }[] = [
  { icon: Heart, label: "Tus me gusta" },
  { icon: Bookmark, label: "Ver después" },
  { icon: History, label: "Tu historial" },
];

/**
 * Shown to a visitor without an account who taps something that needs one
 * (a like, "Ver después"): what an account keeps for them, and the way in.
 */
export function SignupPromptDialog({
  open,
  onOpenChange,
  icon: Icon,
  title,
  description,
}: SignupPromptDialogProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Back to this very video once they sign in: the open player is part of the URL.
  const query = searchParams.toString();
  const loginHref = loginPath(query ? `${pathname}?${query}` : pathname);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden bg-surface-low p-0 ring-border sm:max-w-md">
        <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/15 blur-3xl" />

        <div className="relative flex flex-col items-center gap-4 px-6 pb-2 pt-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-glow">
            <Icon className="size-7" />
          </span>
          <div className="flex flex-col gap-2">
            <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>

          <ul className="flex w-full justify-center gap-2">
            {PERKS.map(({ icon: PerkIcon, label }) => (
              <li
                key={label}
                className="flex flex-1 flex-col items-center gap-1.5 rounded-xl bg-surface p-3 ring-1 ring-border"
              >
                <PerkIcon className="size-4 text-primary" />
                <span className="text-xs text-muted-foreground">{label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex flex-col gap-2 px-6 pb-6 pt-2">
          <Link
            href="/register"
            onClick={() => onOpenChange(false)}
            className={cn(buttonVariants(), "h-10 w-full font-semibold")}
          >
            Registrarse gratis
          </Link>
          <p className="text-center text-xs text-muted-foreground">
            ¿Ya tienes cuenta?{" "}
            <Link
              href={loginHref}
              onClick={() => onOpenChange(false)}
              className="font-semibold text-primary transition-colors hover:text-neon"
            >
              Inicia sesión
            </Link>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
