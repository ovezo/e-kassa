/**
 * True in the build that runs on Vercel: the admin pages opened from a phone,
 * working on the shared cloud DB instead of the restaurant's own one.
 * Set in next.config.ts.
 */
export const IS_CLOUD_PANEL = process.env.NEXT_PUBLIC_UNIKASSA_CLOUD === "1";
