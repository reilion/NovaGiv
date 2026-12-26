/** 117 -> "1h 57m", 24 -> "24m" — the way durations are typed in the admin form. */
export function formatMinutes(minutes: number | null | undefined): string | undefined {
  if (!minutes || minutes <= 0) return undefined;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** Kana, kanji or hangul: a title nobody searching in Spanish will type. */
export function hasCjk(value: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(value);
}

/** Case, accents and punctuation folded away, to compare titles across sites. */
export function titleKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}
