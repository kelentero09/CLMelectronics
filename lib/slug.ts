import { slugify } from "@/lib/utils";

/**
 * Slugs are never typed by admins: they are made from the name, and a number is
 * added when the slug is already in use ("servo-drive", "servo-drive-2", ...).
 */

/** Slug for a name, short enough to leave room for a "-123" suffix. */
export function baseSlug(name: string, fallback: string): string {
  const base = slugify(name).slice(0, 110).replace(/-+$/, "");
  return base.length >= 2 ? base : fallback;
}

/** First of `base`, `base-2`, `base-3`... that is not in `taken`. */
export function pickUniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}
