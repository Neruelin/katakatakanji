import { JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { getJpVocabSettings } from "../../../jpvocab/settings";
import { JP_VOCAB_LANGUAGE, getJpWord } from "../../../jpvocab/state";
import { getActiveWordIndex } from "../../../test/engine/state";
import { getTestSettings } from "../../../test/engine/test-settings";

function isJpVocabTest(): boolean {
  return getTestSettings().language === JP_VOCAB_LANGUAGE;
}

/** The english translation of the sentence being typed. */
export function JpVocabTranslation(): JSXElement {
  const en = (): string => getJpWord(getActiveWordIndex())?.sentence.en ?? "";
  return (
    <Show when={isJpVocabTest() && getJpVocabSettings().showTranslation}>
      <div
        class="mt-2 w-full text-center text-sub opacity-60 select-none"
        style={{ "font-size": `${Math.max(1, getConfig.fontSize * 0.5)}rem` }}
        data-ui-element="jpTranslation"
      >
        {en() || " "}
      </div>
    </Show>
  );
}
