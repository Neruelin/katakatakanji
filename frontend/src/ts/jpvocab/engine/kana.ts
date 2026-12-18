/* oxlint-disable -- vendored jpvocab-engine, kept in its own style */
/**
 * Kana utilities and the romaji tables used by the matcher.
 * Plain ESM, no runtime dependencies, no Node APIs.
 */

const KATA_START = 0x30a1; // ァ
const KATA_END = 0x30f6; // ヶ
const KATA_TO_HIRA = 0x60;

/**
 * Convert katakana to hiragana, one code unit for one code unit (so string
 * indices stay aligned). ー, punctuation, kanji and ASCII are kept as-is.
 */
export function toHiragana(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= KATA_START && c <= KATA_END)
      out += String.fromCharCode(c - KATA_TO_HIRA);
    else if (c === 0x30fd || c === 0x30fe)
      out += String.fromCharCode(c - KATA_TO_HIRA); // ヽヾ
    else out += s[i];
  }
  return out;
}

/** True if the string contains at least one CJK ideograph (kanji) or 々. */
export function hasKanji(s: string): boolean {
  return /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005]/.test(s);
}

/** True if every char is hiragana, katakana or ー. */
export function isKana(s: string): boolean {
  return (
    s.length > 0 &&
    /^[\u3041-\u3096\u309d\u309e\u30a1-\u30fa\u30fc-\u30fe]+$/.test(s)
  );
}

/**
 * Single-kana romanizations. Order matters: the first entry is the preferred
 * (Hepburn-style) spelling used for hints; later entries are accepted variants.
 */
export const SINGLE: Readonly<Record<string, readonly string[]>> = {
  あ: ["a"],
  い: ["i", "yi"],
  う: ["u", "wu", "whu"],
  え: ["e"],
  お: ["o"],
  か: ["ka", "ca"],
  き: ["ki"],
  く: ["ku", "cu", "qu"],
  け: ["ke"],
  こ: ["ko", "co"],
  さ: ["sa"],
  し: ["shi", "si", "ci"],
  す: ["su"],
  せ: ["se", "ce"],
  そ: ["so"],
  た: ["ta"],
  ち: ["chi", "ti"],
  つ: ["tsu", "tu"],
  て: ["te"],
  と: ["to"],
  な: ["na"],
  に: ["ni"],
  ぬ: ["nu"],
  ね: ["ne"],
  の: ["no"],
  は: ["ha"],
  ひ: ["hi"],
  ふ: ["fu", "hu"],
  へ: ["he"],
  ほ: ["ho"],
  ま: ["ma"],
  み: ["mi"],
  む: ["mu"],
  め: ["me"],
  も: ["mo"],
  や: ["ya"],
  ゆ: ["yu"],
  よ: ["yo"],
  ら: ["ra"],
  り: ["ri"],
  る: ["ru"],
  れ: ["re"],
  ろ: ["ro"],
  わ: ["wa"],
  ゐ: ["wyi"],
  ゑ: ["wye"],
  を: ["wo"],
  が: ["ga"],
  ぎ: ["gi"],
  ぐ: ["gu"],
  げ: ["ge"],
  ご: ["go"],
  ざ: ["za"],
  じ: ["ji", "zi"],
  ず: ["zu"],
  ぜ: ["ze"],
  ぞ: ["zo"],
  だ: ["da"],
  ぢ: ["di"],
  づ: ["du", "dzu"],
  で: ["de"],
  ど: ["do"],
  ば: ["ba"],
  び: ["bi"],
  ぶ: ["bu"],
  べ: ["be"],
  ぼ: ["bo"],
  ぱ: ["pa"],
  ぴ: ["pi"],
  ぷ: ["pu"],
  ぺ: ["pe"],
  ぽ: ["po"],
  ゔ: ["vu"],
  // small kana typed on their own
  ぁ: ["xa", "la"],
  ぃ: ["xi", "li", "xyi", "lyi"],
  ぅ: ["xu", "lu"],
  ぇ: ["xe", "le", "xye", "lye"],
  ぉ: ["xo", "lo"],
  ゃ: ["xya", "lya"],
  ゅ: ["xyu", "lyu"],
  ょ: ["xyo", "lyo"],
  ゎ: ["xwa", "lwa"],
  ゕ: ["xka", "lka"],
  ゖ: ["xke", "lke"],
  // marks and punctuation
  ー: ["-"],
  "。": ["."],
  "、": [","],
  "？": ["?"],
  "！": ["!"],
  "「": ["["],
  "」": ["]"],
  "・": ["/"],
  "〜": ["~"],
  "～": ["~"],
  "　": [" "],
};

