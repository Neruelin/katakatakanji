// Shared bits for the jpvocab generators: CLI args, logging, Bedrock auth, kuromoji reading check.
// Copied from gen.mjs (which stays standalone); gen-stories.mjs imports this.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import kuromoji from "kuromoji";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { fromIni } from "@aws-sdk/credential-providers";
import { getTokenProvider } from "@aws/bedrock-token-generator";

export const HERE = path.dirname(fileURLToPath(import.meta.url));

export function parseArgs(argv = process.argv.slice(2)) {
  return Object.fromEntries(
    argv.map((a) => {
      const [k, ...v] = a.replace(/^--/, "").split("=");
      return [k, v.length ? v.join("=") : "true"];
    }),
  );
}

export function makeLogger(file) {
  const out = file ? fs.createWriteStream(file) : null;
  return (...m) => {
    const s = `[${new Date().toISOString()}] ${m.join(" ")}`;
    console.log(s);
    out?.write(s + "\n");
  };
}

// ---------- auth ----------
// Short-term Bedrock API key (bearer) minted in memory from the profile's SigV4 credentials;
// mode "sigv4" uses the credentials directly. The key is never printed or written.
export function makeClient(mode, { profile, region }) {
  const credentials = fromIni({ profile });
  if (mode === "bearer") {
    const provideToken = getTokenProvider({
      credentials,
      region,
      expiresInSeconds: 3600,
    });
    return new BedrockRuntimeClient({
      region,
      token: async () => ({ token: await provideToken() }),
      authSchemePreference: ["httpBearerAuth"],
      maxAttempts: 1,
    });
  }
  return new BedrockRuntimeClient({ region, credentials, maxAttempts: 1 });
}

export const isAuthRejection = (e) =>
  /AccessDenied|Unauthorized|Forbidden|UnrecognizedClient|InvalidSignature/i.test(
    (e.name ?? "") + e.message,
  );
export const isRetryable = (e) =>
  /Throttl|TooManyRequests|ServiceUnavailable|ModelNotReady|InternalServer|timeout|ECONNRESET/i.test(
    (e.name ?? "") + e.message,
  );

// ---------- token schema ----------
export const POS = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "particle",
  "auxiliary",
  "pronoun",
  "counter",
  "number",
  "conjunction",
  "expression",
  "punct",
  "other",
];
export const CONTENT = new Set([
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "counter",
]);
export const TOKEN_SCHEMA = {
  type: "object",
  properties: {
    surface: { type: "string" },
    reading: { type: "string" },
    pos: { type: "string", enum: POS },
    gloss: { type: ["string", "null"] },
    lemma: { type: ["string", "null"] },
    jlpt: { type: ["string", "null"], enum: ["N5", "N4", "N3", null] },
    blankable: { type: "boolean" },
  },
  required: [
    "surface",
    "reading",
    "pos",
    "gloss",
    "lemma",
    "jlpt",
    "blankable",
  ],
};

// ---------- kana helpers ----------
export const KANA_RE =
  /^[\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC\u30FD\u30FE。、？！「」・ー]+$/u;
export const PUNCT_RE = /^[。、？！「」・…]+$/u;
export const toHira = (s) =>
  s.replace(/[\u30A1-\u30F6]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0x60),
  );
