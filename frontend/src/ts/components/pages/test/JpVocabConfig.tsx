import { For, JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import {
  BLANK_INTERVALS,
  STORY_LEVELS,
  STORY_STYLES,
  getJpVocabSettings,
  updateJpVocabSettings,
} from "../../../jpvocab/settings";
import { JP_VOCAB_LANGUAGE } from "../../../jpvocab/state";
import { isFocusMode } from "../../../states/test";
import { isTestFinished } from "../../../test/engine/state";
import { restartTest } from "../../../test/test-logic";
import { Balloon } from "../../common/Balloon";
import { Button } from "../../common/Button";

// hover descriptions, 10 words max each
const TIPS = {
  sentences: "Random sentences, weighted toward words you struggle with",
  story: "Type one whole story, sentence by sentence, in order",
  N5: "Beginner stories using JLPT N5 vocabulary and grammar",
  N4: "Elementary stories using JLPT N4 and easier words",
  N3: "Intermediate stories using JLPT N3 and easier words",
  polite: "Stories told in polite です/ます (desu/masu) Japanese",
  casual: "Mostly casual, plain-form dialogue between friends and family",
  blanksEvery: "How often a word becomes a blank to recall",
  english: "Blanks show the English meaning; type the Japanese reading",
  kanji: "Blanks show kanji without furigana; type its reading",
  translation: "Show the English translation under the current sentence",
  sparks: "Show sparks when a word's familiarity score changes",
} as const;

function intervalTip(interval: number): string {
  if (interval === 0) return "No blanks; just type the text shown";
  if (interval === 1) return "Every quizzable word becomes a blank";
  if (interval === 2) return "Every second quizzable word becomes a blank";
  return `About one blank every ${interval} quizzable words`;
}

function ConfigButton(props: {
  active: boolean;
  onClick: () => void;
  text: string;
  tip: string;
}): JSXElement {
  return (
    <Button
      variant="text"
      class="px-2 py-1"
      text={props.text}
      balloon={{ text: props.tip, length: "medium" }}
      active={props.active}
      onClick={() => props.onClick()}
    />
  );
}

/** japanese vocab options, under the test config while the language is on. */
export function JpVocabConfig(): JSXElement {
  const set = (patch: Parameters<typeof updateJpVocabSettings>[0]): void => {
    updateJpVocabSettings(patch);
    void restartTest();
  };
  return (
    <Show
      when={
        getConfig.language === JP_VOCAB_LANGUAGE &&
        !isFocusMode() &&
        !isTestFinished()
      }
    >
      <div
        class="jpVocabConfig mx-auto mt-2 flex w-max flex-wrap items-center justify-center gap-2 rounded bg-sub-alt px-3 py-1 text-xs text-sub"
        data-ui-element="jpVocabConfig"
      >
        <ConfigButton
          active={!getJpVocabSettings().story}
          onClick={() => set({ story: false })}
          text="sentences"
          tip={TIPS.sentences}
        />
        <ConfigButton
          active={getJpVocabSettings().story}
          onClick={() => set({ story: true })}
          text="story"
          tip={TIPS.story}
        />
        <Show when={getJpVocabSettings().story}>
          <For each={STORY_LEVELS}>
            {(level) => (
              <ConfigButton
                active={getJpVocabSettings().storyLevel === level}
                onClick={() => set({ storyLevel: level })}
                text={level.toLowerCase()}
                tip={TIPS[level]}
              />
            )}
          </For>
          <span class="mx-1">|</span>
          <For each={STORY_STYLES}>
            {(style) => (
              <ConfigButton
                active={getJpVocabSettings().storyStyle === style}
                onClick={() => set({ storyStyle: style })}
                text={style}
                tip={TIPS[style]}
              />
            )}
          </For>
        </Show>
        <span class="mx-1">|</span>
        <Balloon inline text={TIPS.blanksEvery} length="medium">
          blanks every
        </Balloon>
        <For each={BLANK_INTERVALS}>
          {(interval) => (
            <ConfigButton
              active={getJpVocabSettings().blankInterval === interval}
              onClick={() => set({ blankInterval: interval })}
              tip={intervalTip(interval)}
              text={
                interval === 0
                  ? "off"
                  : interval <= 2
                    ? `${interval}`
                    : `~${interval}`
              }
            />
          )}
        </For>
        <span class="mx-1">|</span>
        <ConfigButton
          active={getJpVocabSettings().blankEnglish}
          onClick={() =>
            set({ blankEnglish: !getJpVocabSettings().blankEnglish })
          }

          text="english"
          tip={TIPS.english}
        />
        <ConfigButton
          active={getJpVocabSettings().blankKanji}
          onClick={() => set({ blankKanji: !getJpVocabSettings().blankKanji })}

          text="kanji"
          tip={TIPS.kanji}
        />
        <span class="mx-1">|</span>
        <ConfigButton
          active={getJpVocabSettings().showTranslation}
          onClick={() =>
            updateJpVocabSettings({
              showTranslation: !getJpVocabSettings().showTranslation,
            })
          }

          text="translation"
          tip={TIPS.translation}
        />
        <ConfigButton
          active={getJpVocabSettings().sparks}
          onClick={() =>
            updateJpVocabSettings({ sparks: !getJpVocabSettings().sparks })
          }
          text="sparks"
          tip={TIPS.sparks}
        />
        <span class="ml-2 opacity-60">
          {getJpVocabSettings().story
            ? "the test is the whole story"
            : getConfig.mode === "words"
              ? "words = sentences"
              : ""}
        </span>
      </div>
    </Show>
  );
}
