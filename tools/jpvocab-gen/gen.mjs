#!/usr/bin/env node
// Generates a JLPT N5/N4 Japanese sentence corpus with Claude on Amazon Bedrock.
// Auth: short-term Bedrock API key (bearer) minted from the CLI profile's credentials;
// falls back to SigV4 if bearer auth is rejected. The key is never printed or written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import kuromoji from "kuromoji";
import {
  BedrockRuntimeClient,
  ConverseCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { fromIni } from "@aws-sdk/credential-providers";
import { getTokenProvider } from "@aws/bedrock-token-generator";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);
const PROFILE = args.profile ?? "personalstacks";
const REGION = args.region ?? "us-east-1";
const MODEL = args.model ?? "global.anthropic.claude-opus-5-5";
const TARGET = Number(args.target ?? 1200);
const PARTIAL_AT = Number(args.partial ?? 50);
const CONCURRENCY = Number(args.concurrency ?? 6);
const BATCH = Number(args.batch ?? 22);
const MAX_BATCHES = Number(args.maxBatches ?? 120);
const AUTH = args.auth ?? "bearer"; // bearer | sigv4
const OUT_DIR = path.resolve(HERE, args.outDir ?? "../corpus");
const LOG_DIR = path.join(HERE, "logs");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(LOG_DIR, { recursive: true });
const FULL = path.join(OUT_DIR, "jpvocab-n5n4.json");
const PARTIAL = path.join(OUT_DIR, "jpvocab-partial.json");
const DONE = path.join(OUT_DIR, "DONE");
const logFile = fs.createWriteStream(
  path.join(LOG_DIR, `run-${Date.now()}.log`),
);
const log = (...m) => {
  const s = `[${new Date().toISOString()}] ${m.join(" ")}`;
  console.log(s);
  logFile.write(s + "\n");
};
const rejectLog = fs.createWriteStream(path.join(LOG_DIR, "rejected.jsonl"), {
  flags: "a",
});

// ---------- auth ----------
process.env.AWS_PROFILE = PROFILE;
const credentials = fromIni({ profile: PROFILE });
let authMode = AUTH;
function makeClient(mode) {
  if (mode === "bearer") {
    const provideToken = getTokenProvider({
      credentials,
      region: REGION,
      expiresInSeconds: 3600,
    });
    return new BedrockRuntimeClient({
      region: REGION,
      token: async () => ({ token: await provideToken() }),
      authSchemePreference: ["httpBearerAuth"],
      maxAttempts: 1,
    });
  }
  return new BedrockRuntimeClient({
    region: REGION,
    credentials,
    maxAttempts: 1,
  });
}
let client = makeClient(authMode);

// ---------- prompting ----------
const TOPICS = [
  "food and cooking",
  "school and studying",
  "travel and trains",
  "weather and seasons",
  "family",
  "shopping",
  "hobbies and sports",
  "work and the office",
  "time, days and schedules",
  "asking and giving directions",
  "health and the doctor",
  "home and rooms",
  "friends and going out",
  "restaurants and cafés",
  "the post office and bank",
  "music, movies and books",
  "animals and nature",
  "clothes",
  "the town and buildings",
  "phone and email",
  "holidays and events",
  "morning and evening routines",
  "colors and things",
  "numbers, prices and counting",
  "transport: bus, taxi, bicycle",
  "parties and invitations",
  "feelings and opinions",
  "plans for the weekend",
  "the library and the park",
  "cleaning and housework",
];
const GRAMMAR = [
  "て-form requests (〜てください) and sequences",
  "〜たい (want to)",
  "〜ている (ongoing/state)",
  "reasons with から and ので",
  "〜ましょう / 〜ませんか invitations",
  "counters (〜本, 〜枚, 〜人, 〜つ, 〜回)",
  "い-adjectives and な-adjectives, past and negative",
  "past tense 〜ました / 〜た",
  "〜てもいいです / 〜てはいけません",
  "comparisons (〜より, いちばん)",
  "〜たことがあります",
  "〜前に / 〜後で",
  "〜ながら",
  "〜と思います",
  "〜つもりです",
  "plain-form casual speech between friends",
  "existence: あります / います",
  "〜が好きです / 上手です",
  "time expressions with に and から〜まで",
  "〜なければなりません",
  "〜たり〜たりします",
  "〜とき",
];
const SUBJECTS = [
  "I",
  "my mother/father",
  "a friend",
  "a teacher",
  "a coworker",
  "my older/younger sibling",
  "a shop clerk talking to a customer",
  "two friends chatting",
  "a child",
  "a tourist",
];

