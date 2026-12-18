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
  setHint,
  setPendingRomaji,
} from "./state";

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

/**
 * Physical keys are romaji: they go through the target aware matcher, the
 * kana it completes are inserted like typed text. A key that fits no
 * romanization of the word is inserted as is, to be counted as a mistake.
 * @returns true if the key was handled
 */
export async function handleJpVocabKeydown(
  event: KeyboardEvent,
  now: number,
): Promise<boolean> {
  if (!isJpVocabInputActive()) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  // IME: the composition is inserted as kana by the normal input path
  if (event.isComposing || event.key === "Process" || isComposing()) {
    return false;
  }
  if (isTestFinished() || isTestRestarting()) return false;

  const key = event.key;
  const wordIndex = getActiveWordIndex();

  if (key === " ") {
    // words commit on their own
    event.preventDefault();
    return true;
  }

  if (key === "Backspace") {
    const current =
      active?.wordIndex === wordIndex
        ? getMatcher(wordIndex, getCurrentInput())
        : null;
    if (current && current.matcher.state().pendingRomaji !== "") {
      current.matcher.backspace();
      showPending(wordIndex, current);
      event.preventDefault();
      return true;
    }
    // a kana is deleted, the matcher restarts from the new input
    active = undefined;
    setPendingRomaji({ index: wordIndex, romaji: "" });
    return false;
  }

  if (key.length !== 1) return false;
  event.preventDefault();

  const input = getCurrentInput();
  const current = getMatcher(wordIndex, input);
  if (current === null) return true;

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
      return true;
    }
    const wrong = addWrongKey(wordIndex);
    if (wrong >= HINT_AFTER_WRONG_KEYS) {
      const state = current.matcher.state();
      setHint({
        index: wordIndex,
        romaji: state.pendingRomaji + current.matcher.suggestedRomaji(),
      });
    }
    await emulateInsertText({ data: key, now });
    return true;
  }

  const newKana = result.kanaDone.slice(doneBefore);
  // the first key starts the test, even before it completes a kana
  if (!isTestActive()) TestLogic.startTest(now);
  showPending(wordIndex, current);
  if (newKana === "") {
    // romaji toward the next kana: a blocked letter clears
    setWordInput(wordIndex, input, "");
    setFocusMode(true);
    return true;
  }
  for (const char of newKana) {
    await emulateInsertText({ data: char, now });
  }
  if (getActiveWordIndex() !== wordIndex) {
    setPendingRomaji({ index: getActiveWordIndex(), romaji: "" });
  }
  return true;
}
