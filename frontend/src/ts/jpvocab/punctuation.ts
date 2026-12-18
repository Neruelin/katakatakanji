import type { Token } from "./engine";

/** A token to type, with the punctuation shown around it but not typed. */
export type FoldedToken = {
  tokenIndex: number;
  /** punctuation shown before the word (a sentence opening with 「) */
  leading: string;
  /** punctuation shown after the word */
  trailing: string;
};

/**
 * Punctuation off: punctuation tokens are not typed. Each is folded into the
 * word before it (or after it, at the start of a sentence), so the sentence
 * still reads naturally. Punctuation on: every token is typed.
 */
export function foldPunctuation(
  tokens: readonly Token[],
  punctuation: boolean,
): FoldedToken[] {
  if (punctuation) {
    return tokens.map((_, tokenIndex) => ({
      tokenIndex,
      leading: "",
      trailing: "",
    }));
  }
  const out: FoldedToken[] = [];
  let leading = "";
  tokens.forEach((token, tokenIndex) => {
    if (token.pos === "punct") {
      const last = out[out.length - 1];
      if (last === undefined) leading += token.surface;
      else last.trailing += token.surface;
      return;
    }
    out.push({ tokenIndex, leading, trailing: "" });
    leading = "";
  });
  // a sentence of punctuation only: type it after all
  if (out.length === 0) return foldPunctuation(tokens, true);
  return out;
}
