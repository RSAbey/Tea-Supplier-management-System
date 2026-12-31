import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { changePasswordInput, loginInput, ROLES } from '@tea/shared';
import type { ChangePasswordInput, LoginInput, LoginResult, UserView } from '@tea/shared';
import type { CookieOptions, Request, Response } from 'express';
import { ZodPipe } from '../common/zod-pipe.ts';
import type { Config } from '../config.ts';
import { userView } from '../people/views.ts';
import { AllowTemporaryPassword, CurrentActor, Public, Roles } from './actor.ts';
import type { Actor } from './actor.ts';
import { SESSION_COOKIE } from './auth.guard.ts';
import { AuthService, SESSION_DAYS } from './auth.service.ts';

@Controller('auth')
@Roles(...ROLES)
export class AuthController {
  private readonly cookie: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    @Inject('CONFIG') config: Config,
  ) {
    // The site and the API share one origin, so the strictest cookie works and blocks CSRF.
    this.cookie = { httpOnly: true, sameSite: 'strict', secure: config.NODE_ENV === 'production', path: '/api' };
  }

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Body(new ZodPipe(loginInput)) input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResult> {
    const { user, token } = await this.auth.signIn(input, request.ip ?? 'unknown');
    if (input.client === 'mobile') return { user: userView(user), token };
    response.cookie(SESSION_COOKIE, token, { ...this.cookie, maxAge: SESSION_DAYS * 86_400_000 });
    return { user: userView(user) };
  }

  @Get('me')
  @AllowTemporaryPassword()
  me(@CurrentActor() actor: Actor): UserView {
    return userView(actor.user);
  }

  @Post('sign-out')
  @HttpCode(204)
  @AllowTemporaryPassword()
  async signOut(@CurrentActor() actor: Actor, @Res({ passthrough: true }) response: Response) {
    await this.auth.signOut(actor);
    response.clearCookie(SESSION_COOKIE, this.cookie);
  }

  @Post('password')
  @HttpCode(200)
  @AllowTemporaryPassword()
  async changePassword(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(changePasswordInput)) input: ChangePasswordInput,
  ): Promise<UserView> {
    return userView(await this.auth.changePassword(actor, input));
  }
}
