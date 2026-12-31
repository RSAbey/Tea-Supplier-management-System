import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { activeInput, collectorInput, peopleQuery, staffInput, supplierInput, supplierUpdate } from '@tea/shared';
import type { CollectorInput, PeopleQuery, StaffInput, SupplierInput, SupplierUpdate } from '@tea/shared';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import { idPipe, ZodPipe } from '../common/zod-pipe.ts';
import { PeopleService } from './people.service.ts';

@Controller()
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get('staff')
  @Roles('ADMIN')
  listStaff(@CurrentActor() actor: Actor, @Query(new ZodPipe(peopleQuery)) query: PeopleQuery) {
    return this.people.listStaff(actor, query);
  }

  @Post('staff')
  @Roles('ADMIN')
  registerStaff(@CurrentActor() actor: Actor, @Body(new ZodPipe(staffInput)) input: StaffInput) {
    return this.people.registerStaff(actor, input);
  }

  @Get('suppliers')
  @Roles('ADMIN', 'FACTORY_STAFF')
  listSuppliers(@CurrentActor() actor: Actor, @Query(new ZodPipe(peopleQuery)) query: PeopleQuery) {
    return this.people.listSuppliers(actor, query);
  }

  @Post('suppliers')
  @Roles('ADMIN', 'FACTORY_STAFF')
  registerSupplier(@CurrentActor() actor: Actor, @Body(new ZodPipe(supplierInput)) input: SupplierInput) {
    return this.people.registerSupplier(actor, input);
  }

  @Patch('suppliers/:id')
  @Roles('ADMIN', 'FACTORY_STAFF')
  updateSupplier(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(supplierUpdate)) input: SupplierUpdate,
  ) {
    return this.people.updateSupplier(actor, id, input);
  }

  @Get('collectors')
  @Roles('ADMIN', 'FACTORY_STAFF')
  listCollectors(@CurrentActor() actor: Actor, @Query(new ZodPipe(peopleQuery)) query: PeopleQuery) {
    return this.people.listCollectors(actor, query);
  }

  @Post('collectors')
  @Roles('ADMIN', 'FACTORY_STAFF')
  registerCollector(@CurrentActor() actor: Actor, @Body(new ZodPipe(collectorInput)) input: CollectorInput) {
    return this.people.registerCollector(actor, input);
  }

  @Get('me/round')
  @Roles('COLLECTOR')
  round(@CurrentActor() actor: Actor) {
    return this.people.round(actor);
  }

  @Post('users/:id/reset-password')
  @Roles('ADMIN', 'FACTORY_STAFF')
  @HttpCode(204)
  resetPassword(@CurrentActor() actor: Actor, @Param('id', idPipe) id: string) {
    return this.people.resetPassword(actor, id);
  }

  @Patch('users/:id/active')
  @Roles('ADMIN', 'FACTORY_STAFF')
  setActive(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(activeInput)) input: { active: boolean },
  ) {
    return this.people.setActive(actor, id, input.active);
  }
}
