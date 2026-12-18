/* oxlint-disable -- vendored jpvocab-engine, kept in its own style */
/**
 * Target-aware romaji matcher, in the style of Japanese typing games.
 *
 * The target kana is split into "chunks" at every position: a chunk covers
 * 1-3 kana and has one romaji spelling (e.g. at the start of "っちゃ" there are
 * chunks "ccha", "tcha", "ttya", "xtu", ...). Typing is tracked as a set of
 * live parse states (kana position, partially typed chunk). A key is accepted
 * iff at least one state survives, i.e. the romaji typed so far is a prefix of
 * some valid romanization of the target.
 */
import {
  DOUBLE,
  N_BLOCKERS,
  N_FULL,
  SINGLE,
  SMALL,
  SMALL_TSU,
  toHiragana,
} from "./kana.js";

export interface FeedResult {
  /** false = key did not fit any romanization; nothing changed. */
  accepted: boolean;
  /** Prefix of the target (original script) that has been fully typed. */
  kanaDone: string;
  /** Romaji typed toward the next kana but not yet resolved. */
  pendingRomaji: string;
  /** True once the whole target has been typed (further valid keys like a final extra 'n' are still accepted). */
  complete: boolean;
}

export interface MatcherState extends FeedResult {
  target: string;
  /** Remaining kana of the target (original script) after kanaDone. */
  kanaRemaining: string;
  /** Everything accepted so far (romaji keys and kana pieces, in order). */
  typed: string;
  /** Accepted / rejected input count since creation (backspace does not change these). */
  correct: number;
  incorrect: number;
}

export interface Matcher {
  feed(key: string): FeedResult;
  /** Feed several characters; stops at the first rejected one. */
  feedString(s: string): FeedResult;
  /** Direct kana input (IME / kana keyboard). Katakana is normalized. */
  feedKana(kana: string): FeedResult;
  /** Undo the last accepted input. Returns the new state. */
  backspace(): FeedResult;
  reset(): void;
  state(): MatcherState;
  /** Remaining romaji along the preferred (Hepburn-first, shortest) path, not including pendingRomaji. */
  suggestedRomaji(): string;
}

interface Chunk {
  len: number; // kana consumed
  rom: string;
  cost: number; // for hints: length + 10 * rank
}

interface PState {
  pos: number;
  pending: string;
}

const RANK_WEIGHT = 10;
const DOUBLABLE = /^[bcdfghjkmpqrstvwyz]/;

function buildChunks(t: string): Chunk[][] {
  const n = t.length;
  const chunks: Chunk[][] = Array.from({ length: n + 1 }, () => []);
  const add = (i: number, len: number, rom: string, rank: number) => {
    const list = chunks[i]!;
    if (!list.some((c) => c.len === len && c.rom === rom)) {
      list.push({ len, rom, cost: rom.length + RANK_WEIGHT * rank });
    }
  };
  for (let i = n - 1; i >= 0; i--) {
    const ch = t[i]!;
    if (ch === "っ") {
      // doubled consonant of whatever chunk follows
      for (const c of chunks[i + 1] ?? []) {
        if (!DOUBLABLE.test(c.rom)) continue;
        const rank = Math.floor((c.cost - c.rom.length) / RANK_WEIGHT);
        add(i, c.len + 1, c.rom[0] + c.rom, rank);
        if (c.rom.startsWith("ch")) add(i, c.len + 1, "t" + c.rom, rank + 1);
      }
      SMALL_TSU.forEach((r, k) => add(i, 1, r, 1 + k));
      continue;
    }
    if (ch === "ん") {
      const next = t[i + 1];
      let rank = 0;
      if (next === undefined || !N_BLOCKERS.has(next)) add(i, 1, "n", rank++);
      for (const r of N_FULL) add(i, 1, r, rank++);
      continue;
    }
    const pair = t.slice(i, i + 2);
    const dbl = pair.length === 2 ? DOUBLE[pair] : undefined;
    if (dbl) dbl.forEach((r, k) => add(i, 2, r, k));
    const single = SINGLE[ch];
    if (single) {
      const base = SMALL.has(ch) ? 1 : 0;
      single.forEach((r, k) => add(i, 1, r, base + k));
    } else {
      add(i, 1, ch.toLowerCase(), 0); // unknown char (ASCII, etc.): type it literally
    }
  }
  return chunks;
}

function keyOf(s: PState): string {
  return s.pos + "|" + s.pending;
}

