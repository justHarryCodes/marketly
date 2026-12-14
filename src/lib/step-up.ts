/** How long an entered 2FA code unlocks changes in the admin. */
export const CONFIRM_MINUTES = 15;

export const recentlyConfirmed = (confirmedAt: Date | null | undefined, now = Date.now()) =>
  !!confirmedAt && now - confirmedAt.getTime() < CONFIRM_MINUTES * 60_000;
