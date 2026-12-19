# jpvocab dynamic learning: agreed spec (shared contract)

This file plus `types.ts`, `config.ts` and the `store.ts` API are the contract
between the three work streams. Don't change them without noting it in your
report.

## What is tracked

- One score per **word key** = the token's dictionary form: `token.lemma ?? token.surface`.
- Only tokens that are `blankable` (content words: noun/verb/adjective/adverb...),
  not particles, not punctuation.
- **Katakana-only words are never tracked** (`isTrackable(token)` in `types.ts`).
- **Events only come from blank occurrences** (display mode `english` or `kanji`).
  Normal tokens shown with furigana produce no events.
- Score: integer in **[10, 100]**, default **50** (unseen words = 50, not stored).
  Higher = less familiar.

## Events (per word OCCURRENCE in a test, each at most once)

| event | delta | when |
|---|---|---|
| `hint` | +15 | the romaji hint appears under the word because of mistakes (first time per occurrence) |
| `slow` | +5 | delay from the word becoming active to the first keystroke on it > 2.5 s, and <= 30 s (longer = AFK, discarded). Skip the first word of the test. |
| `clean` | -8 | word completed with zero wrong keys and no hint |

`slow` and `clean` can both fire for one occurrence (net -3). `hint` and `clean`
are mutually exclusive. Clamp after every applied delta.

## Persistence

- `localStorage["jpvocab.familiarity.v1"]` = `FamiliarityStoreV1` (see `types.ts`):
  `{ version: 1, scores: { [wordKey]: number } }`. Only non-default scores need
  storing (writing 50 is allowed). No event log.
- Events are batched in memory (`recordEvent`) and **flushed** (apply deltas +
  one localStorage write) every **10 s** while a test runs, at **test end**
  (finish or restart), and on `pagehide` / `visibilitychange` hidden.
- `getScore(key)` returns the score including pending (unflushed) deltas.

## Sentence sampling (test start / as sentences are needed)

- Sentence weight = `max(score of its trackable blankable tokens) / 100` squared
  (sentences with no trackable token use the default 50). Min score is 10, so the
  min weight is 0.01: nothing ever drops out.
- Weighted random draw **without replacement within a test** (reset per test;
  if the pool runs out, refill). No cross-test recency skipping (drop the old
  `recentIds` logic).

## Blank selection

- Blanks still follow the configured interval exactly as today.
- Additionally, in each sentence the **highest-scoring trackable token** is
  **guaranteed to be a blank** if its score >= `guaranteeBlankMinScore` (51 by
  default, i.e. only words the user has struggled with) and it has a usable blank
  kind. Ties: first token. If blanks are `off` (interval 0) nothing is forced.
- A guaranteed blank does not reset the interval countdown.

## Config

All numbers above live in `config.ts` (`LEARNING_CONFIG`), configurable in code.

## Results screen (nice to have, owned by the scoring stream)

The vocab panel shows each blank's score change for this test, e.g. `50 → 42`.
