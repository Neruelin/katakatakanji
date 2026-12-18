import { JSXElement, Show } from "solid-js";

import { hasKanji } from "../../../jpvocab/engine";
import { getJpWord } from "../../../jpvocab/state";
import { cn } from "../../../utils/cn";

/**
 * Above a japanese vocab word's kana: its kanji, or the prompt of a blank
 * (the english meaning, or the kanji without furigana). A typed blank shows
 * the word.
 */
export function JpWordAnnotation(props: {
  index: number;
  isTyped: boolean;
}): JSXElement {
  const word = (): ReturnType<typeof getJpWord> => getJpWord(props.index);
  const kind = (): "none" | "english" | "kanji" | "kana" =>
    props.isTyped ? "none" : (word()?.display.hintKind ?? "none");
  const surface = (): string => {
    const token = word()?.token;
    if (token === undefined) return "";
    return hasKanji(token.surface) ? token.surface : "";
  };
  return (
    <div
      class={cn("jpAnnotation", {
        jpEnglish: kind() === "english",
        jpKanji: kind() === "kanji",
      })}
      data-ui-element="jpAnnotation"
    >
      <Show when={kind() === "english"} fallback={surface() || " "}>
        <span class="jpGloss">{word()?.display.gloss ?? "?"}</span>
      </Show>
    </div>
  );
}
