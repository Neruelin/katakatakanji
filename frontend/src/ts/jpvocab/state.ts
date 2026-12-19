import { createSignal } from "solid-js";
import { cachedFetchJson } from "../utils/json-data";
import {
  buildDisplay,
  hasKanji,
  type BlankChoice,
  type BlankKind,
  type Corpus,
  type Sentence,
  type Token,
  type TokenDisplay,
} from "./engine";
import { getJpVocabSettings } from "./settings";
import { foldPunctuation } from "./punctuation";
import type { GlossInfo } from "./gloss";
import { getTestSettings } from "../test/engine/test-settings";

export const JP_VOCAB_LANGUAGE = "japanese_vocab";

/** A test word of the japanese vocab language: one token of a sentence. */
export type JpWord = {
  token: Token;
  display: TokenDisplay;
  sentence: Sentence;
  /** nth sentence of the test, from 0 */
  sentenceOrdinal: number;
  tokenIndex: number;
  /** punctuation shown around the word but not typed (punctuation off) */
  leading: string;
  trailing: string;
};

let corpus: Corpus | undefined;

export async function loadJpVocabCorpus(): Promise<Corpus> {
  corpus ??= await cachedFetchJson<Corpus>("/jpvocab/corpus.json");
  if (corpus.sentences.length === 0) {
    throw new Error("Japanese vocab corpus is empty");
  }
  return corpus;
}

// test words by word index, and the planned ones not handed out yet
let words: JpWord[] = [];
let queue: JpWord[] = [];
let sentenceCount = 0;
let recentIds: string[] = [];

// bumped when the words are replaced, the renderer re-reads them
const [getWordsVersion, setWordsVersion] = createSignal(0);
export { getWordsVersion };

export function getJpWord(index: number): JpWord | undefined {
  getWordsVersion();
  return words[index];
}

export function getAllJpWords(): readonly JpWord[] {
  getWordsVersion();
  return words;
}

function pickSentence(): Sentence {
  const sentences = (corpus as Corpus).sentences;
  let sentence = sentences[Math.floor(Math.random() * sentences.length)];
  for (let i = 0; i < 50 && recentIds.includes(sentence?.id ?? ""); i++) {
    sentence = sentences[Math.floor(Math.random() * sentences.length)];
  }
  const picked = sentence as Sentence;
  recentIds.push(picked.id);
  if (recentIds.length > Math.min(30, Math.floor(sentences.length / 2))) {
    recentIds.shift();
  }
  return picked;
}

// content words left until the next blank, across the sentences of a test
let blankCountdown = 0;

function nextBlankGap(interval: number, random: () => number): number {
  // 1 and 2 are exact; larger ones get +-1 jitter, so the blanks don't fall
  // into a rhythm
  const jitter = interval > 2 ? Math.floor(random() * 3) - 1 : 0;
  return Math.max(1, interval + jitter);
}

function usableBlankKinds(token: Token, kinds: BlankKind[]): BlankKind[] {
  return kinds.filter((kind) =>
    kind === "kanji"
      ? hasKanji(token.surface)
      : (token.gloss ?? "").trim() !== "",
  );
}

/**
 * Blanks every ~interval content words, counted across the sentences of the
 * test (the engine's selectBlanks restarts per sentence).
 */
export function chooseBlanks(
  tokens: readonly Token[],
  interval: number,
  kinds: BlankKind[],
  random: () => number = Math.random,
): BlankChoice[] {
  return tokens.map((token): BlankChoice => {
    if (interval <= 0 || !token.blankable) return { mode: "normal" };
    const usable = usableBlankKinds(token, kinds);
    if (usable.length === 0) return { mode: "normal" };
    blankCountdown--;
    if (blankCountdown > 0) return { mode: "normal" };
    blankCountdown = nextBlankGap(interval, random);
    return { mode: usable[Math.floor(random() * usable.length)] as BlankKind };
  });
}

/** A new test: the first blank comes within the first interval words. */
export function resetBlankCountdown(
  interval: number,
  random: () => number = Math.random,
): void {
  // exact intervals start on the first content word
  if (interval <= 2) {
    blankCountdown = interval <= 0 ? 0 : 1;
    return;
  }
  blankCountdown = 1 + Math.floor(random() * interval);
}

