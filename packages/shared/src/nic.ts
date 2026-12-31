/**
 * Sri Lankan National Identity Card numbers.
 *
 * Old: 9 digits and V or X  (YY DDD SSS C + letter)
 * New: 12 digits            (YYYY DDD SSSS C)
 *
 * The same person can hold both, so accounts are matched on the 12-digit form.
 * Otherwise one supplier could be registered twice.
 */
const OLD = /^(\d{2})(\d{3})(\d{3})(\d)[VX]$/;
const NEW = /^(\d{4})(\d{3})(\d{4})(\d)$/;

/** Women's cards have 500 added to the day of the year. */
const isValidDay = (day: number) => (day >= 1 && day <= 366) || (day >= 501 && day <= 866);

/** Returns the 12-digit form, or null when the input is not a valid NIC. */
export function normaliseNic(input: string): string | null {
  const nic = input.replace(/[\s-]/g, '').toUpperCase();

  const old = OLD.exec(nic);
  if (old) {
    const [, year, day, serial, check] = old;
    return isValidDay(Number(day)) ? `19${year}${day}0${serial}${check}` : null;
  }

  const current = NEW.exec(nic);
  if (current) {
    const year = Number(current[1]);
    const inRange = year >= 1900 && year <= new Date().getFullYear();
    return inRange && isValidDay(Number(current[2])) ? nic : null;
  }

  return null;
}
