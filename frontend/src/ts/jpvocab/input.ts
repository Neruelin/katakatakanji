import { getConfig } from "../config/store";
import { emulateInsertText } from "../input/handlers/insert-text";
import { getCurrentInput } from "../test/engine/events/data";
import {
  getActiveWordIndex,
  getTestId,
  isTestActive,
  isTestFinished,
  isTestRestarting,
} from "../test/engine/state";
import * as TestWords from "../test/engine/test-words";
import { isComposing, setFocusMode } from "../states/test";
import { setWordInput } from "../states/words-render";
import * as TestLogic from "../test/test-logic";
import { createMatcher, type Matcher } from "./engine";
import {
  JP_VOCAB_LANGUAGE,
  addWrongKey,
  getHint,
  closeGlossPopup,
  getJpWord,
  markHintShown,
  setHint,
  setPendingRomaji,
} from "./state";
import { noteJpVocabKey } from "./learning/events";

/** wrong keys on a word before its romaji is hinted */
const HINT_AFTER_WRONG_KEYS = 2;

type ActiveMatcher = {
  testId: number;
  wordIndex: number;
  /** input length the matcher started at, it matches the rest of the word */
  baseLength: number;
  matcher: Matcher;
};

let active: ActiveMatcher | undefined;
// the word before, to swallow a key that still fits it (a trailing "n")
let previous: ActiveMatcher | undefined;

export function isJpVocabInputActive(): boolean {
  return getConfig.language === JP_VOCAB_LANGUAGE && getConfig.mode !== "zen";
}

function getMatcher(wordIndex: number, input: string): ActiveMatcher | null {
  const target = TestWords.words.get(wordIndex)?.text;
  if (target === undefined) return null;
  const testId = getTestId();
  if (active !== undefined && active.testId !== testId) {
    active = undefined;
    previous = undefined;
  }
  if (
    active?.wordIndex === wordIndex &&
    active.baseLength + active.matcher.state().kanaDone.length === input.length
  ) {
    return active;
  }
  if (active !== undefined && active.wordIndex !== wordIndex) {
    previous = active;
  }
  // new word, or the input changed under it (backspace, IME)
  active = {
    testId,
    wordIndex,
    baseLength: input.length,
    matcher: createMatcher(target.slice(input.length)),
  };
  return active;
}

function showPending(wordIndex: number, current: ActiveMatcher): void {
  const state = current.matcher.state();
  const isDone = state.complete && current.wordIndex !== wordIndex;
  setPendingRomaji({
    index: wordIndex,
    romaji: isDone ? "" : state.pendingRomaji,
  });
  if (getHint().index === wordIndex) {
    setHint({
      index: wordIndex,
      romaji: state.pendingRomaji + current.matcher.suggestedRomaji(),
    });
  }
}

function normalizeKey(key: string): string {
  return /^[A-Z]$/.test(key) ? key.toLowerCase() : key;
}

// keys are claimed in the keydown dispatch (before any await, so the default
// insert is prevented) and fed in order: scripted typing dispatches many keys
// in one task
let queue: Promise<void> = Promise.resolve();
let queued = 0;

/**
 * Physical keys are romaji: they go through the target aware matcher, the
 * kana it completes are inserted like typed text. A key that fits no
 * romanization of the word is inserted as is, to be counted as a mistake.
 * Synchronous: prevents the key's default and queues it.
 * @returns true if the key was claimed, the caller stops handling it
 */
export function claimJpVocabKeydown(
  event: KeyboardEvent,
  now: number,
): boolean {
  if (!isJpVocabInputActive()) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  // IME: the composition is inserted as kana by the normal input path
  if (event.isComposing || event.key === "Process" || isComposing()) {
    return false;
  }
  if (isTestFinished() || isTestRestarting()) return false;

  const key = event.key;
  closeGlossPopup();
  if (key === "Backspace") {
    // pending romaji is deleted here, a kana by the normal delete
    if (queued > 0 || !hasPendingRomaji()) {
      active = undefined;
      setPendingRomaji({ index: getActiveWordIndex(), romaji: "" });
      return false;
    }
  } else if (key.length !== 1) {
    return false;
  }

  event.preventDefault();
  // scripted typing still inserts the key: that insert is this key
  lastClaimedKey = key;
  setTimeout(() => (lastClaimedKey = null), 0);
  // words commit on their own
  if (key === " ") return true;

  enqueue(async () => feedKey(key, now));
  return true;
}

let lastClaimedKey: string | null = null;

function enqueue(fn: () => Promise<void>): void {
  queued++;
  queue = queue
    .then(fn)
    .catch((e: unknown) => console.error(e))
    .finally(() => queued--);
}

/**
 * Text inserted without a claimed keydown (paste, IME commit, automation):
 * each char goes through the matcher, romaji as keys, kana as kana.
 */
