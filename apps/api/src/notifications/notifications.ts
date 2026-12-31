import { Controller, Get, HttpCode, Injectable, Post } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ROLES, type NoticeType, type NoticeView } from '@tea/shared';
import type { ClientSession, Model, Types } from 'mongoose';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import type { Notice, User } from '../database/schemas.ts';

export interface NewNotice {
  type: NoticeType;
  name?: string;
  weight?: string;
}

/** The in-app inbox. It is the record of what people were told; phone alerts will build on it. */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel('Notice') private readonly notices: Model<Notice>,
    @InjectModel('User') private readonly users: Model<User>,
  ) {}

  async send(userIds: Types.ObjectId[], notice: NewNotice, session?: ClientSession): Promise<void> {
    if (userIds.length === 0) return;
    const at = new Date();
    await this.notices.insertMany(
      userIds.map((userId) => ({ userId, ...notice, at })),
      { session: session ?? null },
    );
  }

  /** Tells the staff of a factory, and every admin. */
  async toFactory(factoryId: Types.ObjectId, notice: NewNotice, session?: ClientSession): Promise<void> {
    const people = await this.users
      .find({ active: true, $or: [{ role: 'FACTORY_STAFF', factoryIds: factoryId }, { role: 'ADMIN' }] }, { _id: 1 })
      .session(session ?? null)
      .lean<{ _id: Types.ObjectId }[]>();
    await this.send(people.map((p) => p._id), notice, session);
  }

  async latest(userId: Types.ObjectId): Promise<NoticeView[]> {
    const rows = await this.notices.find({ userId }).sort({ _id: -1 }).limit(20).lean<Notice[]>();
    return rows.map((n) => ({
      id: n._id.toHexString(),
      type: n.type,
      name: n.name,
      weight: n.weight,
      at: n.at.toISOString(),
      read: n.read,
    }));
  }

  async markRead(userId: Types.ObjectId): Promise<void> {
    await this.notices.updateMany({ userId, read: false }, { $set: { read: true } });
  }
}

@Controller('me/notices')
@Roles(...ROLES)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  latest(@CurrentActor() actor: Actor) {
    return this.notifications.latest(actor.id);
  }

  @Post('read')
  @HttpCode(204)
  read(@CurrentActor() actor: Actor) {
    return this.notifications.markRead(actor.id);
  }
}