/** Small kana that, when standing alone, should rank below combined spellings. */
export const SMALL = new Set("ぁぃぅぇぉゃゅょゎゕゖっ".split(""));

/** っ typed on its own. */
export const SMALL_TSU: readonly string[] = ["xtu", "ltu", "xtsu", "ltsu"];

/** ん typed on its own ('n' alone is added by the matcher when legal). */
export const N_FULL: readonly string[] = ["nn", "n'", "xn"];

/** After ん, a single 'n' is NOT allowed if the next kana is one of these. */
export const N_BLOCKERS = new Set(
  "あいうえおやゆよなにぬねのんぁぃぅぇぉゃゅょ".split(""),
);

const YOON_PREFIX: Readonly<Record<string, readonly string[]>> = {
  き: ["ky"],
  ぎ: ["gy"],
  し: ["sh", "sy"],
  じ: ["j", "jy", "zy"],
  ち: ["ch", "ty", "cy"],
  ぢ: ["dy"],
  に: ["ny"],
  ひ: ["hy"],
  び: ["by"],
  ぴ: ["py"],
  み: ["my"],
  り: ["ry"],
};
const YOON_VOWEL: Readonly<Record<string, string>> = {
  ゃ: "a",
  ゅ: "u",
  ょ: "o",
  ぇ: "e",
};

function buildDouble(): Record<string, string[]> {
  const t: Record<string, string[]> = {};
  for (const [k, prefixes] of Object.entries(YOON_PREFIX)) {
    for (const [small, v] of Object.entries(YOON_VOWEL)) {
      t[k + small] = prefixes.map((p) => p + v);
    }
  }
  const extra: Record<string, string[]> = {
    ふぁ: ["fa", "fwa"],
    ふぃ: ["fi", "fyi"],
    ふぇ: ["fe", "fye"],
    ふぉ: ["fo", "fwo"],
    ふゅ: ["fyu"],
    てぃ: ["thi"],
    てゅ: ["thu"],
    でぃ: ["dhi"],
    でゅ: ["dhu"],
    とぅ: ["twu"],
    どぅ: ["dwu"],
    うぃ: ["wi"],
    うぇ: ["we"],
    うぉ: ["who"],
    いぇ: ["ye"],
    ゔぁ: ["va"],
    ゔぃ: ["vi"],
    ゔぇ: ["ve"],
    ゔぉ: ["vo"],
    ゔゅ: ["vyu"],
    つぁ: ["tsa"],
    つぃ: ["tsi"],
    つぇ: ["tse"],
    つぉ: ["tso"],
    くぁ: ["kwa", "qa"],
    くぃ: ["qi"],
    くぇ: ["qe"],
    くぉ: ["qo"],
    ぐぁ: ["gwa"],
    すぃ: ["swi"],
    ずぃ: ["zwi"],
  };
  for (const [k, v] of Object.entries(extra)) t[k] = [...(t[k] ?? []), ...v];
  return t;
}

/** Two-kana combinations (yoon and katakana extended sounds), hiragana keys. */
export const DOUBLE: Readonly<Record<string, readonly string[]>> =
  buildDouble();
