import { JSXElement, Show } from "solid-js";

import { JP_VOCAB_LANGUAGE, getCurrentStory } from "../../../jpvocab/state";
import { getTestSettings } from "../../../test/engine/test-settings";

/** Story mode: the story's title, above the words. */
export function JpVocabStoryTitle(): JSXElement {
  const story = (): ReturnType<typeof getCurrentStory> =>
    getTestSettings().language === JP_VOCAB_LANGUAGE
      ? getCurrentStory()
      : undefined;
  return (
    <Show when={story()}>
      {(s) => (
        <div
          class="w-full text-center text-sub select-none"
          data-ui-element="jpStoryTitle"
        >
          <span class="text-main">{s().title}</span>
          <span class="ml-3 text-xs opacity-60">
            {s().level} · {s().titleEn}
          </span>
        </div>
      )}
    </Show>
  );
}
