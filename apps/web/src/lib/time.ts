const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' });

/** Time of day in Sri Lanka, whatever the computer is set to. */
export const clock = (iso: string): string => format.format(new Date(iso));
