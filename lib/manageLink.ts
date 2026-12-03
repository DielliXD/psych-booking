// The manage link (/manage/<cancel_token>) opens the booking and its messages,
// so it stops working this many days after the session. After that, patients sign in.
export const MANAGE_LINK_DAYS_AFTER_SESSION = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isManageLinkExpired(scheduledAt: string, now: number = Date.now()): boolean {
  return now > new Date(scheduledAt).getTime() + MANAGE_LINK_DAYS_AFTER_SESSION * DAY_MS;
}

/** Response for every manage API route when the link has expired. */
export const EXPIRED_RESPONSE = { error: "EXPIRED" } as const;