const pick = (arr, i) => arr[i % arr.length];
function promptFor(i) {
  const topic = pick(TOPICS, i * 7 + 3);
  const g1 = pick(GRAMMAR, i * 5),
    g2 = pick(GRAMMAR, i * 5 + 11);
  const subj = pick(SUBJECTS, i * 3 + 1);
  const n4 = Math.round(BATCH * 0.35);
  return `Write ${BATCH} natural, independent Japanese sentences for a vocabulary typing game for JLPT N5/N4 learners.

Theme for this batch: ${topic}. Include several sentences featuring ${g1} and ${g2}, plus a natural mix of other basic grammar. Vary the speaker/subject (e.g. ${subj}), sentence openings and length (roughly 8-35 characters). Each sentence must stand alone and sound like something a native speaker would really say. Mostly polite (です/ます) form, about a quarter plain form. Use ？ or ！ occasionally.

Vocabulary: about ${BATCH - n4} sentences use ONLY JLPT N5 words (level "N5"); about ${n4} sentences each contain at least one JLPT N4 word (level "N4"). Avoid N3+ words. Write words in the kanji normally used at this level (e.g. 私, 学校, 食べます), katakana for loanwords. Spell numbers in kanji (三本), never digits. No names of real people.

Tokenize each sentence at word level: particles are separate tokens; a conjugated verb or adjective with its auxiliaries/endings (飲みます, 待っています, 行きたい, 高かった, 静かな, 食べてください) is ONE token; copula です/だ is its own token (pos "auxiliary"); punctuation is its own token. Concatenating token surfaces must equal the sentence text exactly.
- reading: the kana actually pronounced, in hiragana for native words, katakana for katakana words. Particle は stays は, へ stays へ, を stays を. Careful with 今日(きょう), 一人(ひとり), 二人(ふたり), 一日(いちにち/ついたち), 何(なに/なん), 日(ひ/び/にち), counters with sound changes (三本=さんぼん, 一杯=いっぱい). Punctuation reading = itself.
- pos: one of noun, verb, adjective, adverb, particle, auxiliary, pronoun, counter, number, conjunction, expression, punct, other.
- gloss: short English meaning in context (e.g. "drink (polite)"); null for particles, auxiliaries and punctuation.
- lemma: dictionary form; null for particles/punct.
- jlpt: "N5"/"N4"/"N3" for the word's level; null for particles, auxiliaries and punctuation.
- blankable: true only for content words (noun, verb, adjective, adverb, pronoun, counter) of level N5/N4 that are worth quizzing.
- en: a natural English translation.
- level: the hardest word level in the sentence ("N5" or "N4").

Return the sentences by calling the submit_sentences tool exactly once. Do not write any other text.`;
}

const TOKEN_SCHEMA = {
  type: "object",
  properties: {
    surface: { type: "string" },
    reading: { type: "string" },
    pos: {
      type: "string",
      enum: [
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
      ],
    },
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
const TOOL = {
  toolSpec: {
    name: "submit_sentences",
    description: "Submit the generated sentences.",
    inputSchema: {
      json: {
        type: "object",
        properties: {
          sentences: {
            type: "array",
            items: {
              type: "object",
              properties: {
                level: { type: "string", enum: ["N5", "N4"] },
                text: { type: "string" },
                en: { type: "string" },
                tokens: { type: "array", items: TOKEN_SCHEMA },
              },
              required: ["level", "text", "en", "tokens"],
            },
          },
        },
        required: ["sentences"],
      },
    },
  },
};

const usage = { input: 0, output: 0, calls: 0, failures: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callModel(i) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await client.send(
        new ConverseCommand({
          modelId: MODEL,
          messages: [{ role: "user", content: [{ text: promptFor(i) }] }],
          toolConfig: { tools: [TOOL], toolChoice: { auto: {} } },
          inferenceConfig: { maxTokens: 20000, temperature: 1 },
        }),
      );
      usage.calls++;
      usage.input += res.usage?.inputTokens ?? 0;
      usage.output += res.usage?.outputTokens ?? 0;
      const tu = res.output?.message?.content?.find((c) => c.toolUse)?.toolUse;
      if (!tu?.input?.sentences)
        throw new Error(`no tool output (stop=${res.stopReason})`);
      return tu.input.sentences;
    } catch (e) {
      const name = e.name ?? "";
      if (
        authMode === "bearer" &&
        /AccessDenied|Unauthorized|Forbidden|UnrecognizedClient|InvalidSignature/i.test(
          name + e.message,
        )
      ) {
        log(`bearer auth rejected (${name}); falling back to SigV4`);
        authMode = "sigv4-fallback";
        client = makeClient("sigv4");
        continue;
      }
      if (
        /CredentialsProviderError|ExpiredToken|ValidationException/.test(
          name,
        ) &&
        !/no tool output/.test(e.message)
      )
        throw e;
      const throttled =
        /Throttl|TooManyRequests|ServiceUnavailable|ModelNotReady|InternalServer|timeout|ECONNRESET/i.test(
          name + e.message,
        );
      const wait =
        Math.min(60000, (throttled ? 4000 : 2000) * 2 ** attempt) +
        Math.random() * 1500;
      log(
        `batch ${i} attempt ${attempt + 1} failed: ${name}: ${String(e.message).slice(0, 160)}; retry in ${Math.round(wait)}ms`,
      );
      await sleep(wait);
    }
  }
  usage.failures++;
  return [];
}

