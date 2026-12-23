# jpvocab stories: data contract

Story mode types a whole story, sentence by sentence in order. The generator
(`tools/jpvocab-gen/gen-stories.mjs`) writes this file, the game reads it.

## File

`frontend/static/jpvocab/stories.json`:

```json
{
  "version": 1,
  "stories": [
    {
      "id": "n5-01",
      "level": "N5",
      "title": "はじめての東京",
      "titleEn": "My first time in Tokyo",
      "sentences": [
        { "id": "n5-01-01", "level": "N5", "text": "…", "en": "…", "tokens": [ … ] }
      ]
    }
  ]
}
```

- `level`: `"N5" | "N4" | "N3"`. 5 stories per level, 20-30 sentences each.
- Story `id`: `n5-01` … `n3-05`. Sentence `id`: `<story id>-<2-digit index>`,
  in story order. The game types `sentences` in array order.
- Each sentence has the same shape as a corpus sentence (`SCHEMA.md`,
  `engine/types.ts` `Sentence`/`Token`), with these differences:
  - sentence `level` may be `"N3"`: the hardest word level in the sentence.
  - token `jlpt` may be `"N3"`.
  - `blankable`: true only for content words (noun, verb, adjective, adverb,
    pronoun, counter) with a gloss and a `jlpt` at or below the story's level
    (an N5 story quizzes N5 words only, an N3 story N5-N3).
- Sentences are 6-50 characters; dialogue in 「」 is allowed (「 and 」 are
  punct tokens).
- Same validation as the corpus: `text === concat(surface)`, kana readings,
  no digits/latin, readings cross-checked with kuromoji.
- A story's `title` is not typed; it is shown above the words.

## Casual stories

`frontend/static/jpvocab/stories-casual.json` (`gen-stories.mjs --style=casual`)
has the same shape, plus `"style": "casual"` on each story. Ids are prefixed
`c-` (`c-n5-01`, sentences `c-n5-01-01`) so they never clash with the polite
ones. They are dialogue-heavy: mostly 「」 lines in plain, spoken Japanese.
A story without `style` is polite. The game loads both files; story mode
filters by the polite / casual setting.

## Sentence mode

Sentence mode draws from `corpus.json` plus every story sentence (both
styles), weighted by familiarity as usual.
