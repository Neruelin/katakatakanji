/* oxlint-disable -- vendored jpvocab-engine, kept in its own style */
/** Corpus data contract (see SCHEMA.md). */

export type JlptLevel = "N5" | "N4" | "N3";

export type Pos =
  | "noun"
  | "verb"
  | "adjective"
  | "adverb"
  | "particle"
  | "auxiliary"
  | "pronoun"
  | "counter"
  | "number"
  | "conjunction"
  | "expression"
  | "punct"
  | "other";

export interface Token {
  surface: string;
  reading: string;
  pos: Pos;
  gloss: string | null;
  lemma: string | null;
  jlpt: JlptLevel | null;
  blankable: boolean;
}

export interface Sentence {
  id: string;
  level: "N5" | "N4" | "N3";
  text: string;
  en: string;
  tokens: Token[];
}

export interface Corpus {
  version: 1;
  sentences: Sentence[];
}

/** Story mode data (see jpvocab/STORIES.md). */
export interface Story {
  id: string;
  level: JlptLevel;
  title: string;
  titleEn: string;
  /** speech style; absent means polite */
  style?: StoryStyle;
  sentences: Sentence[];
}

export type StoryStyle = "polite" | "casual";

export interface StoryCollection {
  version: 1;
  stories: Story[];
}
