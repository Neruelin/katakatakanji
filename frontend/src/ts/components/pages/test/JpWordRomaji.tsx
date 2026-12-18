import { JSXElement } from "solid-js";

import { getHint, getPendingRomaji } from "../../../jpvocab/state";
import { getActiveWordIndex } from "../../../test/engine/state";
import { cn } from "../../../utils/cn";

/** Under the active word: the romaji typed toward the next kana, or a hint. */
export function JpWordRomaji(props: { index: number }): JSXElement {
  const text = (): string => {
    if (getActiveWordIndex() !== props.index) return "";
    const hint = getHint();
    if (hint.index === props.index && hint.romaji !== "") return hint.romaji;
    const pending = getPendingRomaji();
    return pending.index === props.index ? pending.romaji : "";
  };
  const isHint = (): boolean =>
    getHint().index === props.index && getHint().romaji !== "";
  return (
    <div class={cn("jpRomaji", { jpHint: isHint() })}>{text() || " "}</div>
  );
}
