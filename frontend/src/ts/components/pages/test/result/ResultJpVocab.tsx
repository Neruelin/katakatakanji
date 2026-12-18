import { createMemo, For, JSXElement, Show } from "solid-js";

import {
  JP_VOCAB_LANGUAGE,
  getAllJpWords,
  getWrongKeys,
} from "../../../../jpvocab/state";
import { getInputForWord } from "../../../../test/engine/events/data";
import { getTestSettings } from "../../../../test/engine/test-settings";
import { cn } from "../../../../utils/cn";

type BlankResult = {
  index: number;
  kind: string;
  surface: string;
  reading: string;
  gloss: string;
  wrongKeys: number;
  completed: boolean;
};

/** japanese vocab: the blanks of the test, and which were typed first try. */
export function ResultJpVocab(): JSXElement {
  const blanks = createMemo<BlankResult[]>(() => {
    if (getTestSettings().language !== JP_VOCAB_LANGUAGE) return [];
    const wrong = getWrongKeys();
    const out: BlankResult[] = [];
    getAllJpWords().forEach((word, index) => {
      if (!word.display.isBlank) return;
      const input = getInputForWord(index);
      if (input === "" && wrong[index] === undefined) return; // not reached
      out.push({
        index,
        kind: word.display.hintKind,
        surface: word.token.surface,
        reading: word.token.reading,
        gloss: word.token.gloss ?? "",
        wrongKeys: wrong[index] ?? 0,
        completed: input === word.token.reading,
      });
    });
    return out;
  });
  const firstTry = (): number =>
    blanks().filter((b) => b.completed && b.wrongKeys === 0).length;

  return (
    <Show when={getTestSettings().language === JP_VOCAB_LANGUAGE}>
      <div class="mb-4 text-sub" data-ui-element="jpVocabResults">
        <div class="mb-1 select-none">
          vocab{" "}
          <span class="text-text">
            {firstTry()}/{blanks().length}
          </span>{" "}
          blanks first try
        </div>
        <Show
          when={blanks().length > 0}
          fallback={<div class="text-xs">no blanks reached</div>}
        >
          <div class="grid grid-cols-[auto_auto_auto_1fr_auto] items-baseline gap-x-4 gap-y-1">
            <For each={blanks()}>
              {(blank) => {
                const ok = blank.completed && blank.wrongKeys === 0;
                return (
                  <>
                    <span class="text-xs opacity-60">
                      {blank.kind === "english" ? "en" : "漢"}
                    </span>
                    <span class="text-[1.25em] text-text">{blank.surface}</span>
                    <span>{blank.reading}</span>
                    <span class="text-xs">{blank.gloss}</span>
                    <span
                      class={cn("text-right", ok ? "text-main" : "text-error")}
                      title={`${blank.wrongKeys} wrong keys`}
                    >
                      {ok
                        ? "first try"
                        : blank.completed
                          ? `${blank.wrongKeys} wrong`
                          : "not finished"}
                    </span>
                  </>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
