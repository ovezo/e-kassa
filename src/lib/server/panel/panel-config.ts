import { IS_CLOUD_PANEL } from "../../cloud-panel";

export const PANEL_PASSWORD_MIN_LENGTH = 12;

/** What is missing before the panel may be used, or null when it is ready. */
export function panelConfigProblem(): string | null {
  if (!IS_CLOUD_PANEL) return "The remote panel is not enabled in this build.";
  for (const name of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "PANEL_PASSWORD"]) {
    if (!process.env[name]?.trim()) return `Environment variable ${name} is not set.`;
  }
  if (process.env.PANEL_PASSWORD!.trim().length < PANEL_PASSWORD_MIN_LENGTH) {
    return `PANEL_PASSWORD must have at least ${PANEL_PASSWORD_MIN_LENGTH} characters.`;
  }
  return null;
}
