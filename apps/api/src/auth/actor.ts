import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Role } from '@tea/shared';
import type { Request } from 'express';
import type { Types } from 'mongoose';
import { ApiError } from '../common/api-error.ts';
import type { User } from '../database/schemas.ts';

/** The signed-in person. Suppliers and collectors are identified only from here. */
export interface Actor {
  id: Types.ObjectId;
  role: Role;
  factoryIds: Types.ObjectId[];
  sessionId: string;
  user: User;
}
export type AuthedRequest = Request & { actor?: Actor };

export const PUBLIC = 'public';
export const ROLES_KEY = 'roles';
export const ALLOW_TEMPORARY = 'allowTemporaryPassword';

export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
/** Usable while the person still has a temporary password. */
export const AllowTemporaryPassword = () => SetMetadata(ALLOW_TEMPORARY, true);

export const CurrentActor = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthedRequest>().actor,
);

export function assertFactory(actor: Actor, factoryId: Types.ObjectId | string): void {
  if (actor.role === 'ADMIN') return;
  if (!actor.factoryIds.some((own) => own.equals(factoryId))) {
    throw new ApiError(403, 'WRONG_FACTORY', 'This belongs to another factory');
  }
}

/** The factory filter for a list: the one asked for, or everything the person may see. */
export function factoryScope(actor: Actor, factoryId?: string): Types.ObjectId[] | string[] | null {
  if (factoryId) {
    assertFactory(actor, factoryId);
    return [factoryId];
  }
  return actor.role === 'ADMIN' ? null : actor.factoryIds;
}
