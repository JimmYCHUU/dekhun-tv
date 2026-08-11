/**
 * Shared Bengali → Latin slug generation.
 *
 * This replaces three divergent copies (articles, categories, tags), each with
 * a different and incomplete consonant map. The category copy in particular
 * omitted ~19 consonants, so a name like `ঘোষণা` transliterated to the empty
 * string — which then collided against the `@unique` constraint and surfaced
 * as a raw 500.
 *
 * Design rules:
 *  - Every Bengali codepoint that can appear in a name has a mapping.
 *  - The result is never empty: `slugify` falls back rather than returning ''.
 *  - Uniqueness is the caller's job, via `ensureUniqueSlug`, which probes the
 *    database instead of blindly appending a timestamp. Timestamp suffixes were
 *    the reason every article edit minted a brand-new URL.
 */

/** Independent vowels. */
const VOWELS: Record<string, string> = {
  অ: 'o',
  আ: 'a',
  ই: 'i',
  ঈ: 'i',
  উ: 'u',
  ঊ: 'u',
  ঋ: 'ri',
  এ: 'e',
  ঐ: 'oi',
  ও: 'o',
  ঔ: 'ou',
};

/** Dependent vowel signs (matras). */
const VOWEL_SIGNS: Record<string, string> = {
  'া': 'a', // া
  'ি': 'i', // ি
  'ী': 'i', // ী
  'ু': 'u', // ু
  'ূ': 'u', // ূ
  'ৃ': 'ri', // ৃ
  'ে': 'e', // ে
  'ৈ': 'oi', // ৈ
  'ো': 'o', // ো
  'ৌ': 'ou', // ৌ
};

/** Consonants, including the ones the previous maps dropped. */
const CONSONANTS: Record<string, string> = {
  ক: 'k',
  খ: 'kh',
  গ: 'g',
  ঘ: 'gh',
  ঙ: 'ng',
  চ: 'ch',
  ছ: 'chh',
  জ: 'j',
  ঝ: 'jh',
  ঞ: 'n',
  ট: 't',
  ঠ: 'th',
  ড: 'd',
  ঢ: 'dh',
  ণ: 'n',
  ত: 't',
  থ: 'th',
  দ: 'd',
  ধ: 'dh',
  ন: 'n',
  প: 'p',
  ফ: 'ph',
  ব: 'b',
  ভ: 'bh',
  ম: 'm',
  য: 'j',
  র: 'r',
  ল: 'l',
  শ: 'sh',
  ষ: 'sh',
  স: 's',
  হ: 'h',
  ড়: 'r',
  ঢ়: 'rh',
  য়: 'y',
  ৎ: 't',
};

/** Bengali digits ০–৯. */
const DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

/** Nasalisation and visarga marks. */
const MARKS: Record<string, string> = {
  'ং': 'ng', // ং anusvara
  'ঃ': 'h', // ঃ visarga
  'ঁ': 'n', // ঁ candrabindu
};

const HASANT = '্'; // ্ — joins consonants, contributes no sound of its own

/** Transliterate a single Bengali string into Latin characters. */
function transliterateBengali(input: string): string {
  let out = '';
  for (const char of input) {
    if (char === HASANT) continue;
    out +=
      CONSONANTS[char] ??
      VOWELS[char] ??
      VOWEL_SIGNS[char] ??
      DIGITS[char] ??
      MARKS[char] ??
      char;
  }
  return out;
}

/**
 * Build a URL slug from arbitrary text (Bengali, Latin, or mixed).
 *
 * Returns an empty string only if there is genuinely nothing usable; callers
 * should pass a `fallback` so a slug is always produced.
 */
export function slugify(input: string, fallback = 'item'): string {
  const slug = transliterateBengali(String(input ?? ''))
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip combining diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
    .replace(/-+$/g, '');

  return slug || fallback;
}

/** True when the supplied string is already a well-formed slug. */
export function isValidSlug(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/**
 * Resolve a slug that does not collide with an existing row.
 *
 * `exists` reports whether a candidate is already taken; the caller supplies it
 * so this helper stays free of any Prisma coupling. `currentSlug` lets an
 * update keep its own slug rather than treating it as a collision.
 *
 * Suffixes are `-2`, `-3`, … which are stable and human-readable, unlike the
 * previous `Date.now().toString(36)` approach that produced a different slug on
 * every single save.
 */
export async function ensureUniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
  currentSlug?: string,
): Promise<string> {
  if (currentSlug && base === currentSlug) return currentSlug;

  let candidate = base;
  let counter = 2;

  // Bounded so a pathological `exists` can never spin forever.
  while (counter < 1000 && (await exists(candidate))) {
    if (currentSlug && candidate === currentSlug) return currentSlug;
    candidate = `${base}-${counter}`;
    counter += 1;
  }

  return candidate;
}