// ---------- validation ----------
const KANA_RE =
  /^[\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC\u30FD\u30FE。、？！「」・ー]+$/u;
const PUNCT_RE = /^[。、？！「」・…]+$/u;
const CONTENT = new Set([
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "counter",
]);
const toHira = (s) =>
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
const loose = (s) => [...toHira(s)].map((c) => LOOSE[c] ?? c).join("");
// tokens whose kuromoji reading is unreliable: accept any of these
const ALT = {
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
};

let tokenizer;
const stats = { generated: 0, kept: 0, repaired: 0, reasons: {} };
const bump = (r) => {
  stats.reasons[r] = (stats.reasons[r] ?? 0) + 1;
};

function kuromojiCheck(s) {
  // align analyzer morphemes to the given tokens by character offset
  const morphs = tokenizer.tokenize(s.text);
  const bounds = new Map();
  let pos = 0;
  for (const m of morphs) {
    bounds.set(pos, true);
    pos += m.surface_form.length;
  }
  bounds.set(pos, true);
  const problems = [];
  let off = 0;
  for (const t of s.tokens) {
    const start = off,
      end = off + t.surface.length;
    off = end;
    if (t.pos === "punct" || !/[\u4E00-\u9FFF々]/u.test(t.surface)) continue; // only kanji-bearing tokens are risky
    let analyzer;
    if (bounds.has(start) && bounds.has(end)) {
      let p = 0;
      const parts = [];
      for (const m of morphs) {
        const ms = p;
        p += m.surface_form.length;
        if (ms >= start && p <= end) parts.push(m);
      }
      if (parts.some((m) => !m.reading || m.reading === "*")) continue;
      analyzer = toHira(parts.map((m) => m.reading).join(""));
    } else {
      const parts = tokenizer.tokenize(t.surface);
      if (parts.some((m) => !m.reading || m.reading === "*")) continue;
      analyzer = toHira(parts.map((m) => m.reading).join(""));
    }
    const given = toHira(t.reading);
    if (given === analyzer || loose(given) === loose(analyzer)) continue;
    // known ambiguous kanji words: accept the given reading if it starts with an accepted alt
    const altHit = Object.entries(ALT).some(
      ([k, alts]) =>
        t.surface.startsWith(k) && alts.some((a) => given.startsWith(a)),
    );
    if (altHit) continue;
    problems.push(`${t.surface}: given ${given}, analyzer ${analyzer}`);
  }
  return problems;
}

function validate(raw, seen) {
  stats.generated++;
  const reject = (r, extra) => {
    bump(r);
    rejectLog.write(
      JSON.stringify({ reason: r, extra, text: raw?.text }) + "\n",
    );
    return null;
  };
  if (
    !raw ||
    typeof raw.text !== "string" ||
    !Array.isArray(raw.tokens) ||
    !raw.tokens.length ||
    typeof raw.en !== "string" ||
    !raw.en.trim()
  )
    return reject("malformed");
  let repaired = false;
  const tokens = raw.tokens.map((t) => ({
    surface: String(t.surface ?? ""),
    reading: String(t.reading ?? "").trim(),
    pos: t.pos,
    gloss: t.gloss ?? null,
    lemma: t.lemma ?? null,
    jlpt: t.jlpt ?? null,
    blankable: !!t.blankable,
  }));
  if (tokens.some((t) => !t.surface)) return reject("empty token");
  const concat = tokens.map((t) => t.surface).join("");
  let text = raw.text.trim();
  if (text !== concat) {
    if (text.replace(/\s/g, "") === concat) {
      text = concat;
      repaired = true;
    } else return reject("text != concat(surface)", concat);
  }
  if (/[0-9０-９A-Za-zＡ-Ｚａ-ｚ\s]/u.test(text))
    return reject("digits/latin/space in text");
  const len = [...text].length;
  if (len < 8 || len > 40) return reject("length out of 8-40");
  for (const t of tokens) {
    if (PUNCT_RE.test(t.surface)) {
      if (
        t.pos !== "punct" ||
        t.reading !== t.surface ||
        t.gloss ||
        t.jlpt ||
        t.blankable
      )
        repaired = true;
      Object.assign(t, {
        pos: "punct",
        reading: t.surface,
        gloss: null,
        lemma: null,
        jlpt: null,
        blankable: false,
      });
      continue;
    }
    if (!KANA_RE.test(t.reading))
      return reject("non-kana reading", `${t.surface}:${t.reading}`);
    if (
      /^[\u3041-\u3096\u30A1-\u30FAー]+$/u.test(t.surface) &&
      toHira(t.surface) !== toHira(t.reading)
    )
      return reject("kana surface != reading", `${t.surface}:${t.reading}`);
    if (
      ![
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
      ].includes(t.pos)
    ) {
      t.pos = "other";
      repaired = true;
    }
    if (
      ["particle", "auxiliary"].includes(t.pos) &&
      (t.gloss !== null || t.jlpt !== null)
    ) {
      t.gloss = null;
      t.jlpt = null;
      repaired = true;
    }
    if (!["N5", "N4", "N3", null].includes(t.jlpt)) {
      t.jlpt = null;
      repaired = true;
    }
    const ok =
      CONTENT.has(t.pos) &&
      (t.jlpt === "N5" || t.jlpt === "N4") &&
      typeof t.gloss === "string" &&
      t.gloss.trim() !== "";
    if (t.blankable && !ok) {
      t.blankable = false;
      repaired = true;
    }
  }
  const n3 = tokens.filter((t) => t.jlpt === "N3").length;
  if (n3 > 1) return reject("too many N3 words");
  if (!tokens.some((t) => t.blankable)) return reject("no blankable word");
  const problems = kuromojiCheck({ text, tokens });
  if (problems.length)
    return reject("reading disagrees with kuromoji", problems.join("; "));
  if (seen.has(text)) return reject("duplicate");
  seen.add(text);
  const level = tokens.some((t) => t.jlpt === "N4" || t.jlpt === "N3")
    ? "N4"
    : "N5";
  if (level !== raw.level) repaired = true;
  if (repaired) stats.repaired++;
  stats.kept++;
  return { level, text, en: raw.en.trim(), tokens };
}

