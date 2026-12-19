import {
  createMemo,
  Index,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import type { RenderedWord } from "../../../states/words-render";
import type { WordRegistry } from "./word-registry";

import { getConfig } from "../../../config/store";
import { getGlossInfo } from "../../../jpvocab/gloss";
import { getJpColumns, type JpColumn } from "../../../jpvocab/layout";
import { unfamiliarityOf } from "../../../jpvocab/learning/color";
import { getScore, hasScore } from "../../../jpvocab/learning/store";
import { getJpWord, setGlossPopup } from "../../../jpvocab/state";
import { cn } from "../../../utils/cn";
import { JpWordAnnotation } from "./JpWordAnnotation";
import { JpWordRomaji } from "./JpWordRomaji";
import { createLetters, createZenLetters } from "./letters";
import { TypoHints } from "./TypoHints";
import { WordLetter, type RenderedLetter } from "./WordLetter";

export type WordStatus = "untyped" | "typed" | "typedIncorrectly";

/** A rendered word: its letters and hints container. */
export function Word(props: {
  word: RenderedWord;
  isActive: (index: number) => boolean;
  /** registers its element while mounted, for the layout */
  register: WordRegistry["registerWord"];
  /** zen: letters come from the input only */
  rendersLettersFromInput: boolean;
  /** re-runs the caller whenever typo hints have to re-measure */
  trackTypoHintsLayout: () => void;
}): JSXElement {
  const letters = createMemo(() =>
    props.rendersLettersFromInput
      ? createZenLetters(props.word.input, props.word.composition)
      : createLetters(props.word, {
          replaceTypos:
            getConfig.indicateTypos === "replace" ||
            getConfig.indicateTypos === "both",
          replaceComposition: getConfig.compositionDisplay === "replace",
        }),
  );
  // committed input (trailing space stripped) differs from the word, same as
  // the commit check. Blind CSS hides it. Zen words have no text to compare
  // against
  const isIncorrect = (): boolean =>
    props.word.isTyped &&
    !props.rendersLettersFromInput &&
    props.word.input !== props.word.text;
  const status = (): WordStatus => {
    if (isIncorrect()) return "typedIncorrectly";
    return props.word.isTyped ? "typed" : "untyped";
  };
  // japanese vocab: a token, its kana typed under its kanji or blank prompt
  const jpWord = (): ReturnType<typeof getJpWord> =>
    props.rendersLettersFromInput ? undefined : getJpWord(props.word.index);
  // 0 familiar .. 1 unfamiliar, for scored words: tints the word's text
  const unfamiliarity = (): number | undefined => {
    const jp = jpWord();
    return jp === undefined
      ? undefined
      : unfamiliarityOf(jp.token, { getScore, hasScore });
  };
  let wordRef: HTMLDivElement | undefined;
  // the rendered letters in order, filled by their refs
  const letterRefs: HTMLElement[] = [];
  const getLetter = (index: number): HTMLElement | undefined =>
    letterRefs[index];

  onMount(() => {
    const el = wordRef;
    if (el === undefined) return;
    onCleanup(
      props.register(props.word.index, {
        el,
        getLetter,
        getLetterCount: () => letterRefs.length,
      }),
    );
  });

  return (
    <div
      ref={(el) => (wordRef = el)}
      data-wordindex={props.word.index}
      data-ui-element="word"
      dir={props.word.direction}
      data-ui-state={status()}
      data-ui-active={props.isActive(props.word.index) ? "" : undefined}
      class={cn("word", {
        active: props.isActive(props.word.index),
        typed: props.word.isTyped,
        error: isIncorrect(),
        // letters run in the word's direction, so the caret can rely on it
        "[unicode-bidi:bidi-override]": props.word.direction !== undefined,
        jp: jpWord() !== undefined,
        jpBlank: jpWord()?.display.isBlank === true && !props.word.isTyped,
        jpScored: unfamiliarity() !== undefined,
      })}
      // a per-word number Tailwind can't express: the jpScored color mix
      style={unfamiliarityStyle(unfamiliarity())}
      // japanese vocab: click a word for its meaning. mousedown keeps the
      // focus in the words input, so typing carries on
      onMouseDown={(e) => {
        if (jpWord() !== undefined) e.preventDefault();
      }}
      onClick={(e) => {
        const jp = jpWord();
        if (jp === undefined) return;
        const info = getGlossInfo(jp, props.word.isTyped);
        if (info === null) return;
        setGlossPopup({
          index: props.word.index,
          info,
          anchor: e.currentTarget,
        });
      }}
    >
      <Show
        when={jpWord()}
        fallback={
          <Index each={letters()}>
            {(letter, i) => {
              // removed letters are always the last ones
              onCleanup(() => {
                letterRefs.length = Math.min(letterRefs.length, i);
              });
              return (
                <WordLetter
                  letter={letter()}
                  ref={(el) => (letterRefs[i] = el)}
                />
              );
            }}
          </Index>
        }
      >
        {(jp) => (
          <div class="jpCols">
            <Show when={jp().leading !== ""}>
              <span class="jpPunct">{jp().leading}</span>
            </Show>
            <Index
              each={getJpColumns(jp(), props.word.isTyped, letters().length)}
            >
              {(column) => (
                <JpColumnView
                  column={column()}
                  index={props.word.index}
                  letters={letters()}
                  letterRefs={letterRefs}
                />
              )}
            </Index>
            <Show when={jp().trailing !== ""}>
              <span class="jpPunct">{jp().trailing}</span>
            </Show>
          </div>
        )}
      </Show>
      <Show when={jpWord()}>
        <JpWordRomaji index={props.word.index} />
      </Show>
      <TypoHints
        word={props.word}
        getLetter={getLetter}
        rendersLettersFromInput={props.rendersLettersFromInput}
        trackLayout={props.trackTypoHintsLayout}
      />
    </div>
  );
}

function unfamiliarityStyle(
  value: number | undefined,
): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  return { "--jp-unfamiliarity": `${Math.round(value * 100)}%` };
}