export function feedJpVocabText(text: string, now: number): void {
  closeGlossPopup();
  for (const char of text) {
    if (/^[\x21-\x7e]$/.test(char)) {
      enqueue(async () => feedKey(char, now));
    } else if (char.trim() !== "") {
      enqueue(async () => feedKanaChar(char, now));
    }
  }
}

/**
 * beforeinput of the words input: japanese vocab handles inserted text
 * itself. A single char right after its own claimed keydown was fed already.
 * @returns true if handled, the default is prevented
 */
export function claimJpVocabInsert(event: InputEvent, now: number): boolean {
  if (!isJpVocabInputActive() || event.isComposing || isComposing()) {
    return false;
  }
  if (event.inputType !== "insertText" || event.data === null) return false;
  if (isTestFinished() || isTestRestarting()) return false;
  event.preventDefault();
  closeGlossPopup();
  const data = event.data;
  if (data === lastClaimedKey) {
    lastClaimedKey = null;
    return true;
  }
  lastClaimedKey = null;
  feedJpVocabText(data, now);
  return true;
}

async function feedKanaChar(char: string, now: number): Promise<void> {
  if (isTestFinished() || isTestRestarting()) return;
  const wordIndex = getActiveWordIndex();
  const input = getCurrentInput();
  const current = getMatcher(wordIndex, input);
  if (current === null) return;
  const doneBefore = current.matcher.state().kanaDone.length;
  const result = current.matcher.feedKana(char);
  noteJpVocabKey(wordIndex, result.accepted, now);
  if (!result.accepted) {
    if (input === "" && isFoldedPunctuation(wordIndex, char)) return;
    addWrongKey(wordIndex);
    await emulateInsertText({ data: char, now });
    return;
  }
  showPending(wordIndex, current);
  // the target's own script (katakana words typed as hiragana)
  for (const kana of result.kanaDone.slice(doneBefore)) {
    await emulateInsertText({ data: kana, now });
  }
}

function hasPendingRomaji(): boolean {
  const wordIndex = getActiveWordIndex();
  if (active?.wordIndex !== wordIndex) return false;
  const current = getMatcher(wordIndex, getCurrentInput());
  return current !== null && current.matcher.state().pendingRomaji !== "";
}

// punctuation off: the punctuation shown between the word before and this one
// isn't typed, a punctuation key for it (eg. "." or "?" after "ですか？") at
// the start of the word is swallowed, not a mistake of this word
function isFoldedPunctuation(wordIndex: number, char: string): boolean {
  const text =
    (getJpWord(wordIndex - 1)?.trailing ?? "") +
    (getJpWord(wordIndex)?.leading ?? "");
  if (text === "") return false;
  return text.includes(char) || /^[!-/:-@[-`{-~]$/.test(char);
}

async function feedKey(key: string, now: number): Promise<void> {
  if (isTestFinished() || isTestRestarting()) return;
  const wordIndex = getActiveWordIndex();
  const input = getCurrentInput();
  const current = getMatcher(wordIndex, input);
  if (current === null) return;

  if (key === "Backspace") {
    current.matcher.backspace();
    showPending(wordIndex, current);
    setWordInput(wordIndex, input, "");
    return;
  }

  const doneBefore = current.matcher.state().kanaDone.length;
  const result = current.matcher.feed(normalizeKey(key));

  if (!result.accepted) {
    const atWordStart =
      input.length === 0 && current.matcher.state().pendingRomaji === "";
    if (
      atWordStart &&
      previous?.wordIndex === wordIndex - 1 &&
      previous.matcher.feed(normalizeKey(key)).accepted
    ) {
      // eg. "nn" for a word ending in ん: the extra n belongs to it
      return;
    }
    if (atWordStart && isFoldedPunctuation(wordIndex, key)) {
      return;
    }
    noteJpVocabKey(wordIndex, false, now);
    const wrong = addWrongKey(wordIndex);
    if (wrong >= HINT_AFTER_WRONG_KEYS) {
      const state = current.matcher.state();
      setHint({
        index: wordIndex,
        romaji: state.pendingRomaji + current.matcher.suggestedRomaji(),
      });
      markHintShown(wordIndex);
    }
    await emulateInsertText({ data: key, now });
    return;
  }

  const newKana = result.kanaDone.slice(doneBefore);
  // the first key starts the test, even before it completes a kana
  if (!isTestActive()) TestLogic.startTest(now);
  noteJpVocabKey(wordIndex, true, now);
  showPending(wordIndex, current);
  if (newKana === "") {
    // romaji toward the next kana: a blocked letter clears
    setWordInput(wordIndex, input, "");
    setFocusMode(true);
    return;
  }
  for (const char of newKana) {
    await emulateInsertText({ data: char, now });
  }
  if (getActiveWordIndex() !== wordIndex) {
    setPendingRomaji({ index: getActiveWordIndex(), romaji: "" });
  }
}
