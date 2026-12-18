/* oxlint-disable -- vendored jpvocab-engine, kept in its own style */
/**
 * Quiz-blank selection and per-token display info.
 */
import { hasKanji, toHiragana } from "./kana.js";
import type { Sentence, Token } from "./types.js";

export type BlankKind = "english" | "kanji" | "kana";
export type BlankMode = "normal" | BlankKind;

export interface BlankChoice {
  mode: BlankMode;
}

export interface SelectBlanksOptions {
  /** Average number of blankable (content) tokens between blanks. Default 4. */
  interval?: number;
  /** Max +/- random deviation of each gap, in blankable tokens. Default 1. */
  jitter?: number;
  /** Blank styles allowed. Default ['english', 'kanji']. */
  kinds?: readonly BlankKind[];
  /** Seed for the deterministic PRNG. Number or string (e.g. sentence id). Default 0. */
  seed?: number | string;
}

/** 32-bit FNV-1a hash, for turning a string seed into a number. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, deterministic PRNG returning [0, 1). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applicableKinds(tok: Token, kinds: readonly BlankKind[]): BlankKind[] {
  return kinds.filter((k) => {
    if (k === "kanji") return hasKanji(tok.surface);
    if (k === "english") return tok.gloss !== null && tok.gloss.trim() !== "";
    return true; // kana: always possible
  });
}

/**
 * Pick which tokens become blanks. Deterministic for a given (tokens, opts).
 * Only tokens with `blankable: true` and at least one applicable kind are blanked.
 * Returns one entry per token, in order.
 */
export function selectBlanks(
  tokens: readonly Token[],
  opts: SelectBlanksOptions = {},
): BlankChoice[] {
  const interval = Math.max(1, Math.round(opts.interval ?? 4));
  const jitter = Math.max(0, Math.round(opts.jitter ?? 1));
  const kinds = opts.kinds ?? ["english", "kanji"];
  const seedNum =
    typeof opts.seed === "string" ? hashSeed(opts.seed) : (opts.seed ?? 0);
  const rng = createRng(seedNum);
  const randInt = (lo: number, hi: number) =>
    lo + Math.floor(rng() * (hi - lo + 1));
  const nextGap = () => Math.max(1, interval + randInt(-jitter, jitter));

  const out: BlankChoice[] = tokens.map(() => ({ mode: "normal" }));
  // Random phase so the first blank is not always at the same index.
  let countdown = randInt(1, nextGap());
  tokens.forEach((tok, i) => {
    if (!tok.blankable) return;
    const usable = applicableKinds(tok, kinds);
    if (usable.length === 0) return;
    countdown--;
    if (countdown > 0) return;
    out[i] = { mode: usable[randInt(0, usable.length - 1)]! };
    countdown = nextGap();
  });
  return out;
}

export interface RubySegment {
  base: string;
  /** Reading over this base, or null for kana that needs no furigana. */
  rt: string | null;
}

export interface TokenDisplay {
  /** What to show in the word slot. */
  prompt: string;
  /** Full reading to show above the prompt, or null. */
  furigana: string | null;
  /** Finer ruby split with okurigana separated (e.g. 飲[の]みます). null when furigana is null. */
  ruby: RubySegment[] | null;
  /** Kana the player must type (Token.reading). */
  target: string;
  isBlank: boolean;
  /** 'none' for normal tokens; otherwise the blank style. */
  hintKind: "none" | BlankKind;
  /** Gloss, always passed through for tooltips/results. */
  gloss: string | null;
}

/** Split surface/reading into ruby segments by trimming shared kana prefix/suffix. */
export function rubySegments(surface: string, reading: string): RubySegment[] {
  const s = toHiragana(surface);
  const r = toHiragana(reading);
  let pre = 0;
  while (
    pre < s.length &&
    pre < r.length &&
    s[pre] === r[pre] &&
    !hasKanji(s[pre]!)
  )
    pre++;
  let suf = 0;
  while (
    suf < s.length - pre &&
    suf < r.length - pre &&
    s[s.length - 1 - suf] === r[r.length - 1 - suf] &&
    !hasKanji(s[s.length - 1 - suf]!)
  )
    suf++;
  const segs: RubySegment[] = [];
  if (pre > 0) segs.push({ base: surface.slice(0, pre), rt: null });
  const midBase = surface.slice(pre, surface.length - suf);
  const midRt = reading.slice(pre, reading.length - suf);
  if (midBase) segs.push({ base: midBase, rt: midRt || null });
  if (suf > 0)
    segs.push({ base: surface.slice(surface.length - suf), rt: null });
  return segs;
}

const KANA_PLACEHOLDER = "＿";

/** Per-token render info for a sentence given blank choices from selectBlanks. */
export function buildDisplay(
  sentence: Pick<Sentence, "tokens">,
  blanks?: readonly BlankChoice[],
): TokenDisplay[] {
  return sentence.tokens.map((tok, i) => {
    const mode: BlankMode = blanks?.[i]?.mode ?? "normal";
    const needsFuri = hasKanji(tok.surface);
    const base = { target: tok.reading, gloss: tok.gloss };
    switch (mode) {
      case "english":
        return {
          ...base,
          prompt: tok.gloss ?? KANA_PLACEHOLDER.repeat(tok.reading.length),
          furigana: null,
          ruby: null,
          isBlank: true,
          hintKind: "english",
        };
      case "kanji":
        return {
          ...base,
          prompt: tok.surface,
          furigana: null,
          ruby: null,
          isBlank: true,
          hintKind: "kanji",
        };
      case "kana":
        return {
          ...base,
          prompt: KANA_PLACEHOLDER.repeat(tok.reading.length),
          furigana: null,
          ruby: null,
          isBlank: true,
          hintKind: "kana",
        };
      default:
        return {
          ...base,
          prompt: tok.surface,
          furigana: needsFuri ? tok.reading : null,
          ruby: needsFuri ? rubySegments(tok.surface, tok.reading) : null,
          isBlank: false,
          hintKind: "none",
        };
    }
  });
}
