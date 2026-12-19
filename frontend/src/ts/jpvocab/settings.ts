import { createSignal } from "solid-js";
import { z } from "zod";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";

export const BLANK_INTERVALS = [0, 1, 2, 3, 5, 8] as const;

const JpVocabSettingsSchema = z.object({
  /** average number of content words between blanks, 0 = no blanks */
  blankInterval: z.number().int().min(0).max(20),
  /** english: the gloss is shown, kanji: the surface without furigana */
  blankEnglish: z.boolean(),
  blankKanji: z.boolean(),
  /** faint english translation of the current sentence under the words */
  showTranslation: z.boolean(),
  /** sparks at a word when its score changes */
  sparks: z.boolean(),
});
export type JpVocabSettings = z.infer<typeof JpVocabSettingsSchema>;

const FALLBACK: JpVocabSettings = {
  blankInterval: 5,
  blankEnglish: true,
  blankKanji: true,
  showTranslation: true,
  sparks: true,
};

const storage = new LocalStorageWithSchema<JpVocabSettings>({
  key: "jpvocabSettings",
  schema: JpVocabSettingsSchema,
  fallback: FALLBACK,
  // saves from before a setting existed: keep their values, default the rest
  migrate: (value) => {
    const merged = { ...FALLBACK, ...(Array.isArray(value) ? {} : value) };
    return JpVocabSettingsSchema.safeParse(merged).data ?? FALLBACK;
  },
});

const [settings, setSettings] = createSignal<JpVocabSettings>(storage.get());

export function getJpVocabSettings(): JpVocabSettings {
  return settings();
}

export function updateJpVocabSettings(patch: Partial<JpVocabSettings>): void {
  const next = { ...settings(), ...patch };
  // at least one blank kind
  if (!next.blankEnglish && !next.blankKanji) return;
  storage.set(next);
  setSettings(next);
}
