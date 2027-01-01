import { useEffect, useState } from 'react';

/**
 * Follows a value, but only after it has been still for a moment. Keeps a search box
 * from asking the API on every keystroke over a weak mobile connection.
 */
export function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
