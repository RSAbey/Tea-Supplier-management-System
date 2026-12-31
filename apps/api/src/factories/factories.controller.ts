import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { factoryInput, factorySettingsInput, ROLES } from '@tea/shared';
import type { FactoryInput, FactorySettingsInput } from '@tea/shared';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import { idPipe, ZodPipe } from '../common/zod-pipe.ts';
import { FactoriesService } from './factories.service.ts';

@Controller('factories')
export class FactoriesController {
  constructor(private readonly factories: FactoriesService) {}

  @Get()
  @Roles(...ROLES)
  list(@CurrentActor() actor: Actor) {
    return this.factories.list(actor);
  }

  @Post()
  @Roles('ADMIN')
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(factoryInput)) input: FactoryInput) {
    return this.factories.create(actor, input);
  }

  @Put(':id/settings')
  @Roles('ADMIN')
  updateSettings(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(factorySettingsInput)) input: FactorySettingsInput,
  ) {
    return this.factories.updateSettings(actor, id, input);
  }
}
