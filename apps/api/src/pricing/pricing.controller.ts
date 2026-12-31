import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { factoryQuery, priceInput } from '@tea/shared';
import type { PriceInput } from '@tea/shared';
import { CurrentActor, Roles } from '../auth/actor.ts';
import type { Actor } from '../auth/actor.ts';
import { idPipe, ZodPipe } from '../common/zod-pipe.ts';
import { DeliveriesService } from '../deliveries/deliveries.service.ts';
import { PricingService } from './pricing.service.ts';

@Controller('prices')
export class PricingController {
  constructor(
    private readonly pricing: PricingService,
    private readonly deliveries: DeliveriesService,
  ) {}

  @Get()
  @Roles('ADMIN', 'FACTORY_STAFF')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(factoryQuery)) query: { factoryId?: string }) {
    return this.pricing.list(actor, query.factoryId);
  }

  @Get('today')
  @Roles('SUPPLIER', 'COLLECTOR')
  today(@CurrentActor() actor: Actor) {
    return this.pricing.today(actor);
  }

  @Post()
  @Roles('ADMIN', 'FACTORY_STAFF')
  propose(@CurrentActor() actor: Actor, @Body(new ZodPipe(priceInput)) input: PriceInput) {
    return this.pricing.propose(actor, input);
  }

  @Post(':id/approve')
  @Roles('ADMIN')
  @HttpCode(200)
  async approve(@CurrentActor() actor: Actor, @Param('id', idPipe) id: string) {
    const price = await this.pricing.decide(actor, id, 'APPROVED');
    const priced = await this.deliveries.pricePending(actor, price.factoryId);
    return { price: this.pricing.view(price), priced };
  }

  @Post(':id/reject')
  @Roles('ADMIN')
  @HttpCode(200)
  async reject(@CurrentActor() actor: Actor, @Param('id', idPipe) id: string) {
    return this.pricing.view(await this.pricing.decide(actor, id, 'REJECTED'));
  }
}
