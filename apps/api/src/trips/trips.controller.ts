import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  assignPickupInput,
  missedInput,
  pickupInput,
  pickupsQuery,
  positionsInput,
  problemInput,
  startTripInput,
} from '@tea/shared';
import type { MissedReason, PickupInput, PickupsQuery, PositionsInput, ProblemInput, StartTripInput } from '@tea/shared';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import { idPipe, ZodPipe } from '../common/zod-pipe.ts';
import { TripsService } from './trips.service.ts';

@Controller()
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Get('me/pickup')
  @Roles('SUPPLIER')
  myPickup(@CurrentActor() actor: Actor) {
    return this.trips.myPickup(actor);
  }

  @Post('me/pickup')
  @Roles('SUPPLIER')
  request(@CurrentActor() actor: Actor, @Body(new ZodPipe(pickupInput)) input: PickupInput) {
    return this.trips.request(actor, input);
  }

  @Post('me/pickup/cancel')
  @Roles('SUPPLIER')
  @HttpCode(200)
  cancel(@CurrentActor() actor: Actor) {
    return this.trips.cancel(actor);
  }

  @Get('me/trip')
  @Roles('COLLECTOR')
  myTrip(@CurrentActor() actor: Actor) {
    return this.trips.myTrip(actor);
  }

  @Post('me/trip/start')
  @Roles('COLLECTOR')
  @HttpCode(200)
  start(@CurrentActor() actor: Actor, @Body(new ZodPipe(startTripInput)) input: StartTripInput) {
    return this.trips.start(actor, input);
  }

  @Post('me/trip/stops/:id/missed')
  @Roles('COLLECTOR')
  @HttpCode(200)
  miss(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(missedInput)) input: { reason: MissedReason },
  ) {
    return this.trips.miss(actor, id, input.reason);
  }

  @Post('me/trip/positions')
  @Roles('COLLECTOR')
  @HttpCode(204)
  addPositions(@CurrentActor() actor: Actor, @Body(new ZodPipe(positionsInput)) input: PositionsInput) {
    return this.trips.addPositions(actor, input);
  }

  @Post('me/trip/finish')
  @Roles('COLLECTOR')
  @HttpCode(200)
  finish(@CurrentActor() actor: Actor) {
    return this.trips.finish(actor);
  }

  @Post('me/problems')
  @Roles('COLLECTOR')
  @HttpCode(204)
  reportProblem(@CurrentActor() actor: Actor, @Body(new ZodPipe(problemInput)) input: ProblemInput) {
    return this.trips.reportProblem(actor, input);
  }

  @Get('trips/today')
  @Roles('ADMIN', 'FACTORY_STAFF')
  today(@CurrentActor() actor: Actor, @Query(new ZodPipe(pickupsQuery)) query: PickupsQuery) {
    return this.trips.today(actor, query);
  }

  @Post('pickups/:id/assign')
  @Roles('ADMIN', 'FACTORY_STAFF')
  @HttpCode(200)
  assign(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(assignPickupInput)) input: { collectorId: string },
  ) {
    return this.trips.assign(actor, id, input.collectorId);
  }
}
