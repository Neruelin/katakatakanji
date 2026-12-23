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
import { Button } from "../../common/Button";

function ConfigButton(props: {
  active: boolean;
  onClick: () => void;
  text: string;
}): JSXElement {
  return (
    <Button
      variant="text"
      class="px-2 py-1"
      text={props.text}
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
        />
        <ConfigButton
          active={getJpVocabSettings().story}
          onClick={() => set({ story: true })}
          text="story"
        />
        <Show when={getJpVocabSettings().story}>
          <For each={STORY_LEVELS}>
            {(level) => (
              <ConfigButton
                active={getJpVocabSettings().storyLevel === level}
                onClick={() => set({ storyLevel: level })}
                text={level.toLowerCase()}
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
              />
            )}
          </For>
        </Show>
        <span class="mx-1">|</span>
        <span>blanks every</span>
        <For each={BLANK_INTERVALS}>
          {(interval) => (
            <ConfigButton
              active={getJpVocabSettings().blankInterval === interval}
              onClick={() => set({ blankInterval: interval })}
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
        />
        <ConfigButton
          active={getJpVocabSettings().blankKanji}
          onClick={() => set({ blankKanji: !getJpVocabSettings().blankKanji })}

          text="kanji"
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
        />
        <ConfigButton
          active={getJpVocabSettings().sparks}
          onClick={() =>
            updateJpVocabSettings({ sparks: !getJpVocabSettings().sparks })
          }
          text="sparks"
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
