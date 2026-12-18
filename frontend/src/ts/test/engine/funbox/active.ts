import { getConfig } from "../../../config/store";
import { FunboxProperty, getFunboxObject } from "@monkeytype/funbox";
import { FunboxName } from "@monkeytype/schemas/configs";

const metadata = getFunboxObject();

export function getActiveFunboxNames(): readonly FunboxName[] {
  return getConfig.funbox ?? [];
}

export function isFunboxActive(funbox: FunboxName): boolean {
  return getActiveFunboxNames().includes(funbox);
}

export function isFunboxActiveWithProperty(property: FunboxProperty): boolean {
  // japanese vocab: a word commits once its reading is typed, no spaces
  if (property === "nospace" && getConfig.language === "japanese_vocab") {
    return true;
  }
  return getActiveFunboxNames().some((name) =>
    metadata[name]?.properties?.includes(property),
  );
}
