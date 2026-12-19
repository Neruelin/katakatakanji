import { getAccuracy } from "@monkeytype/event-log/stats";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getInputElement } from "../../../../src/ts/input/input-element";
import { romanize } from "../../../../src/ts/jpvocab/engine";
import { getHintShown, getWrongKeys } from "../../../../src/ts/jpvocab/state";

// set by a test to always draw one sentence (cleared after each test)
let pinnedSentence: string | undefined;
vi.mock("../../../../src/ts/jpvocab/learning/sampling", async (orig) => {
  const actual =
    await orig<typeof import("../../../../src/ts/jpvocab/learning/sampling")>();
  return {
    ...actual,
    drawSentence: ((sentences, ...rest) =>
      pinnedSentence === undefined
        ? actual.drawSentence(sentences, ...rest)
        : sentences.find(
            (s) => s.id === pinnedSentence,
          )) as typeof actual.drawSentence,
  };
});
import { buildEventLog } from "../../../../src/ts/test/engine/events/data";
import { buildResultData } from "../../../../src/ts/test/engine/result-data";
import * as TestWords from "../../../../src/ts/test/engine/test-words";
import {
  cleanupTestPage,
  renderTestPage,
  type TestPageHarness,
} from "../../../__harness__/test-page";

afterEach(async () => {
  pinnedSentence = undefined;
  vi.restoreAllMocks();
  await cleanupTestPage();
});

async function renderJpVocab(): Promise<TestPageHarness> {
  return renderTestPage({
    config: { language: "japanese_vocab", mode: "words", words: 1 },
  });
}

/** The romaji of each test word, by its reading. */
function wordRomaji(): string[] {
  return TestWords.words.get().map((word) => romanize(word.text));
}

/** The letters of a japanese vocab word: nested in its ruby columns. */
function letterStates(index: number): string[] {
  const word = document.querySelector(
    `#words [data-ui-element="word"][data-wordindex="${index}"]`,
  );
  return [
    ...(word?.querySelectorAll<HTMLElement>('[data-ui-element="letter"]') ??
      []),
  ].map((letter) => letter.dataset["uiState"] ?? "");
}

function accuracy(): number | null {
  return getAccuracy(buildEventLog()).percentage;
}

/** Types `text` per key, or as one insertText (paste, IME, automation). */
async function feed(
  page: TestPageHarness,
  text: string,
  multi: boolean,
): Promise<void> {
  if (!multi) {
    await page.type(text);
    return;
  }
  const input = getInputElement();
  input.focus();
  input.dispatchEvent(
    new InputEvent("beforeinput", {
      inputType: "insertText",
      data: text,
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** Lets the queued romaji feed settle. */
async function settle(page: TestPageHarness): Promise<void> {
  for (let i = 0; i < 10; i++) await page.frame();
}

describe("japanese vocab", () => {
  it("is 100% accurate for clean romaji, typed all at once", async () => {
    const page = await renderJpVocab();

    await page.type(wordRomaji().join(""));
    await settle(page);

    expect(page.phase()).toBe("finished");
    expect(accuracy()).toBe(100);
  });

  it("counts a key that fits no romanization as a mistake", async () => {
    const page = await renderJpVocab();
    const [first, ...rest] = wordRomaji();

    // q starts no romaji of any kana
    await page.type(`q${first}${rest.join("")}`);
    await settle(page);

    expect(page.phase()).toBe("finished");
    const acc = accuracy() as number;
    expect(acc).toBeLessThan(100);
    expect(acc).toBeGreaterThan(50);
  });

  it("leaves the next word untouched when a word completes", async () => {
    const page = await renderJpVocab();
    const [first] = wordRomaji();

    await page.type(first as string);
    await settle(page);

    expect(letterStates(0).every((state) => state === "correct")).toBe(true);
    expect(letterStates(1).every((state) => state === "untyped")).toBe(true);
  });

  it("skips punctuation with punctuation off, types it with it on", async () => {
    const isPunct = (text: string): boolean =>
      /^[。、？！「」・〜～]+$/.test(text);
    const off = await renderTestPage({
      config: {
        language: "japanese_vocab",
        mode: "words",
        words: 3,
        punctuation: false,
      },
    });
    expect(TestWords.words.get().some((w) => isPunct(w.text))).toBe(false);
    await off.type(wordRomaji().join(""));
    await settle(off);
    expect(off.phase()).toBe("finished");
    expect(accuracy()).toBe(100);
    await cleanupTestPage();

    await renderTestPage({
      config: {
        language: "japanese_vocab",
        mode: "words",
        words: 3,
        punctuation: true,
      },
    });
    expect(TestWords.words.get().some((w) => isPunct(w.text))).toBe(true);
  });

  it("feeds a multi character insert through the matcher", async () => {
    const page = await renderJpVocab();

    // paste, IME commit or automation: one insertText for the whole text
    const input = getInputElement();
    input.focus();
    input.dispatchEvent(
      new InputEvent("beforeinput", {
        inputType: "insertText",
        data: wordRomaji().join(""),
        bubbles: true,
        cancelable: true,
      }),
    );
    await settle(page);

    expect(page.phase()).toBe("finished");
    expect(accuracy()).toBe(100);
  });

  describe.each([false, true])("wrong keys (multi char %s)", (multi) => {
    // every sentence is s0388: その本はいくらですか？
    const renderFixed = async (
      punctuation: boolean,
    ): Promise<TestPageHarness> => {
      // the weighted draw without replacement would vary the sentences
      pinnedSentence = "s0388";
      return renderTestPage({
        config: {
          language: "japanese_vocab",
          mode: "time",
          time: 30,
          punctuation,
        },
      });
    };

    it("swallows a key for skipped punctuation (punctuation off)", async () => {
      const page = await renderFixed(false);
      // "." for the ？ folded into か, then a real mistake on the next その
      for (const part of [
        "sonohonhaikuradesuka.",
        "sonohonhai",
        "kuradesuka?",
      ]) {
        await feed(page, part, multi);
        await settle(page);
      }
      await feed(page, "qsono", multi);
      await settle(page);

      // words: その本はいくらですか ×2 (0-11), その = 12
      expect(getWrongKeys()).toEqual({ 12: 1 });
      expect(getHintShown()).toEqual({});
      expect(getAccuracy(buildEventLog()).incorrect).toBe(1);
    });

    it("charges a wrong key to the active word (punctuation on)", async () => {
      const page = await renderFixed(true);
      await feed(page, "sonohonhaikuradesuka?", multi);
      await settle(page);
      await feed(page, "qsonohonhaiqqkura", multi);
      await settle(page);

      // その本はいくらですか？ = 0-6: q on その (7), qq on いくら (10)
      expect(getWrongKeys()).toEqual({ 7: 1, 10: 2 });
      expect(getHintShown()).toEqual({ 10: true });
      expect(getAccuracy(buildEventLog()).incorrect).toBe(3);
    });
  });

  it("counts the wrong keys as incorrect characters", async () => {
    const page = await renderJpVocab();
    const [first, ...rest] = wordRomaji();

    await page.type(`q${first}${rest.join("")}`);
    await settle(page);

    expect(page.phase()).toBe("finished");
    const result = buildResultData(buildEventLog(), { type: "completed" });
    expect(result.completedEvent.charStats[1]).toBe(1);
    expect(getWrongKeys()).toEqual({ 0: 1 });
  });
});
