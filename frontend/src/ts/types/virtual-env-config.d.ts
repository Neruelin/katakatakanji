export type EnvConfig = {
  backendUrl: string;
  isDevelopment: boolean;
  clientVersion: string;
  recaptchaSiteKey: string;
  quickLoginEmail: string | undefined;
  quickLoginPassword: string | undefined;
  /** STATIC_ONLY=true: no backend or auth, nothing at startup contacts them */
  staticOnly: boolean;
};

declare module "virtual:env-config" {
  export const envConfig: EnvConfig;
}
