// Text normalization for answer comparison. Pure, no browser deps.

export interface NormalizeOptions {
  /** Ignore diacritics and punctuation (Easy only). */
  fold?: boolean;
}

/** Remove text in (...) and [...] (optional parts). */
export function stripParentheses(text: string): string {
  let prev = '';
  let out = text;
  // Repeat to handle nested brackets.
  while (out !== prev) {
    prev = out;
    out = out.replace(/\([^()]*\)/g, ' ').replace(/\[[^[\]]*\]/g, ' ');
  }
  return out;
}

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

const EXTRA_FOLDS: Record<string, string> = { ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', ß: 'ss', æ: 'ae', œ: 'oe', đ: 'd' };

/** Remove diacritics (ą->a, ł->l, é->e ...). */
export function foldDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[łŁøØßæœđ]/g, (c) => EXTRA_FOLDS[c] ?? c);
}

/** Remove punctuation: apostrophes vanish (don't -> dont), other marks become spaces. */
export function stripPunctuation(text: string): string {
  return text.replace(/['’‘`´]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ');
}

const LEADING_TO = /^to\s+(?=\S)/;
const LEADING_ARTICLE = /^(a|an|the)\s+(?=\S)/;

/** Strip a leading "to " (verbs) and a leading article (nouns). */
export function stripLeadingParticles(text: string): string {
  let out = text.replace(LEADING_TO, '');
  out = out.replace(LEADING_ARTICLE, '');
  return out;
}

/**
 * Normalize a single answer alternative for comparison:
 * lower case, trim, collapse whitespace, drop parenthesized text, leading "to"/article,
 * and optionally fold diacritics and punctuation.
 */
export function normalizeAnswer(text: string, options: NormalizeOptions = {}): string {
  let out = text.normalize('NFC').toLowerCase();
  out = stripParentheses(out);
  out = collapseWhitespace(out);
  if (options.fold) {
    out = collapseWhitespace(stripPunctuation(foldDiacritics(out)));
  }
  out = stripLeadingParticles(out);
  return collapseWhitespace(out);
}

/**
 * Split an answer field into alternatives on "/" and ";" (outside parentheses).
 * "motorway (BrE) / highway (AmE)" -> ["motorway (BrE)", "highway (AmE)"].
 * "to dispatch/despatch" -> ["to dispatch", "to despatch"] (leading "to" carried over).
 */
export function splitAlternatives(field: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of field) {
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    if ((ch === '/' || ch === ';') && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  const cleaned = parts.map((p) => collapseWhitespace(p)).filter((p) => p.length > 0);
  // Carry a leading "to " from the first alternative to bare single-word followers (to dispatch/despatch).
  const first = cleaned[0];
  if (first && /^to\s/i.test(first)) {
    for (let i = 1; i < cleaned.length; i++) {
      if (!/^to\s/i.test(cleaned[i]) && !/\s/.test(cleaned[i])) cleaned[i] = `to ${cleaned[i]}`;
    }
  }
  return cleaned;
}

/** Display form of an alternative: without parenthesized notes. */
export function displayAlternative(alt: string): string {
  return collapseWhitespace(stripParentheses(alt));
}

/** Key used to detect identical words (import duplicates, merge fallback). */
export function wordKey(text: string): string {
  return splitAlternatives(text)
    .map((a) => normalizeAnswer(a, { fold: true }))
    .filter(Boolean)
    .sort()
    .join('|');
}

/** Do two answer fields share any accepted alternative? */
export function alternativesOverlap(a: string, b: string): boolean {
  const setA = new Set(splitAlternatives(a).map((x) => normalizeAnswer(x, { fold: true })));
  for (const alt of splitAlternatives(b)) {
    if (setA.has(normalizeAnswer(alt, { fold: true }))) return true;
  }
  return false;
}
