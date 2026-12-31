import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  confirmInput,
  correctionInput,
  deliveriesQuery,
  readingInput,
  ROLES,
  suggestCollectorsQuery,
  summaryQuery,
  weighInput,
} from '@tea/shared';
import type {
  ConfirmInput,
  CorrectionInput,
  DeliveriesQuery,
  ReadingInput,
  SuggestCollectorsQuery,
  SummaryQuery,
  WeighInput,
} from '@tea/shared';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import { ApiError } from '../common/api-error.ts';
import { idPipe, ZodPipe } from '../common/zod-pipe.ts';
import { LedgerService } from '../ledger/ledger.service.ts';
import { DeliveriesService } from './deliveries.service.ts';
import { SuggestionsService } from './suggestions.service.ts';

@Controller()
export class DeliveriesController {
  constructor(
    private readonly deliveries: DeliveriesService,
    private readonly suggestions: SuggestionsService,
    private readonly ledger: LedgerService,
  ) {}

  @Get('deliveries')
  @Roles(...ROLES)
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(deliveriesQuery)) query: DeliveriesQuery) {
    return this.deliveries.list(actor, query);
  }

  @Get('deliveries/summary')
  @Roles('ADMIN', 'FACTORY_STAFF')
  summary(@CurrentActor() actor: Actor, @Query(new ZodPipe(summaryQuery)) query: SummaryQuery) {
    return this.deliveries.summary(actor, query);
  }

  @Post('deliveries/readings')
  @Roles('SUPPLIER', 'COLLECTOR')
  addReading(
    @CurrentActor() actor: Actor,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(readingInput)) input: ReadingInput,
  ) {
    // Made once per entry on the phone, so a retry on a bad connection is not a second entry.
    if (!key || !/^[\w-]{16,64}$/.test(key)) {
      throw new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header');
    }
    return this.deliveries.addReading(actor, key, input);
  }

  @Post('deliveries/weigh')
  @Roles('ADMIN', 'FACTORY_STAFF')
  @HttpCode(200)
  weigh(@CurrentActor() actor: Actor, @Body(new ZodPipe(weighInput)) input: WeighInput) {
    return this.deliveries.weigh(actor, input);
  }

  @Post('deliveries/:id/confirm')
  @Roles('ADMIN', 'FACTORY_STAFF')
  @HttpCode(200)
  confirm(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(confirmInput)) input: ConfirmInput,
  ) {
    return this.deliveries.confirm(actor, id, input);
  }

  @Post('deliveries/:id/correct')
  @Roles('ADMIN', 'FACTORY_STAFF')
  @HttpCode(200)
  correct(
    @CurrentActor() actor: Actor,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(correctionInput)) input: CorrectionInput,
  ) {
    return this.deliveries.correct(actor, id, input);
  }

  @Get('collectors/suggestions')
  @Roles('ADMIN', 'FACTORY_STAFF')
  suggest(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(suggestCollectorsQuery)) query: SuggestCollectorsQuery,
  ) {
    return this.suggestions.suggest(actor, query);
  }

  @Get('me/account')
  @Roles('SUPPLIER')
  account(@CurrentActor() actor: Actor) {
    return this.ledger.balance(actor.id);
  }
}
