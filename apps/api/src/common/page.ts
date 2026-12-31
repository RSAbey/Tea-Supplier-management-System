import type { Page } from '@tea/shared';
import { Types } from 'mongoose';

/** Newest first. `rows` must have been fetched with `limit + 1`. */
export function toPage<R extends { _id: Types.ObjectId }, T>(
  rows: R[],
  limit: number,
  view: (row: R) => T,
): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map(view),
    nextCursor: rows.length > limit && last ? last._id.toHexString() : null,
  };
}

export const before = (cursor?: string) =>
  cursor ? { _id: { $lt: new Types.ObjectId(cursor) } } : {};
