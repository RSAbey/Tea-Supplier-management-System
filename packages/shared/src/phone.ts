/** Returns a Sri Lankan mobile number as +947XXXXXXXX, or null when invalid. */
export function normaliseMobile(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, '');
  const match = /^(?:\+94|0094|94|0)?(7\d{8})$/.exec(digits);
  return match ? `+94${match[1]}` : null;
}