// loose: ignore voicing/handakuten, small kana and long vowel marks (rendaku/gemination/counter changes)
const LOOSE = {
  が: "か",
  ぎ: "き",
  ぐ: "く",
  げ: "け",
  ご: "こ",
  ざ: "さ",
  じ: "し",
  ず: "す",
  ぜ: "せ",
  ぞ: "そ",
  だ: "た",
  ぢ: "ち",
  づ: "つ",
  で: "て",
  ど: "と",
  ば: "は",
  び: "ひ",
  ぶ: "ふ",
  べ: "へ",
  ぼ: "ほ",
  ぱ: "は",
  ぴ: "ひ",
  ぷ: "ふ",
  ぺ: "へ",
  ぽ: "ほ",
  っ: "",
  ゃ: "や",
  ゅ: "ゆ",
  ょ: "よ",
  ぁ: "あ",
  ぃ: "い",
  ぅ: "う",
  ぇ: "え",
  ぉ: "お",
  ー: "",
};
export const loose = (s) => [...toHira(s)].map((c) => LOOSE[c] ?? c).join("");
// tokens whose kuromoji reading is unreliable: accept any of these.
// Superset of gen.mjs's list, plus the false positives seen in the 2026-12-18 corpus run.
export const ALT = {
  何: ["なに", "なん"],
  日: ["ひ", "にち", "び", "か"],
  今日: ["きょう"],
  一人: ["ひとり"],
  二人: ["ふたり"],
  一日: ["いちにち", "ついたち"],
  上手: ["じょうず"],
  下手: ["へた"],
  大人: ["おとな"],
  明日: ["あした", "あす"],
  今年: ["ことし"],
  昨日: ["きのう"],
  方: ["ほう", "かた"],
  私: ["わたし", "わたくし"],
  後: ["あと", "ご", "のち", "うしろ"],
  間: ["あいだ", "ま", "かん"],
  人: ["ひと", "じん", "にん"],
  上: ["うえ", "じょう"],
  下: ["した", "か"],
  中: ["なか", "ちゅう", "じゅう"],
  時: ["とき", "じ"],
  分: ["ふん", "ぷん", "ぶん"],
  今朝: ["けさ"],
  今晩: ["こんばん"],
  一つ: ["ひとつ"],
  二十歳: ["はたち"],
  風邪: ["かぜ"],
  果物: ["くだもの"],
  眼鏡: ["めがね"],
  部屋: ["へや"],
  時計: ["とけい"],
  七時: ["しちじ"],
  九時: ["くじ"],
  四時: ["よじ"],
  十分: ["じゅっぷん", "じっぷん", "じゅうぶん"],
  弾: ["ひ"],
  外: ["そと"],
  家: ["いえ", "うち"],
  母: ["はは"],
  父: ["ちち"],
  一緒: ["いっしょ"],
  降: ["ふ", "お"],
  一週間: ["いっしゅうかん"],
};

export async function loadTokenizer() {
  return new Promise((res, rej) =>
    kuromoji
      .builder({ dicPath: path.join(HERE, "node_modules/kuromoji/dict") })
      .build((e, t) => (e ? rej(e) : res(t))),
  );
}

// Cross-check readings of kanji-bearing tokens against kuromoji (IPADIC), aligned by character offset.
// Returns a list of "surface: given X, analyzer Y" strings (empty = agrees).
export function kuromojiCheck(tokenizer, text, tokens) {
  const morphs = tokenizer.tokenize(text);
  const bounds = new Set();
  let pos = 0;
  for (const m of morphs) {
    bounds.add(pos);
    pos += m.surface_form.length;
  }
  bounds.add(pos);
  const problems = [];
  let off = 0;
  for (const t of tokens) {
    const start = off,
      end = off + t.surface.length;
    off = end;
    if (t.pos === "punct" || !/[\u4E00-\u9FFF々]/u.test(t.surface)) continue;
    let parts;
    if (bounds.has(start) && bounds.has(end)) {
      parts = [];
      let p = 0;
      for (const m of morphs) {
        const ms = p;
        p += m.surface_form.length;
        if (ms >= start && p <= end) parts.push(m);
      }
    } else parts = tokenizer.tokenize(t.surface);
    if (parts.some((m) => !m.reading || m.reading === "*")) continue;
    const analyzer = toHira(parts.map((m) => m.reading).join(""));
    const given = toHira(t.reading);
    if (given === analyzer || loose(given) === loose(analyzer)) continue;
    const altHit = Object.entries(ALT).some(
      ([k, alts]) =>
        t.surface.startsWith(k) && alts.some((a) => given.startsWith(a)),
    );
    if (altHit) continue;
    problems.push(`${t.surface}: given ${given}, analyzer ${analyzer}`);
  }
  return problems;
}

export function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
