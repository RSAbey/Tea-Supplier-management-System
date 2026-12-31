import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@tea/shared';
import { ApiError, notAllowed } from '../common/api-error.ts';
import { ALLOW_TEMPORARY, PUBLIC, ROLES_KEY, type AuthedRequest } from './actor.ts';
import { AuthService } from './auth.service.ts';

export const SESSION_COOKIE = 'tea_session';

/** Global. A route with neither @Public() nor @Roles() is refused, so forgetting one is safe. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const read = <T>(key: string) =>
      this.reflector.getAllAndOverride<T | undefined>(key, [context.getHandler(), context.getClass()]);
    if (read<boolean>(PUBLIC)) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    const token = bearer ?? (request.cookies as Record<string, string>)[SESSION_COOKIE];
    const actor = typeof token === 'string' ? await this.auth.resolve(token) : null;
    if (!actor) throw new ApiError(401, 'NOT_SIGNED_IN', 'Sign in to continue');

    if (!read<Role[]>(ROLES_KEY)?.includes(actor.role)) throw notAllowed();
    if (actor.user.mustChangePassword && !read<boolean>(ALLOW_TEMPORARY)) {
      throw new ApiError(403, 'PASSWORD_CHANGE_REQUIRED', 'Choose a new password first');
    }
    request.actor = actor;
    return true;
  }
}
