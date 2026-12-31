import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { AccountView } from '@tea/shared';
import type { ClientSession, Model, Types } from 'mongoose';
import type { Account, LedgerEntry } from '../database/schemas.ts';

export type NewLedgerEntry = Omit<LedgerEntry, '_id' | 'at'>;

/** The only place that writes money. It can add entries, and has no way to change or remove one. */
@Injectable()
export class LedgerService {
  constructor(
    @InjectModel('LedgerEntry') private readonly entries: Model<LedgerEntry>,
    @InjectModel('Account') private readonly accounts: Model<Account>,
  ) {}

  /** Must run in the same transaction as the event that caused it. */
  async post(entry: NewLedgerEntry, session: ClientSession): Promise<void> {
    await this.entries.create([{ ...entry, at: new Date() }], { session });
    await this.accounts.updateOne(
      { _id: entry.supplierId },
      {
        $inc: { payableCents: entry.payableDelta, creditCents: entry.creditDelta, version: 1 },
        $setOnInsert: { factoryId: entry.factoryId },
      },
      { upsert: true, session },
    );
  }

  async balance(supplierId: Types.ObjectId): Promise<AccountView> {
    const account = await this.accounts.findById(supplierId).lean<Account>();
    return { payableCents: account?.payableCents ?? 0, creditCents: account?.creditCents ?? 0 };
  }
}
