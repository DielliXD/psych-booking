// The private "manage your booking" link (/manage/<cancel_token>) in every
// booking email. Anyone holding it can see the booking and read the
// therapy messages, so it must not work forever: an old email that gets
// forwarded, or an inbox that gets broken into years later, shouldn't open
// a past session's conversation. The link stops working this many days
// after the session's start time. After that, patients sign in (one-time
// link by email) to see their history on the dashboard.
export const MANAGE_LINK_DAYS_AFTER_SESSION = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isManageLinkExpired(scheduledAt: string, now: number = Date.now()): boolean {
  return now > new Date(scheduledAt).getTime() + MANAGE_LINK_DAYS_AFTER_SESSION * DAY_MS;
}

/** Response for every manage API route when the link has expired. */
export const EXPIRED_RESPONSE = { error: "EXPIRED" } as const;
