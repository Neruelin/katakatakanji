import { beforeEach, describe, expect, it } from "vitest";
import type { Token } from "../../src/ts/jpvocab/engine";
import { OccurrenceTracker } from "../../src/ts/jpvocab/learning/events";

function token(surface: string, lemma: string | null = null): Token {
  return {
    surface,
    reading: "よみ",
    pos: "noun",
    gloss: "gloss",
    lemma,
    jlpt: "N5",
    blankable: true,
  };
}

// index 0..2: blank kanji words; 3: not a blank; 4: katakana-only blank
const words: { token: Token; isBlank: boolean }[] = [
  { token: token("駅"), isBlank: true },
  { token: token("飲み", "飲む"), isBlank: true },
  { token: token("本"), isBlank: true },
  { token: token("山"), isBlank: false },
  { token: token("コーヒー"), isBlank: true },
];

let tracker: OccurrenceTracker;

beforeEach(() => {
  tracker = new OccurrenceTracker((i) => {
    const word = words[i];
    return word?.isBlank === true ? word.token : null;
  });
});

/** activate word `index` at 0 and type its first key `delay` ms later */
function firstKeyAfter(index: number, delay: number): string[] {
  tracker.onActivate(index, 1000);
  return tracker.onKey(index, true, 1000 + delay).map((e) => e.kind);
}

describe("jpvocab learning events", () => {
  it("emits hint once per occurrence, keyed by dictionary form", () => {
    expect(tracker.onHint(1)).toEqual([
      { kind: "hint", key: "飲む", wordIndex: 1 },
    ]);
    expect(tracker.onHint(1)).toEqual([]);
  });

  it("slow: over 2500 ms, up to 30000 ms", () => {
    expect(firstKeyAfter(1, 2500)).toEqual([]);
    tracker.reset();
    expect(firstKeyAfter(1, 2501)).toEqual(["slow"]);
    tracker.reset();
    expect(firstKeyAfter(1, 30000)).toEqual(["slow"]);
    tracker.reset();
    expect(firstKeyAfter(1, 30001)).toEqual([]);
  });

  it("slow only on the first key", () => {
    tracker.onActivate(1, 0);
    expect(tracker.onKey(1, true, 100)).toEqual([]);
    expect(tracker.onKey(1, true, 5000)).toEqual([]);
  });

  it("never slow on the first word of the test", () => {
    expect(firstKeyAfter(0, 5000)).toEqual([]);
  });

  it("clean only with no wrong key and no hint", () => {
    tracker.onKey(0, true, 0);
    expect(tracker.onComplete(0, 10).map((e) => e.kind)).toEqual(["clean"]);
    // once
    expect(tracker.onComplete(0, 20)).toEqual([]);

    tracker.onKey(1, false, 0);
    expect(tracker.onComplete(1, 10)).toEqual([]);

    tracker.onHint(2);
    expect(tracker.onComplete(2, 10)).toEqual([]);
  });

  it("slow and clean both fire", () => {
    expect(firstKeyAfter(2, 3000)).toEqual(["slow"]);
    expect(tracker.onComplete(2, 5000).map((e) => e.kind)).toEqual(["clean"]);
  });

  it("non-blank and katakana-only words emit nothing", () => {
    for (const index of [3, 4]) {
      expect(firstKeyAfter(index, 3000)).toEqual([]);
      expect(tracker.onHint(index)).toEqual([]);
      expect(tracker.onComplete(index, 9000)).toEqual([]);
    }
  });

  it("restart resets occurrence state", () => {
    tracker.onHint(1);
    tracker.onKey(2, false, 0);
    tracker.reset();
    expect(tracker.onHint(1).map((e) => e.kind)).toEqual(["hint"]);
    tracker.reset();
    expect(tracker.onComplete(2, 0).map((e) => e.kind)).toEqual(["clean"]);
  });
});
