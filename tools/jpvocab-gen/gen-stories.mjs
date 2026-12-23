#!/usr/bin/env node
// Generates short JLPT N5/N4/N3 stories for jpvocab story mode with Claude on Amazon Bedrock.
// Contract: frontend/src/ts/jpvocab/STORIES.md. One Converse call per story; a story that fails
// validation is regenerated whole (max --attempts), since sentence order matters.
// --validate=<file> checks an existing stories.json without calling Bedrock.
import fs from "node:fs";
import path from "node:path";
import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import {
  HERE,
  parseArgs,
  makeLogger,
  makeClient,
  isAuthRejection,
  isRetryable,
  POS,
  CONTENT,
  TOKEN_SCHEMA,
  KANA_RE,
  PUNCT_RE,
  toHira,
  loadTokenizer,
  kuromojiCheck,
  writeAtomic,
} from "./shared.mjs";

const args = parseArgs();
const PROFILE = args.profile ?? "personalstacks";
const REGION = args.region ?? "us-east-1";
const MODEL = args.model ?? "global.anthropic.claude-opus-5-5";
const LEVELS = (args.levels ?? "N5,N4,N3").split(",").map((s) => s.trim());
const PER_LEVEL = Number(args.perLevel ?? 5);
const CONCURRENCY = Number(args.concurrency ?? 5);
const ATTEMPTS = Number(args.attempts ?? 3);
const MIN_SENT = Number(args.minSentences ?? 20);
const MAX_SENT = Number(args.maxSentences ?? 30);
const MIN_LEN = 6,
  MAX_LEN = 50;
// polite: the original stories; casual: dialogue-heavy, plain-form speech
const STORY_STYLE = args.style ?? "polite";
if (!["polite", "casual"].includes(STORY_STYLE))
  throw new Error(`bad style ${STORY_STYLE} (polite, casual)`);
const ID_PREFIX = STORY_STYLE === "casual" ? "c-" : "";
const OUT = path.resolve(
  HERE,
  args.out ??
    (STORY_STYLE === "casual"
      ? "../../frontend/static/jpvocab/stories-casual.json"
      : "../../frontend/static/jpvocab/stories.json"),
);
// --only=n4-03,n3-01: regenerate just these stories and merge them into the existing --out file
const ONLY = args.only ? new Set(args.only.split(",")) : null;
let authMode = args.auth ?? "bearer"; // bearer | sigv4

const LOG_DIR = path.join(HERE, "logs");
fs.mkdirSync(LOG_DIR, { recursive: true });

const RANK = { N5: 0, N4: 1, N3: 2 };
const LEVEL_OF = ["N5", "N4", "N3"];
for (const l of LEVELS)
  if (!(l in RANK)) throw new Error(`bad level ${l} (N5, N4, N3)`);

