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
