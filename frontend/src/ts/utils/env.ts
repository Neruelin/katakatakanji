import { envConfig } from "virtual:env-config";

export function isDevEnvironment(): boolean {
  return envConfig.isDevelopment;
}

/** A frontend-only build (STATIC_ONLY=true): no backend, no auth. */
export function isStaticOnly(): boolean {
  return envConfig.staticOnly;
}
