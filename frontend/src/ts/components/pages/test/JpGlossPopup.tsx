import { JSXElement, onCleanup, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";

import { getGlossPopup, setGlossPopup } from "../../../jpvocab/state";

/**
 * japanese vocab click-to-translate: the meaning of the clicked word, under
 * it. Any key, a click elsewhere, scrolling or resizing closes it.
 */
export function JpGlossPopup(): JSXElement {
  const close = (): void => {
    if (getGlossPopup() !== null) setGlossPopup(null);
  };
  const onPointerDown = (e: PointerEvent): void => {
    // a click on a word opens that word's popup instead
    const target = e.target as Element | null;
    if (target?.closest(".word.jp")) return;
    close();
  };
  onMount(() => {
    document.addEventListener("keydown", close, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
  });
  onCleanup(() => {
    document.removeEventListener("keydown", close, true);
    document.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("scroll", close, true);
    window.removeEventListener("resize", close);
    close();
  });

  return (
    <Show when={getGlossPopup()}>
      {(popup) => (
        <Portal>
          <div
            class="pointer-events-none fixed z-50 -translate-x-1/2 rounded bg-sub-alt px-3 py-2 text-center text-sm text-text shadow-lg"
            style={{
              left: `${popup().x}px`,
              top: `${popup().y + 6}px`,
            }}
            data-ui-element="jpGlossPopup"
          >
            <div class="text-base">
              {popup().info.surface}
              <Show when={popup().info.reading}>
                {(reading) => <span class="ml-2 text-sub">{reading()}</span>}
              </Show>
            </div>
            <div class="text-main">{popup().info.gloss}</div>
            <Show when={popup().info.lemma}>
              {(lemma) => (
                <div class="text-xs text-sub">dictionary form: {lemma()}</div>
              )}
            </Show>
          </div>
        </Portal>
      )}
    </Show>
  );
}
