/**
 * Every country rates on a scale of its own ("B15", "16", "TV-MA"); the catalog
 * keeps one number, the minimum age. Codes that name no age (the US "PG") are
 * left out rather than guessed.
 */
const AGES: Record<string, Record<string, number>> = {
  MX: { AA: 0, A: 0, B: 12, "B-15": 15, B15: 15, C: 18, D: 18 },
  ES: {
    A: 0, AI: 0, APTA: 0, TP: 0, ERI: 0, "A/I": 0, "7": 7, "7/I": 7, "10": 10, "12": 12,
    "13": 13, "16": 16, "18": 18, X: 18,
  },
  US: {
    G: 0, "PG-13": 13, R: 17, "NC-17": 18,
    "TV-Y": 0, "TV-Y7": 7, "TV-G": 0, "TV-14": 14, "TV-MA": 17,
  },
};

/**
 * The middle one of what the three countries say (the higher of two), taking
 * each country's strictest rating. Not simply the first: TMDB is edited by its
 * users, and a single wrong entry would label "Attack on Titan", an "A" in
 * Mexico and 16 or more everywhere else, as suitable for everyone.
 */
export function minimumAge(ratings: { country: string; code: string }[]): number | undefined {
  const ages = Object.entries(AGES)
    .map(([country, codes]) =>
      Math.max(
        ...ratings
          .filter((rating) => rating.country === country)
          .map((rating) => codes[rating.code.trim().toUpperCase()] ?? -1)
      )
    )
    .filter((age) => age >= 0)
    .sort((a, b) => a - b);
  return ages[Math.floor(ages.length / 2)];
}
