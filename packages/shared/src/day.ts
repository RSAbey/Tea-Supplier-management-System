const colombo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' });

/** The calendar day in Sri Lanka as YYYY-MM-DD, whatever time zone the server uses. */
export const colomboDay = (date: Date = new Date()): string => colombo.format(date);

export const colomboDaysAgo = (days: number): string => colomboDay(new Date(Date.now() - days * 86_400_000));
