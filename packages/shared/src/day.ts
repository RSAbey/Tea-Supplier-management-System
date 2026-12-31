/** Sri Lanka has one time zone and no summer time. Plain arithmetic gives the same answer on every phone. */
const COLOMBO_OFFSET_MS = 5.5 * 3_600_000;
const inColombo = (date: Date): string => new Date(date.getTime() + COLOMBO_OFFSET_MS).toISOString();

/** The calendar day in Sri Lanka as YYYY-MM-DD, whatever time zone the server or phone uses. */
export const colomboDay = (date: Date = new Date()): string => inColombo(date).slice(0, 10);

/** The time of day in Sri Lanka as HH:MM. */
export const colomboTime = (iso: string): string => inColombo(new Date(iso)).slice(11, 16);

export const colomboDaysAgo = (days: number): string => colomboDay(new Date(Date.now() - days * 86_400_000));
