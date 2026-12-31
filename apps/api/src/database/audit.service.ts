import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';

export interface AuditEntry {
  actorId: Types.ObjectId;
  factoryId?: Types.ObjectId | null;
  action: string;
  targetId: Types.ObjectId;
  /** Never put a NIC, phone or bank number here. */
  details?: object;
}

@Injectable()
export class AuditService {
  constructor(@InjectModel('Audit') private readonly audit: Model<AuditEntry & { at: Date }>) {}

  /** Runs in the caller's transaction, so a change and its record succeed or fail together. */
  async record(entry: AuditEntry, session: ClientSession): Promise<void> {
    await this.audit.create([{ at: new Date(), ...entry }], { session });
  }
}