// ---------- story plans ----------
const PLANS = {
  N5: [
    "A foreign student arrives in Tokyo and spends the first day with a host family: the station, dinner, a small mistake with the bath.",
    "Two friends plan a picnic in the park on Sunday; it starts to rain, and they eat their lunch at one friend's home instead.",
    "A boy buys a birthday present for his older sister; he cannot decide, and a shop clerk helps him.",
    "A child's cat goes missing; neighbors help look for it around the town, and it is found in a surprising place.",
    "A young woman learns to cook curry with her grandmother on a cold winter evening.",
  ],
  N4: [
    "A university student starts a part-time job at a café, makes mistakes in the first week, and is helped by a kind senior coworker.",
    "Three friends take a trip to Kyoto, miss their train, and end up finding a quiet temple they would not have seen otherwise.",
    "Someone moves into a new apartment, has trouble with the noise next door, and becomes friends with the neighbor after talking.",
    "A class prepares for the school sports festival; one student who is bad at running practices every morning.",
    "A man practices the guitar to play at his best friend's wedding and is very nervous on the day.",
  ],
  N3: [
    "A new employee prepares for her first important presentation; the projector breaks and she has to explain without slides.",
    "A woman loses her wallet on the train; an elderly stranger returns it, and they begin to meet regularly at a café.",
    "A small bakery in an old shopping street loses customers to a new supermarket and finds a way to bring them back.",
    "Two coworkers go hiking in the mountains; the weather suddenly changes and they must decide whether to continue.",
    "A high-school student has to choose between the soccer club and the art club, and talks it over with family and friends.",
  ],
};
const CASUAL_PLANS = {
  N5: [
    "Two university friends talk on the phone and decide what to eat for dinner; they argue a little and finally go to a ramen shop together.",
    "A brother and sister look for the TV remote all over the house and blame each other.",
    "Three classmates plan a birthday surprise for a friend and almost get caught.",
    "Two friends go shopping for clothes; one keeps asking if things look good.",
    "A boy and his best friend get lost on the way to a summer festival and ask a kid for directions.",
  ],
  N4: [
    "Roommates argue about cleaning the apartment and make a chore schedule together.",
    "Two coworkers chat in the break room about a mistake one of them made, and the other helps fix it before the boss notices.",
    "A group of friends goes camping; it rains and the tent leaks, but they end up laughing about it.",
    "Two old high-school friends meet by chance at the station and catch up on what has changed.",
    "A teenager tries to convince their parents to let them go to a concert, and they negotiate.",
  ],
  N3: [
    "Two friends discuss whether one of them should quit a job and move to another city.",
    "A couple plans a trip and disagrees about everything, then finds a compromise.",
    "Club members argue about how to spend the club budget before the school festival.",
    "A younger and an older sibling talk late at night about a problem at school.",
    "Friends at an izakaya talk about a strange rumor about their teacher and find out the truth.",
  ],
};
const STYLE = {
  N5: "Use only JLPT N5 vocabulary and grammar (です/ます, 〜たい, 〜てください, 〜ましょう, past tense, basic particles). Sentences short: roughly 6-25 characters.",
  N4: "Use JLPT N5 and N4 vocabulary and grammar (〜ている, 〜たことがある, 〜てしまう, 〜ので, 〜と思う, 〜なければならない, 〜ことができる, plain form in dialogue). Sentences roughly 8-35 characters.",
  N3: "Use JLPT N5-N3 vocabulary and grammar (〜ようにする, 〜ことになる, 〜はずだ, 〜わけではない, 〜ばかり, passive and causative forms, conditionals). Sentences roughly 10-50 characters.",
};

function promptFor(level, idx, feedback) {
  const plans = STORY_STYLE === "casual" ? CASUAL_PLANS : PLANS;
  const plan = plans[level][idx % plans[level].length];
  const dialogueRule =
    STORY_STYLE === "casual"
      ? "- Dialogue-heavy: at least two thirds of the sentences are lines of dialogue in 「」 between friends or family, in natural CASUAL spoken Japanese: plain forms (行く, 食べた, 行かない), dropped particles where natural (それ、どこ？), sentence-final ね/よ/な/かな/じゃん/の, contractions (〜ちゃう, 〜てる, 〜なきゃ, 〜って), questions with rising の/？. Do not use です/ます in the dialogue except where a character is speaking to a stranger. Short plain-form narration links the lines (と言った, と聞いた)."
      : "- Some dialogue in 「」, e.g. 「ありがとうございます。」 or 「大丈夫？」と聞きました。 A sentence may be a whole line of dialogue. Narration mostly polite (です/ます) for N5, plain or polite for N4/N3, but consistent within the story.";
  return `Write a short, coherent Japanese story for a vocabulary typing game for JLPT ${level} learners. The learner types it sentence by sentence, in order.

Premise: ${plan}

Story rules:
- ${MIN_SENT + 2}-${MAX_SENT - 2} sentences (hard limits ${MIN_SENT}-${MAX_SENT}), a simple plot with a beginning, a problem and an ending.
- Two to four recurring characters, introduced early and referred to consistently. Use common surnames (田中, 山田, 佐藤, 鈴木, 木村) or katakana given names (マリア, トム, ケン); no real people.
${dialogueRule}
- ${STYLE[level]} Every sentence ${MIN_LEN}-${MAX_LEN} characters. Words at or below ${level}; at most one word above ${level} per sentence, and only when needed.
- Write words in the kanji normally used at this level, katakana for loanwords. Spell numbers in kanji (三本), never digits. No latin letters, no spaces.
- Each sentence entry is one sentence. Sentences must read naturally in sequence (pronouns, それから, でも, etc.).
- title: a short Japanese title (not typed, shown above the text); titleEn: its English translation.

Tokenize each sentence at word level: particles are separate tokens; a conjugated verb or adjective with its auxiliaries/endings (飲みます, 待っています, 行きたい, 高かった, 静かな, 食べてください) is ONE token; copula です/だ is its own token (pos "auxiliary"); punctuation (including 「 and 」) is its own token. Concatenating token surfaces must equal the sentence text exactly.
- reading: the kana actually pronounced, in hiragana for native words, katakana for katakana words. Particle は stays は, へ stays へ, を stays を. Careful with 今日(きょう), 一人(ひとり), 二人(ふたり), 一日(いちにち/ついたち), 何(なに/なん), 日(ひ/び/にち), counters with sound changes (三本=さんぼん, 一杯=いっぱい). Punctuation reading = itself.
- pos: one of ${POS.join(", ")}.
- gloss: short English meaning in context (e.g. "drink (polite)"); null for particles, auxiliaries and punctuation. Names: gloss "(name)", jlpt null.
- lemma: dictionary form; null for particles/punct.
- jlpt: "N5"/"N4"/"N3" for the word's level; null for particles, auxiliaries, punctuation and names.
- blankable: true only for content words (noun, verb, adjective, adverb, pronoun, counter) with a gloss and jlpt at or below ${level} that are worth quizzing. Most sentences should have at least one.
- en: a natural English translation of that sentence.
- level: the hardest word level in the sentence ("N5", "N4" or "N3").
${feedback ? `\nA previous attempt at this story was rejected for these problems; avoid them:\n${feedback}\n` : ""}
Return the story by calling the submit_story tool exactly once. Do not write any other text.`;
}

