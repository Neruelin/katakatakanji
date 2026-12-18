import { getAccuracy } from "@monkeytype/event-log/stats";
import { afterEach, describe, expect, it } from "vitest";

import { getInputElement } from "../../../../src/ts/input/input-element";
import { romanize } from "../../../../src/ts/jpvocab/engine";
import { buildEventLog } from "../../../../src/ts/test/engine/events/data";
import * as TestWords from "../../../../src/ts/test/engine/test-words";
import {
  cleanupTestPage,
  renderTestPage,
  type TestPageHarness,
} from "../../../__harness__/test-page";

afterEach(async () => cleanupTestPage());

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
});