export function createMatcher(targetKana: string): Matcher {
  const original = targetKana;
  const t = toHiragana(targetKana);
  const n = t.length;
  const chunks = buildChunks(t);

  // best[pos] = cheapest romaji from pos to the end
  const best: { cost: number; rom: string }[] = new Array(n + 1);
  best[n] = { cost: 0, rom: "" };
  for (let i = n - 1; i >= 0; i--) {
    let b = { cost: Infinity, rom: "" };
    for (const c of chunks[i]!) {
      const rest = best[i + c.len];
      if (!rest) continue;
      const cost = c.cost + rest.cost;
      if (cost < b.cost) b = { cost, rom: c.rom + rest.rom };
    }
    best[i] = b;
  }

  const initial: PState[] = [{ pos: 0, pending: "" }];
  let states: PState[] = initial;
  let history: { states: PState[]; piece: string }[] = [];
  let typed = "";
  let correct = 0;
  let incorrect = 0;

  const isComplete = (ss: PState[]) =>
    ss.some((s) => s.pos === n && s.pending === "");

  const bestState = (): PState => {
    let b = states[0]!;
    for (const s of states) {
      if (
        s.pos > b.pos ||
        (s.pos === b.pos && s.pending.length < b.pending.length)
      )
        b = s;
    }
    return b;
  };

  const result = (accepted: boolean): FeedResult => {
    const b = bestState();
    return {
      accepted,
      kanaDone: original.slice(0, b.pos),
      pendingRomaji: b.pending,
      complete: isComplete(states),
    };
  };

  const commit = (next: PState[], piece: string): FeedResult => {
    if (next.length === 0) {
      incorrect++;
      return result(false);
    }
    history.push({ states, piece });
    states = next;
    typed += piece;
    correct++;
    return result(true);
  };

  const feed = (key: string): FeedResult => {
    if (key.length !== 1) {
      if (key.length === 0) return result(false);
      return feedString(key);
    }
    const k = key.toLowerCase();
    const next: PState[] = [];
    const seen = new Set<string>();
    const push = (s: PState) => {
      const id = keyOf(s);
      if (!seen.has(id)) {
        seen.add(id);
        next.push(s);
      }
    };
    for (const s of states) {
      if (s.pos >= n) continue;
      const q = s.pending + k;
      for (const c of chunks[s.pos]!) {
        if (c.rom === q) push({ pos: s.pos + c.len, pending: "" });
        else if (c.rom.startsWith(q)) push({ pos: s.pos, pending: q });
      }
    }
    return commit(next, k);
  };

  const feedString = (str: string): FeedResult => {
    let r = result(true);
    for (const ch of str) {
      r = feed(ch);
      if (!r.accepted) return r;
    }
    return r;
  };

  const feedKana = (kana: string): FeedResult => {
    const h = toHiragana(kana);
    if (h.length === 0) return result(false);
    const next: PState[] = [];
    const seen = new Set<string>();
    for (const s of states) {
      if (s.pending !== "") continue;
      if (t.startsWith(h, s.pos)) {
        const ns = { pos: s.pos + h.length, pending: "" };
        if (!seen.has(keyOf(ns))) {
          seen.add(keyOf(ns));
          next.push(ns);
        }
      }
    }
    return commit(next, kana);
  };

  const backspace = (): FeedResult => {
    const h = history.pop();
    if (h) {
      states = h.states;
      typed = typed.slice(0, typed.length - h.piece.length);
    }
    return result(true);
  };

  const reset = () => {
    states = initial;
    history = [];
    typed = "";
  };

  const state = (): MatcherState => {
    const r = result(true);
    return {
      ...r,
      target: original,
      kanaRemaining: original.slice(r.kanaDone.length),
      typed,
      correct,
      incorrect,
    };
  };

  const suggestedRomaji = (): string => {
    let bestCost = Infinity;
    let out = "";
    for (const s of states) {
      if (s.pending === "") {
        const b = best[s.pos]!;
        if (b.cost < bestCost) {
          bestCost = b.cost;
          out = b.rom;
        }
        continue;
      }
      for (const c of chunks[s.pos]!) {
        if (!c.rom.startsWith(s.pending) || c.rom === s.pending) continue;
        const rest = best[s.pos + c.len]!;
        const cost = c.cost + rest.cost;
        if (cost < bestCost) {
          bestCost = cost;
          out = c.rom.slice(s.pending.length) + rest.rom;
        }
      }
    }
    return out;
  };

  return {
    feed,
    feedString,
    feedKana,
    backspace,
    reset,
    state,
    suggestedRomaji,
  };
}

/** Convenience: is `romaji` a complete valid romanization of `targetKana`? */
export function isValidRomaji(targetKana: string, romaji: string): boolean {
  const m = createMatcher(targetKana);
  const r = m.feedString(romaji);
  return r.accepted && r.complete;
}

/** Convenience: preferred romaji for a kana string (e.g. のみます -> nomimasu). */
export function romanize(kana: string): string {
  return createMatcher(kana).suggestedRomaji();
}
