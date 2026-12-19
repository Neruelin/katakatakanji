// Learning events (hint / slow / clean) per test word occurrence, see SPEC.md.
// OccurrenceTracker is the pure core; the hooks below feed it from the test.
import { createEffect, createRoot, on } from "solid-js";
import type { Token } from "../engine";
import { getConfig } from "../../config/store";
import { getCurrentInput } from "../../test/engine/events/data";
import { getActiveWordIndex } from "../../test/engine/state";
import * as TestWords from "../../test/engine/test-words";
import type { TestEnd } from "../../test/engine/state";
import { JP_VOCAB_LANGUAGE, getHint, getJpWord } from "../state";
import { LEARNING_CONFIG } from "./config";
import { burstAtWord } from "../sparks";
import { recordEvent, startFlushTimer, stopFlushTimer } from "./store";
import {
  isTrackable,
  wordKey,
  type LearningEvent,
  type LearningEventKind,
} from "./types";

type Occurrence = {
  key: string;
  activatedAt: number | undefined;
  firstKeyAt: number | undefined;
  wrongKeys: number;
  hintShown: boolean;
  completed: boolean;
  emitted: Set<LearningEventKind>;
};

/**
 * Per occurrence state of a test's words. `blankToken(index)`: the word's
 * token when it is a blank (english / kanji), else null; only trackable
 * blanks are tracked. Each method returns the events it emits, each kind at
 * most once per occurrence.
 */
export class OccurrenceTracker {
  private occurrences = new Map<number, Occurrence>();
  private readonly blankToken: (index: number) => Token | null;

  constructor(blankToken: (index: number) => Token | null) {
    this.blankToken = blankToken;
  }

  /** A new test (also a restart or a repeated test). */
  reset(): void {
    this.occurrences.clear();
  }

  /** The word became the active word. */
  onActivate(index: number, now: number): LearningEvent[] {
    const occ = this.get(index);
    if (occ !== undefined) occ.activatedAt ??= now;
    return [];
  }

  /** A key on the word: accepted by the matcher or not. */
  onKey(index: number, accepted: boolean, now: number): LearningEvent[] {
    const occ = this.get(index);
    if (occ === undefined || occ.completed) return [];
    if (!accepted) occ.wrongKeys++;
    if (occ.firstKeyAt !== undefined) return [];
    occ.firstKeyAt = now;
    // the first word of the test: nothing to measure from
    if (index === 0 || occ.activatedAt === undefined) return [];
    const delay = now - occ.activatedAt;
    if (
      delay > LEARNING_CONFIG.slowStartMs &&
      delay <= LEARNING_CONFIG.slowDiscardMs
    ) {
      return this.emit(index, occ, "slow");
    }
    return [];
  }

  /** The romaji hint is shown under the word. */
  onHint(index: number): LearningEvent[] {
    const occ = this.get(index);
    if (occ === undefined || occ.completed) return [];
    occ.hintShown = true;
    return this.emit(index, occ, "hint");
  }

  /** The word was typed completely. */
  onComplete(index: number, _now: number): LearningEvent[] {
    const occ = this.get(index);
    if (occ === undefined || occ.completed) return [];
    occ.completed = true;
    if (occ.wrongKeys > 0 || occ.hintShown) return [];
    return this.emit(index, occ, "clean");
  }

  private get(index: number): Occurrence | undefined {
    const existing = this.occurrences.get(index);
    if (existing !== undefined) return existing;
    // not cached when untracked: the word may not be generated yet
    const token = this.blankToken(index);
    if (token === null || !isTrackable(token)) return undefined;
    const occ: Occurrence = {
      key: wordKey(token),
      activatedAt: undefined,
      firstKeyAt: undefined,
      wrongKeys: 0,
      hintShown: false,
      completed: false,
      emitted: new Set(),
    };
    this.occurrences.set(index, occ);
    return occ;
  }

  private emit(
    index: number,
    occ: Occurrence,
    kind: LearningEventKind,
  ): LearningEvent[] {
    if (occ.emitted.has(kind)) return [];
    occ.emitted.add(kind);
    return [{ kind, key: occ.key, wordIndex: index }];
  }
}

// ---- hooks into the test

const tracker = new OccurrenceTracker((index) => {
  const word = getJpWord(index);
  return word?.display.isBlank === true ? word.token : null;
});

let running = false;
// the time of the last key fed: the key that completed the previous word
let lastKeyAt: number | undefined;
let lastActiveIndex = 0;

function isJpVocabTest(): boolean {
  return getConfig.language === JP_VOCAB_LANGUAGE && getConfig.mode !== "zen";
}

function record(events: LearningEvent[]): void {
  for (const event of events) {
    recordEvent(event);
    burstAtWord(event.wordIndex, event.kind);
  }
}

/** test-logic startTest: the first keystroke started the test. */
export function onJpVocabTestStart(now: number): void {
  if (!isJpVocabTest()) return;
  running = true;
  startFlushTimer();
  record(tracker.onActivate(0, now));
}

/** test-logic finish: the test ended (completed, failed, bailed out). */
export function onJpVocabTestEnd(end: TestEnd): void {
  if (!running) return;
  // the last word doesn't move the active word on
  const index = getActiveWordIndex();
  if (
    end.type === "completed" &&
    TestWords.words.get(index)?.text === getCurrentInput()
  ) {
    record(tracker.onComplete(index, lastKeyAt ?? performance.now()));
  }
  running = false;
  stopFlushTimer();
}

/** test-logic resetTestState: restart, repeat, leaving the test page. */
export function onJpVocabTestReset(): void {
  if (running) {
    running = false;
    stopFlushTimer();
  }
  tracker.reset();
  lastKeyAt = undefined;
  lastActiveIndex = 0;
}

/** jpvocab input: a key (or kana) on the word, accepted by its matcher or not. */
export function noteJpVocabKey(
  index: number,
  accepted: boolean,
  now: number,
): void {
  lastKeyAt = now;
  record(tracker.onKey(index, accepted, now));
}

createRoot(() => {
  // the active word moved on: the previous one is complete
  createEffect(
    on(
      getActiveWordIndex,
      (index) => {
        // own previous index: `on` with defer passes undefined on its first
        // run, which dropped word 0's completion in the first test of a page
        const previous = lastActiveIndex;
        lastActiveIndex = index;
        if (!running || index <= previous) return;
        const now = lastKeyAt ?? performance.now();
        record(tracker.onComplete(index - 1, now));
        record(tracker.onActivate(index, now));
      },
      { defer: true },
    ),
  );
  createEffect(
    on(
      getHint,
      (hint) => {
        if (hint.index < 0 || hint.romaji === "" || !isJpVocabTest()) return;
        record(tracker.onHint(hint.index));
      },
      { defer: true },
    ),
  );
});
