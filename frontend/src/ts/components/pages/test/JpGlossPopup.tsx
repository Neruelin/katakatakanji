import {
  createEffect,
  createSignal,
  JSXElement,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";

import { placeGlossPopup } from "../../../jpvocab/gloss";
import { closeGlossPopup, getGlossPopup } from "../../../jpvocab/state";
import {
  getActiveWordIndex,
  getTestId,
  isTestActive,
} from "../../../test/engine/state";

/**
 * japanese vocab click-to-translate: the meaning of the clicked word, above
 * it (below without room). Follows the word as the lines move; any test
 * input, a click elsewhere, a restart or the word leaving closes it.
 */
export function JpGlossPopup(): JSXElement {
  let ref: HTMLDivElement | undefined;
  const [position, setPosition] = createSignal<{
    left: number;
    top: number;
  } | null>(null);

  const onPointerDown = (e: PointerEvent): void => {
    // a click on a word opens that word's popup instead
    const target = e.target as Element | null;
    if (target?.closest(".word.jp")) return;
    closeGlossPopup();
  };
  onMount(() => {
    document.addEventListener("keydown", closeGlossPopup, true);
    document.addEventListener("beforeinput", closeGlossPopup, true);
    document.addEventListener("compositionstart", closeGlossPopup, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", closeGlossPopup);
  });
  onCleanup(() => {
    document.removeEventListener("keydown", closeGlossPopup, true);
    document.removeEventListener("beforeinput", closeGlossPopup, true);
    document.removeEventListener("compositionstart", closeGlossPopup, true);
    document.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("resize", closeGlossPopup);
    closeGlossPopup();
  });

  // typing, a started test or a restart closes it
  createEffect(
    on([getActiveWordIndex, getTestId, isTestActive], closeGlossPopup, {
      defer: true,
    }),
  );

  // anchored to the word: measured every frame while open
  createEffect(() => {
    const popup = getGlossPopup();
    setPosition(null);
    if (popup === null) return;
    let frame = 0;
    const measure = (): void => {
      if (!popup.anchor.isConnected) {
        closeGlossPopup();
        return;
      }
      const word = popup.anchor.getBoundingClientRect();
      const size = ref?.getBoundingClientRect() ?? { width: 0, height: 0 };
      const next = placeGlossPopup(
        word,
        size,
        document.documentElement.clientWidth,
      );
      const prev = position();
      if (prev?.left !== next.left || prev.top !== next.top) {
        setPosition({ left: next.left, top: next.top });
      }
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    onCleanup(() => cancelAnimationFrame(frame));
  });

  return (
    <Show when={getGlossPopup()}>
      {(popup) => (
        <Portal>
          <div
            ref={(el) => (ref = el)}
            class="pointer-events-none fixed z-50 -translate-x-1/2 rounded bg-sub-alt px-3 py-2 text-center text-sm text-text shadow-lg"
            style={{
              left: `${position()?.left ?? 0}px`,
              top: `${position()?.top ?? 0}px`,
              // hidden until measured
              visibility: position() === null ? "hidden" : "visible",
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