const TOOL = {
  toolSpec: {
    name: "submit_story",
    description: "Submit the generated story.",
    inputSchema: {
      json: {
        type: "object",
        properties: {
          title: { type: "string" },
          titleEn: { type: "string" },
          sentences: {
            type: "array",
            items: {
              type: "object",
              properties: {
                level: { type: "string", enum: ["N5", "N4", "N3"] },
                text: { type: "string" },
                en: { type: "string" },
                tokens: { type: "array", items: TOKEN_SCHEMA },
              },
              required: ["level", "text", "en", "tokens"],
            },
          },
        },
        required: ["title", "titleEn", "sentences"],
      },
    },
  },
};

// ---------- validation ----------
// Returns { sentence, errors, repairs, readingProblems }. errors = hard failures; repairs = fields
// that were fixed (applied in generate mode, reported as errors in --validate mode).
function validateSentence(raw, storyLevel, tokenizer) {
  const errors = [],
    repairs = [];
  if (
    !raw ||
    typeof raw.text !== "string" ||
    !Array.isArray(raw.tokens) ||
    !raw.tokens.length ||
    typeof raw.en !== "string" ||
    !raw.en.trim()
  )
    return { errors: ["malformed"], repairs, readingProblems: [] };
  const tokens = raw.tokens.map((t) => ({
    surface: String(t.surface ?? ""),
    reading: String(t.reading ?? "").trim(),
    pos: t.pos,
    gloss: t.gloss ?? null,
    lemma: t.lemma ?? null,
    jlpt: t.jlpt ?? null,
    blankable: !!t.blankable,
  }));
  if (tokens.some((t) => !t.surface)) errors.push("empty token");
  const concat = tokens.map((t) => t.surface).join("");
  let text = raw.text.trim();
  if (text !== concat) {
    if (text.replace(/\s/g, "") === concat) {
      text = concat;
      repairs.push("whitespace in text");
    } else errors.push(`text != concat(surface): ${concat}`);
  }
  if (/[0-9０-９A-Za-zＡ-Ｚａ-ｚ\s]/u.test(text))
    errors.push("digits/latin/space in text");
  const len = [...text].length;
  if (len < MIN_LEN || len > MAX_LEN)
    errors.push(`length ${len} out of ${MIN_LEN}-${MAX_LEN}`);
  const max = RANK[storyLevel];
  let above = 0;
  for (const t of tokens) {
    if (PUNCT_RE.test(t.surface)) {
      if (
        t.pos !== "punct" ||
        t.reading !== t.surface ||
        t.gloss !== null ||
        t.lemma !== null ||
        t.jlpt !== null ||
        t.blankable
      )
        repairs.push(`punct fields: ${t.surface}`);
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
      errors.push(`non-kana reading ${t.surface}:${t.reading}`);
    if (
      /^[\u3041-\u3096\u30A1-\u30FAー]+$/u.test(t.surface) &&
      toHira(t.surface) !== toHira(t.reading)
    )
      errors.push(`kana surface != reading ${t.surface}:${t.reading}`);
    if (!POS.includes(t.pos)) {
      repairs.push(`pos ${t.surface}:${t.pos} -> other`);
      t.pos = "other";
    }
    if (t.pos === "punct")
      errors.push(`non-punct surface tagged punct: ${t.surface}`);
    if (
      ["particle", "auxiliary"].includes(t.pos) &&
      (t.gloss !== null || t.jlpt !== null)
    ) {
      repairs.push(`${t.pos} gloss/jlpt nulled: ${t.surface}`);
      t.gloss = null;
      t.jlpt = null;
    }
    if (!["N5", "N4", "N3", null].includes(t.jlpt)) {
      repairs.push(`jlpt ${t.surface}:${t.jlpt} -> null`);
      t.jlpt = null;
    }
    if (t.jlpt && RANK[t.jlpt] > max) above++;
    const ok =
      CONTENT.has(t.pos) &&
      t.jlpt !== null &&
      RANK[t.jlpt] <= max &&
      typeof t.gloss === "string" &&
      t.gloss.trim() !== "";
    if (t.blankable && !ok) {
      repairs.push(`blankable cleared: ${t.surface}`);
      t.blankable = false;
    }
  }
  if (above > 1) errors.push(`${above} words above ${storyLevel}`);
  const level =
    LEVEL_OF[Math.max(0, ...tokens.map((t) => (t.jlpt ? RANK[t.jlpt] : 0)))];
  if (level !== raw.level) repairs.push(`level ${raw.level} -> ${level}`);
  const readingProblems = errors.length
    ? []
    : kuromojiCheck(tokenizer, text, tokens);
  return {
    sentence: { level, text, en: raw.en.trim(), tokens },
    errors,
    repairs,
    readingProblems,
  };
}

// Validates a whole story. Hard errors fail the story; kuromoji-only disagreements are kept as warnings.
function validateStory(raw, level, id, tokenizer, { strict = false } = {}) {
  const errors = [],
    warnings = [];
  if (!raw || typeof raw.title !== "string" || !raw.title.trim())
    errors.push("missing title");
  if (!raw || typeof raw.titleEn !== "string" || !raw.titleEn.trim())
    errors.push("missing titleEn");
  const list = Array.isArray(raw?.sentences) ? raw.sentences : [];
  if (list.length < MIN_SENT || list.length > MAX_SENT) {
    const m = `${list.length} sentences (want ${MIN_SENT}-${MAX_SENT})`;
    (strict ? warnings : errors).push(m); // --validate: count is a warning, so samples can be short
  }
  const sentences = [];
  const seen = new Set();
  list.forEach((r, i) => {
    const sid = `${id}-${String(i + 1).padStart(2, "0")}`;
    const v = validateSentence(r, level, tokenizer);
    for (const e of v.errors) errors.push(`${sid} ${e} | ${r?.text}`);
    for (const e of v.repairs)
      (strict ? errors : warnings).push(`${sid} repair: ${e}`);
    for (const p of v.readingProblems)
      warnings.push(`${sid} kuromoji (kept): ${p}`);
    if (strict && r?.id !== undefined && r.id !== sid)
      errors.push(`${sid} id is ${r.id}`);
    if (v.sentence) {
      if (seen.has(v.sentence.text))
        warnings.push(`${sid} duplicate text in story`);
      seen.add(v.sentence.text);
      if (!v.sentence.tokens.some((t) => t.blankable))
        warnings.push(`${sid} no blankable word`);
      sentences.push({ id: sid, ...v.sentence });
    }
  });
  const story = {
    id,
    level,
    title: String(raw?.title ?? "").trim(),
    titleEn: String(raw?.titleEn ?? "").trim(),
    ...(raw?.style === "casual" || STORY_STYLE === "casual"
      ? { style: "casual" }
      : {}),
    sentences,
  };
  return { story, errors, warnings };
}

const storyId = (level, idx) =>
  `${ID_PREFIX}${level.toLowerCase()}-${String(idx + 1).padStart(2, "0")}`;

function serialize(stories) {
  const order = (s) => RANK[s.level] * 100 + Number(s.id.slice(-2));
  const sorted = [...stories].sort((a, b) => order(a) - order(b));
  // one sentence per line keeps diffs readable
  const body = sorted
    .map((s) => {
      const head = JSON.stringify({
        id: s.id,
        level: s.level,
        title: s.title,
        titleEn: s.titleEn,
        ...(s.style ? { style: s.style } : {}),
      }).slice(0, -1);
      const sents = s.sentences.map((x) => "    " + JSON.stringify(x));
      return `  ${head},"sentences":[\n${sents.join(",\n")}\n  ]}`;
    })
    .join(",\n");
  return `{"version":1,"stories":[\n${body}\n]}\n`;
}

// ---------- validate mode ----------
async function validateFile(file) {
  const tokenizer = await loadTokenizer();
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  let failed = 0;
  if (data.version !== 1) {
    console.log(`FAIL version is ${data.version}`);
    failed++;
  }
  const ids = new Set();
  for (const s of data.stories ?? []) {
    const errors = [];
    if (!(s.level in RANK)) errors.push(`bad level ${s.level}`);
    if (
      !/^(c-)?n[543]-\d\d$/.test(s.id ?? "") ||
      s.id.replace(/^c-/, "").slice(0, 2) !== String(s.level).toLowerCase() ||
      s.id.startsWith("c-") !== (s.style === "casual")
    )
      errors.push(`bad story id ${s.id} for level ${s.level}`);
    if (ids.has(s.id)) errors.push(`duplicate story id ${s.id}`);
    ids.add(s.id);
    const v =
      s.level in RANK
        ? validateStory(s, s.level, s.id, tokenizer, { strict: true })
        : { errors: [], warnings: [], story: { sentences: [] } };
    errors.push(...v.errors);
    // strict: the stored sentence must equal its validated form (catches any silent repair)
    if (!v.errors.length)
      s.sentences.forEach((x, i) => {
        const y = v.story.sentences[i];
        if (JSON.stringify(x) !== JSON.stringify(y))
          errors.push(
            `${y.id} differs from normalized form (key order/fields)`,
          );
      });
    console.log(
      `${errors.length ? "FAIL" : "ok  "} ${s.id} ${s.level} ${s.title} (${s.sentences?.length ?? 0} sentences)`,
    );
    for (const e of errors) console.log(`  error: ${e}`);
    for (const w of v.warnings) console.log(`  warn:  ${w}`);
    if (errors.length) failed++;
  }
  console.log(`${data.stories?.length ?? 0} stories, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

// ---------- generate mode ----------
async function generate() {
  const runTag = Date.now();
  const log = makeLogger(path.join(LOG_DIR, `stories-run-${runTag}.log`));
  const rejectLog = fs.createWriteStream(
    path.join(LOG_DIR, "stories-rejected.jsonl"),
    { flags: "a" },
  );
  const tokenizer = await loadTokenizer();
  let client = makeClient(authMode, { profile: PROFILE, region: REGION });
  const usage = { input: 0, output: 0, calls: 0, failedCalls: 0 };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function callModel(prompt, label) {
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await client.send(
          new ConverseCommand({
            modelId: MODEL,
            messages: [{ role: "user", content: [{ text: prompt }] }],
            toolConfig: { tools: [TOOL], toolChoice: { auto: {} } }, // Opus 5.5 rejects forced toolChoice
            inferenceConfig: { maxTokens: 32000, temperature: 1 },
          }),
        );
        usage.calls++;
        usage.input += res.usage?.inputTokens ?? 0;
        usage.output += res.usage?.outputTokens ?? 0;
        const tu = res.output?.message?.content?.find(
          (c) => c.toolUse,
        )?.toolUse;
        if (!tu?.input?.sentences)
          throw new Error(`no tool output (stop=${res.stopReason})`);
        return tu.input;
      } catch (e) {
        if (authMode === "bearer" && isAuthRejection(e)) {
          log(`bearer auth rejected (${e.name}); falling back to SigV4`);
          authMode = "sigv4-fallback";
          client = makeClient("sigv4", { profile: PROFILE, region: REGION });
          continue;
        }
        if (
          /CredentialsProviderError|ExpiredToken|ValidationException/.test(
            e.name ?? "",
          )
        )
          throw e;
        const wait =
          Math.min(60000, (isRetryable(e) ? 4000 : 2000) * 2 ** attempt) +
          Math.random() * 1500;
        log(
          `${label} call ${attempt + 1} failed: ${e.name}: ${String(e.message).slice(0, 160)}; retry in ${Math.round(wait)}ms`,
        );
        await sleep(wait);
      }
    }
    usage.failedCalls++;
    return null;
  }

  const jobs = [];
  for (const level of LEVELS)
    for (let i = 0; i < PER_LEVEL; i++) {
      const id = storyId(level, i);
      if (!ONLY || ONLY.has(id)) jobs.push({ level, idx: i, id });
    }
  // --only: keep the other stories (and the old version of any that fail again)
  const previous =
    ONLY && fs.existsSync(OUT)
      ? JSON.parse(fs.readFileSync(OUT, "utf8")).stories
      : [];
  log(
    `model=${MODEL} region=${REGION} profile=${PROFILE} auth=${authMode} stories=${jobs.length} concurrency=${CONCURRENCY} attempts=${ATTEMPTS} out=${OUT}`,
  );

  const done = [];
  const results = {};
  const merged = () => [
    ...previous.filter((p) => !done.some((d) => d.id === p.id)),
    ...done,
  ];
  const checkpoint = () =>
    writeAtomic(OUT + ".inprogress", serialize(merged()));
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { level, idx, id } = jobs[next++];
      let feedback = "";
      const r = (results[id] = { attempts: 0, ok: false, warnings: [] });
      for (let a = 1; a <= ATTEMPTS && !r.ok; a++) {
        r.attempts = a;
        const t0 = Date.now();
        const raw = await callModel(promptFor(level, idx, feedback), id);
        if (!raw) {
          log(`${id} attempt ${a}: no output`);
          continue;
        }
        const v = validateStory(raw, level, id, tokenizer);
        const secs = Math.round((Date.now() - t0) / 1000);
        if (v.errors.length) {
          log(
            `${id} attempt ${a}: REJECTED (${v.errors.length} errors, ${secs}s): ${v.errors.slice(0, 5).join(" || ")}`,
          );
          rejectLog.write(
            JSON.stringify({ id, attempt: a, errors: v.errors, raw }) + "\n",
          );
          feedback = v.errors
            .slice(0, 15)
            .map((e) => `- ${e}`)
            .join("\n");
          continue;
        }
        r.ok = true;
        r.warnings = v.warnings;
        r.sentences = v.story.sentences.length;
        done.push(v.story);
        for (const w of v.warnings) log(`${id} warn: ${w}`);
        log(
          `${id} attempt ${a}: ok "${v.story.title}" ${r.sentences} sentences (${secs}s) tokens in=${usage.input} out=${usage.output}`,
        );
        checkpoint();
      }
      if (!r.ok) log(`${id}: FAILED after ${r.attempts} attempts`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const failed = Object.entries(results)
    .filter(([, r]) => !r.ok)
    .map(([id]) => id);
  if (done.length) writeAtomic(OUT, serialize(merged()));
  fs.rmSync(OUT + ".inprogress", { force: true });
  const summary = {
    model: MODEL,
    auth: authMode,
    usage,
    out: OUT,
    written: merged().length,
    failed,
    stories: results,
  };
  writeAtomic(
    path.join(LOG_DIR, `stories-${STORY_STYLE}-summary.json`),
    JSON.stringify(summary, null, 2),
  );
  log(
    `done: ${done.length}/${jobs.length} ok, failed=[${failed.join(",")}], calls=${usage.calls} in=${usage.input} out=${usage.output}`,
  );
  if (failed.length)
    log(
      `rerun failed ones with: node gen-stories.mjs --style=${STORY_STYLE} --only=${failed.join(",")}`,
    );
  process.exit(failed.length ? 1 : 0);
}

(args.validate ? validateFile(path.resolve(args.validate)) : generate()).catch(
  (e) => {
    console.error("fatal", e.stack);
    process.exit(1);
  },
);
