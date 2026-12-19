# jpvocab corpus generator

Generates JLPT N5/N4 Japanese sentences for the typing game with Claude Opus 5.5 on Amazon Bedrock,
following `../SCHEMA.md`.

## Rerun

```
cd /Users/tylmc/.kiro/crew/scratch/52c3f7fe/shared/gen
npm install
AWS_PAGER="" aws --profile personalstacks --region us-east-1 sts get-caller-identity   # creds must be valid
node gen.mjs --target=1200 --batch=22 --concurrency=8 --partial=50
```

Options (all `--key=value`): `profile` (default `personalstacks`, ignores `AWS_PROFILE`), `region` (`us-east-1`),
`model` (`global.anthropic.claude-opus-5-5`), `target`, `batch` (sentences per request), `concurrency`,
`maxBatches`, `partial` (write `jpvocab-partial.json` once this many pass), `auth` (`bearer` | `sigv4`),
`outDir` (`../corpus`), `minDone` (write `DONE` only if at least this many sentences, default 1000), `offset`
(start index in the topic/grammar rotation, so a second run gets different prompts).

Outputs in `../corpus/`: `jpvocab-partial.json`, `jpvocab-n5n4.json` (checkpointed as `.inprogress` while
running), `DONE`. Logs in `logs/`: `run-*.log`, `rejected.jsonl` (each dropped sentence and why), `summary.json`.

## Auth

A short-term Bedrock API key is minted in memory from the profile's SigV4 credentials with
`@aws/bedrock-token-generator` (`getTokenProvider`, 1 h expiry) and sent as bearer auth via
`@aws-sdk/client-bedrock-runtime` (`token` + `authSchemePreference: ["httpBearerAuth"]`). The key is never
printed or stored. If bearer auth is rejected the script switches to SigV4.

Note: Opus 5.5 on Bedrock rejects forced `toolChoice` (`tool`/`any`), so the script uses `auto` and instructs
the model to call `submit_sentences`; the tool's JSON schema keeps the output parseable.

## Validation

Per sentence: `text === concat(surface)` (whitespace-only differences repaired); 8-40 chars; no digits/latin;
readings kana/ー/punct only; kana surfaces must equal their reading; punctuation tokens forced to
`reading == surface`, null gloss/jlpt; particles/auxiliaries get null gloss/jlpt; `blankable` cleared unless a
content word with N5/N4 and a gloss; at most one N3 word; at least one blankable word; dedupe by text; `level`
recomputed from token levels. Readings of every kanji-bearing token are cross-checked with kuromoji (IPADIC),
aligned by character offset, compared in hiragana; differences that are only rendaku/gemination/long-vowel
(e.g. 三本 さんぼん vs サンホン) pass, known ambiguous words (何, 日, 今日, 一人, 方, 人, ...) accept listed
readings, anything else is dropped.

## Observed usage

See `logs/summary.json` for the final run (filled in below after the run).

Run of 2026-12-18 (`--target=1200 --batch=22 --concurrency=8`), about 15 minutes wall clock, no throttling:
- 66 Converse calls, 0 failed; 108,438 input tokens, 909,035 output tokens (~760 output tokens per kept sentence).
- Cost estimate at Opus 4.5 list prices ($5 / $25 per M tokens, assumed for 5.5; check current pricing): about $23.
- 1,454 sentences generated, 1,361 passed validation (drop rate 6.4%: 64 kuromoji reading disagreements,
  27 duplicates, 2 length); the first 1,200 kept were written (751 N5, 449 N4). The last few batches finished
  after the target was reached, so their sentences were validated but discarded.
- Bearer auth with the short-term API key worked; no SigV4 fallback.
- Most kuromoji drops are false positives where the model was right (七時 しちじ, 九時 くじ, 十分 じゅっぷん,
  弾きました ひきました, 外 そと). Adding them to `ALT` in gen.mjs would recover those sentences.

## Stories

`gen-stories.mjs` writes `../../frontend/static/jpvocab/stories.json` for story mode, following
`../../frontend/src/ts/jpvocab/STORIES.md`: 5 stories each for N5, N4, N3 (ids `n5-01` … `n3-05`), 20-30
sentences each, one Converse call per story (tool `submit_story`). Shared auth/kuromoji code is in `shared.mjs`
(`gen.mjs` is unchanged and standalone).

```
cd /Users/tylmc/.kiro/crew/workspace/typinggame/tools/jpvocab-gen
npm install
AWS_PAGER="" aws --profile personalstacks --region us-east-1 sts get-caller-identity   # creds must be valid
node gen-stories.mjs --levels=N5,N4,N3 --perLevel=5 --concurrency=5
node gen-stories.mjs --validate=../../frontend/static/jpvocab/stories.json
```

Options (all `--key=value`): `profile` (`personalstacks`), `region` (`us-east-1`), `model`
(`global.anthropic.claude-opus-5-5`), `auth` (`bearer` | `sigv4`), `levels` (`N5,N4,N3`), `perLevel` (5),
`concurrency` (5), `attempts` (3 per story), `minSentences`/`maxSentences` (20/30), `out` (the static file),
`only` (e.g. `--only=n4-03,n3-01`: regenerate those and merge into the existing `out` file), `validate=<file>`
(check a file, no Bedrock; exit 1 on failure).

Validation per sentence: same as the corpus but 6-50 chars, `jlpt` may be N3, at most one word above the story
level, `blankable` only for content words with a gloss and `jlpt` at or below the story level, `「」` are punct
tokens, `level` = hardest word. A story with any hard error (or a sentence count outside 20-30) is regenerated
whole, with the errors fed back into the prompt, up to `attempts` times. Kuromoji reading disagreements do not
fail a story: the sentence is kept and the disagreement logged as a warning. In `--validate` mode any field the
generator would repair counts as an error, and a short story is only a warning (so samples pass).

Outputs: `stories.json` (atomic write; `stories.json.inprogress` checkpoint while running). Logs in `logs/`:
`stories-run-*.log`, `stories-rejected.jsonl` (each rejected attempt with errors and raw output),
`stories-summary.json` (usage, per-story attempts and warnings, failed ids). If stories fail, the run still writes
the ones that passed, exits 1 and prints the `--only=` rerun command.

Expected usage: ~25 sentences × ~760 output tokens ≈ 19k output tokens per story, ≈ 290k for 15 stories, up to
~400k with retries (≈ $7-10 at $25 / M output tokens; input is small).
