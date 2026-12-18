import { JSXElement, Show } from "solid-js";

import { getJpWord } from "../../../jpvocab/state";
import { cn } from "../../../utils/cn";

/**
 * Above an untyped japanese vocab blank: its prompt, the english meaning or
 * the kanji without furigana.
 */
export function JpWordAnnotation(props: { index: number }): JSXElement {
  const word = (): ReturnType<typeof getJpWord> => getJpWord(props.index);
  const kind = (): "none" | "english" | "kanji" | "kana" =>
    word()?.display.hintKind ?? "none";
  return (
    <div
      class={cn("jpAnnotation", {
        jpEnglish: kind() === "english",
        jpKanji: kind() === "kanji",
      })}
      data-ui-element="jpAnnotation"
    >
      <Show when={kind() === "english"} fallback={word()?.token.surface}>
        <span class="jpGloss">{word()?.display.gloss ?? "?"}</span>
      </Show>
    </div>
  );
}