/**
 * A japanese vocab column: kana letters small above their kanji (ruby), or
 * as the main text under an empty row or a blank's prompt.
 */
function JpColumnView(props: {
  column: JpColumn;
  index: number;
  letters: RenderedLetter[];
  letterRefs: HTMLElement[];
}): JSXElement {
  const columnLetters = (): RenderedLetter[] =>
    props.letters.slice(props.column.from, props.column.to);
  const lettersView = (): JSXElement => (
    <Index each={columnLetters()}>
      {(letter, i) => {
        const index = (): number => props.column.from + i;
        onCleanup(() => {
          props.letterRefs.length = Math.min(props.letterRefs.length, index());
        });
        return (
          <WordLetter
            letter={letter()}
            ref={(el) => (props.letterRefs[index()] = el)}
          />
        );
      }}
    </Index>
  );
  const baseState = (): string => {
    const all = columnLetters();
    if (all.some((l) => l.status === "incorrect")) return "error";
    if (all.length > 0 && all.every((l) => l.status === "correct")) {
      return "typed";
    }
    return "";
  };
  return (
    <div class={cn("jpCol", { jpRuby: props.column.kind === "ruby" })}>
      <div class="jpTop">
        <Show when={props.column.kind === "ruby"}>{lettersView()}</Show>
        <Show when={props.column.kind === "blank"}>
          <JpWordAnnotation index={props.index} />
        </Show>
      </div>
      <div class="jpBottom">
        <Show
          when={props.column.kind === "ruby" ? props.column : undefined}
          fallback={lettersView()}
        >
          {(ruby) => (
            <span class={cn("jpBase", baseState())}>{ruby().base}</span>
          )}
        </Show>
      </div>
    </div>
  );
}
