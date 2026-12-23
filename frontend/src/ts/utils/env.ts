import { envConfig } from "virtual:env-config";

export function isDevEnvironment(): boolean {
  return envConfig.isDevelopment;
}

/**
 * A site path under the build's base path (BASE_PATH, eg. "/katakatakanji/"
 * for GitHub Pages; "/" otherwise). Accepts "/x", "x" and "../x".
 */
export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL;
  return base + path.replace(/^(\.\.\/|\/)+/, "");
}

/** A frontend-only build (STATIC_ONLY=true): no backend, no auth. */
export function isStaticOnly(): boolean {
  return envConfig.staticOnly;
}
