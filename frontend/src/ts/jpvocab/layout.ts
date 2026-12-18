import { splitIntoCharacters } from "../utils/strings";
import { hasKanji, rubySegments } from "./engine";
import type { JpWord } from "./state";

/**
 * A column of a japanese vocab word. The typed kana are the letters
 * [from, to): small above their kanji (furigana), or the main text for kana
 * without kanji (okurigana, kana words, a blank).
 */
export type JpColumn =
  | { kind: "ruby"; base: string; from: number; to: number }
  | { kind: "kana"; from: number; to: number }
  | { kind: "blank"; from: number; to: number };

/** How a word lays out its `letterCount` letters (the reading's kana). */
export function getJpColumns(
  word: JpWord,
  isTyped: boolean,
  letterCount: number,
): JpColumn[] {
  if (word.display.isBlank && !isTyped) {
    return [{ kind: "blank", from: 0, to: letterCount }];
  }
  const { surface, reading } = word.token;
  if (!hasKanji(surface)) return [{ kind: "kana", from: 0, to: letterCount }];

  const columns: JpColumn[] = [];
  let from = 0;
  for (const segment of rubySegments(surface, reading)) {
    if (segment.rt === null) {
      const to = from + splitIntoCharacters(segment.base).length;
      columns.push({ kind: "kana", from, to });
      from = to;
    } else {
      const to = from + splitIntoCharacters(segment.rt).length;
      columns.push({ kind: "ruby", base: segment.base, from, to });
      from = to;
    }
  }
  // letters past the reading (none with the matcher) go in the last column
  const last = columns[columns.length - 1];
  if (last !== undefined) last.to = Math.max(last.to, letterCount);
  return columns;
}