function writeCorpus(file, list) {
  const sentences = list.map((s, i) => ({
    id: `s${String(i + 1).padStart(4, "0")}`,
    ...s,
  }));
  const tmp = file + ".tmp";
  fs.writeFileSync(
    tmp,
    JSON.stringify({ version: 1, sentences }, null, 0).replace(
      /\{"id"/g,
      '\n{"id"',
    ),
  );
  fs.renameSync(tmp, file);
}

// ---------- main ----------
async function main() {
  tokenizer = await new Promise((res, rej) =>
    kuromoji
      .builder({ dicPath: path.join(HERE, "node_modules/kuromoji/dict") })
      .build((e, t) => (e ? rej(e) : res(t))),
  );
  if (fs.existsSync(DONE)) fs.unlinkSync(DONE);
  log(
    `model=${MODEL} region=${REGION} profile=${PROFILE} auth=${authMode} target=${TARGET} batch=${BATCH} concurrency=${CONCURRENCY}`,
  );
  const seen = new Set();
  const kept = [];
  let next = Number(args.offset ?? 0);
  const startIdx = next;
  let partialWritten = false;
  const worker = async () => {
    while (kept.length < TARGET && next - startIdx < MAX_BATCHES) {
      const i = next++;
      const t0 = Date.now();
      const raw = await callModel(i);
      let k = 0;
      for (const r of raw) {
        const v = validate(r, seen);
        if (v && kept.length < TARGET) {
          kept.push(v);
          k++;
        }
      }
      log(
        `batch ${i}: ${raw.length} generated, ${k} kept, total ${kept.length}/${TARGET} (${Math.round((Date.now() - t0) / 1000)}s) tokens in=${usage.input} out=${usage.output}`,
      );
      if (!partialWritten && kept.length >= PARTIAL_AT) {
        writeCorpus(PARTIAL, kept);
        partialWritten = true;
        log(`partial written: ${kept.length} -> ${PARTIAL}`);
      }
      writeCorpus(FULL + ".inprogress", kept);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (!partialWritten) writeCorpus(PARTIAL, kept);
  writeCorpus(FULL, kept);
  fs.rmSync(FULL + ".inprogress", { force: true });
  const summary = {
    model: MODEL,
    auth: authMode,
    usage,
    stats,
    counts: {
      N5: kept.filter((s) => s.level === "N5").length,
      N4: kept.filter((s) => s.level === "N4").length,
    },
    dropRate: +(1 - stats.kept / Math.max(1, stats.generated)).toFixed(4),
  };
  fs.writeFileSync(
    path.join(LOG_DIR, "summary.json"),
    JSON.stringify(summary, null, 2),
  );
  log("summary", JSON.stringify(summary));
  if (kept.length >= Number(args.minDone ?? 1000))
    fs.writeFileSync(DONE, new Date().toISOString() + "\n");
}
main().catch((e) => {
  log("fatal", e.stack);
  process.exit(1);
});
