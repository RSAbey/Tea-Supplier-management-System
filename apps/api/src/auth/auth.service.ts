import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { normaliseMobile, normaliseNic, type ChangePasswordInput, type LoginInput } from '@tea/shared';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { ApiError } from '../common/api-error.ts';
import { AuditService } from '../database/audit.service.ts';
import type { User } from '../database/schemas.ts';
import type { Actor } from './actor.ts';
import { checkPassword, hashPassword } from './passwords.ts';

const DAY = 86_400_000;
export const SESSION_DAYS = 30;
const LOCK_MINUTES = 15;
const MAX_PER_ACCOUNT = 5;
/** Higher, because many phones share one address on Sri Lankan mobile networks. */
const MAX_PER_ADDRESS = 100;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

interface SessionDoc {
  _id: string;
  userId: Types.ObjectId;
  expiresAt: Date;
}
interface AttemptDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('User') private readonly users: Model<User>,
    @InjectModel('Session') private readonly sessions: Model<SessionDoc>,
    @InjectModel('Attempt') private readonly attempts: Model<AttemptDoc>,
    private readonly audit: AuditService,
  ) {}

  async signIn(input: LoginInput, address: string): Promise<{ user: User; token: string }> {
    const mobile = normaliseMobile(input.identifier);
    const memberNo = input.identifier.toUpperCase().replace(/\s/g, '');
    const user = await this.users
      .findOne(mobile ? { mobile } : { memberNo })
      .select('+passwordHash')
      .lean<User>();
    // By person, so the mobile and member number share one limit.
    const accountKey = `account:${user?._id.toHexString() ?? sha256(mobile ?? memberNo)}`;
    const addressKey = `address:${sha256(address)}`;
    // Counted before the check, so parallel guesses cannot slip past the limit.
    await this.countAttempt(accountKey, MAX_PER_ACCOUNT);
    await this.countAttempt(addressKey, MAX_PER_ADDRESS);

    // People type the NIC in either form, and in lower case.
    const typed = user?.mustChangePassword ? (normaliseNic(input.password) ?? input.password) : input.password;
    if (!(await checkPassword(user?.passwordHash, typed)) || !user?.active) {
      throw new ApiError(401, 'WRONG_SIGN_IN', 'The number or password is not right');
    }
    if (user.mustChangePassword && user.temporaryUntil && user.temporaryUntil < new Date()) {
      throw new ApiError(403, 'TEMPORARY_PASSWORD_EXPIRED', 'Ask the factory to reset your password');
    }

    await this.attempts.deleteOne({ _id: accountKey });
    await this.attempts.updateOne({ _id: addressKey }, { $inc: { count: -1 } });
    const token = randomBytes(32).toString('base64url');
    await this.sessions.create({
      _id: sha256(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY),
    });
    return { user, token };
  }

  /** Reads the user on every request, so a reset or deactivation takes effect at once. */
  async resolve(token: string): Promise<Actor | null> {
    const sessionId = sha256(token);
    const session = await this.sessions
      .findOne({ _id: sessionId, expiresAt: { $gt: new Date() } })
      .lean<SessionDoc>();
    if (!session) return null;
    const user = await this.users.findOne({ _id: session.userId, active: true }).lean<User>();
    if (!user) return null;
    return { id: user._id, role: user.role, factoryIds: user.factoryIds, sessionId, user };
  }

  async signOut(actor: Actor): Promise<void> {
    await this.sessions.deleteOne({ _id: actor.sessionId });
  }

  async changePassword(actor: Actor, input: ChangePasswordInput): Promise<User> {
    const attemptKey = `change:${actor.id.toHexString()}`;
    await this.countAttempt(attemptKey, MAX_PER_ACCOUNT);
    const user = await this.users.findById(actor.id).select('+passwordHash').lean<User>();
    const current = user?.mustChangePassword
      ? (normaliseNic(input.currentPassword) ?? input.currentPassword)
      : input.currentPassword;
    if (!user || !(await checkPassword(user.passwordHash, current))) {
      throw new ApiError(400, 'WRONG_PASSWORD', 'The current password is not right');
    }
    if (normaliseNic(input.newPassword) === user.nic) {
      throw new ApiError(400, 'PASSWORD_IS_NIC', 'Choose a password that is not your NIC number');
    }
    const passwordHash = await hashPassword(input.newPassword);
    const change = { mustChangePassword: false, temporaryUntil: null };
    await this.connection.transaction(async (session) => {
      await this.users.updateOne({ _id: user._id }, { $set: { ...change, passwordHash } }, { session });
      await this.sessions.deleteMany({ userId: user._id, _id: { $ne: actor.sessionId } }, { session });
      await this.audit.record({ actorId: user._id, action: 'password.changed', targetId: user._id }, session);
    });
    await this.attempts.deleteOne({ _id: attemptKey });
    return { ...user, ...change };
  }

  async endSessions(userId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.sessions.deleteMany({ userId }, { session });
  }

  private async countAttempt(key: string, max: number): Promise<void> {
    const now = new Date();
    // MongoDB removes expired documents about once a minute, so expiry is also checked here.
    await this.attempts.deleteOne({ _id: key, expiresAt: { $lte: now } });
    const attempt = await this.attempts
      .findOneAndUpdate(
        { _id: key },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date(now.getTime() + LOCK_MINUTES * 60_000) },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean<AttemptDoc>();
    if (attempt!.count > max) {
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', `Try again in ${LOCK_MINUTES} minutes`);
    }
  }
}