function planSentence(): number {
  const sentence = pickSentence();
  const settings = getJpVocabSettings();
  const kinds: BlankKind[] = [];
  if (settings.blankEnglish) kinds.push("english");
  if (settings.blankKanji) kinds.push("kanji");
  const blanks = chooseBlanks(sentence.tokens, settings.blankInterval, kinds);
  const display = buildDisplay(sentence, blanks);
  const ordinal = sentenceCount++;
  const folded = foldPunctuation(
    sentence.tokens,
    getTestSettings().punctuation,
  );
  for (const { tokenIndex, leading, trailing } of folded) {
    queue.push({
      token: sentence.tokens[tokenIndex] as Token,
      display: display[tokenIndex] as TokenDisplay,
      sentence,
      sentenceOrdinal: ordinal,
      tokenIndex,
      leading,
      trailing,
    });
  }
  return folded.length;
}

let plannedTotal: number | undefined;
let plannedSentences: number | undefined;

/** Words mode: the number of sentences the test was planned with. */
export function getPlannedSentences(): number | undefined {
  return plannedSentences;
}

/**
 * New test words. `sentences`: plan that many sentences up front (words
 * mode), otherwise sentences are planned as the words are needed. A repeated
 * test keeps the words: the generator repeats them by index.
 * @returns the planned token count, or undefined
 */
export async function resetJpVocabWords(options: {
  sentences: number | undefined;
  repeated: boolean;
}): Promise<number | undefined> {
  await loadJpVocabCorpus();
  resetJpVocabTypingState();
  if (options.repeated && words.length > 0) return plannedTotal;
  words = [];
  queue = [];
  sentenceCount = 0;
  plannedTotal = undefined;
  plannedSentences = undefined;
  resetBlankCountdown(getJpVocabSettings().blankInterval);
  setWordsVersion((v) => v + 1);
  const { sentences } = options;
  if (sentences === undefined || sentences <= 0) return undefined;
  let total = 0;
  for (let i = 0; i < sentences; i++) total += planSentence();
  plannedTotal = total;
  plannedSentences = sentences;
  return total;
}

/** The test word at `index`, planning the next sentence when needed. */
export function nextJpWord(index: number): JpWord {
  if (queue.length === 0) planSentence();
  const word = queue.shift() as JpWord;
  words[index] = word;
  return word;
}

// per word typing state, for hints and the results
const [getWrongKeys, setWrongKeys] = createSignal<Record<number, number>>({});
const [getPendingRomaji, setPendingRomaji] = createSignal<{
  index: number;
  romaji: string;
}>({ index: -1, romaji: "" });
const [getHint, setHint] = createSignal<{ index: number; romaji: string }>({
  index: -1,
  romaji: "",
});

// words whose romaji hint was shown (because of mistakes), by word index
const [getHintShown, setHintShown] = createSignal<Record<number, true>>({});

/**
 * Per occurrence, by test word index: `getWrongKeys()[i]` the wrong keys on
 * word i (undefined = none), `getHintShown()[i]` / `wasHintShown(i)` whether
 * its hint appeared. Every wrong key is also a Monkeytype incorrect input.
 */
export {
  getWrongKeys,
  getHintShown,
  getPendingRomaji,
  setPendingRomaji,
  getHint,
  setHint,
};

export function addWrongKey(index: number): number {
  const count = (getWrongKeys()[index] ?? 0) + 1;
  setWrongKeys((prev) => ({ ...prev, [index]: count }));
  return count;
}

export function markHintShown(index: number): void {
  if (getHintShown()[index] === true) return;
  setHintShown((prev) => ({ ...prev, [index]: true }));
}

export function wasHintShown(index: number): boolean {
  return getHintShown()[index] === true;
}

export function resetJpVocabTypingState(): void {
  setGlossPopup(null);
  setWrongKeys({});
  setHintShown({});
  setPendingRomaji({ index: -1, romaji: "" });
  setHint({ index: -1, romaji: "" });
}

/** The open click-to-translate popup, anchored to its word's element. */
export type GlossPopup = {
  index: number;
  info: GlossInfo;
  anchor: HTMLElement;
};
const [getGlossPopup, setGlossPopup] = createSignal<GlossPopup | null>(null);
export { getGlossPopup, setGlossPopup };

/** Any test input closes the click-to-translate popup. */
export function closeGlossPopup(): void {
  if (getGlossPopup() !== null) setGlossPopup(null);
}
