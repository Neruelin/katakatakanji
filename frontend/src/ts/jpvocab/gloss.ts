import { hasKanji } from "./engine";

/** What click-to-translate shows for a word. */
export type GlossInfo = {
  surface: string;
  /** the reading, when the surface has kanji */
  reading: string | null;
  gloss: string;
  /** dictionary form, when it differs from the surface */
  lemma: string | null;
};

type GlossSource = {
  token: {
    surface: string;
    reading: string;
    gloss: string | null;
    lemma: string | null;
  };
  display: { isBlank: boolean };
};

/**
 * The meaning of a japanese vocab word, or null when there is none to show.
 * An unsolved blank shows nothing: its meaning or reading is the question.
 */
export function getGlossInfo(
  word: GlossSource,
  isTyped: boolean,
): GlossInfo | null {
  if (word.display.isBlank && !isTyped) return null;
  const { surface, reading, gloss, lemma } = word.token;
  if (gloss === null || gloss.trim() === "") return null;
  return {
    surface,
    reading: hasKanji(surface) ? reading : null,
    gloss,
    lemma: lemma !== null && lemma !== "" && lemma !== surface ? lemma : null,
  };
}
