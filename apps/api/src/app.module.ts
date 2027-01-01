import { Controller, Get, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Public } from './auth/actor.ts';
import { AuthController } from './auth/auth.controller.ts';
import { AuthGuard } from './auth/auth.guard.ts';
import { AuthService } from './auth/auth.service.ts';
import { ErrorFilter } from './common/error-filter.ts';
import type { Config } from './config.ts';
import { DatabaseModule } from './database/database.module.ts';
import { DeliveriesController } from './deliveries/deliveries.controller.ts';
import { DeliveriesService } from './deliveries/deliveries.service.ts';
import { SuggestionsService } from './deliveries/suggestions.service.ts';
import { FactoriesController } from './factories/factories.controller.ts';
import { FactoriesService } from './factories/factories.service.ts';
import { LedgerService } from './ledger/ledger.service.ts';
import { NotificationsController, NotificationsService } from './notifications/notifications.ts';
import { PeopleController } from './people/people.controller.ts';
import { PeopleService } from './people/people.service.ts';
import { PricingController } from './pricing/pricing.controller.ts';
import { PricingService } from './pricing/pricing.service.ts';
import { TripsController } from './trips/trips.controller.ts';
import { TripsService } from './trips/trips.service.ts';

@Controller()
class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get('health')
  @Public()
  health() {
    return { ok: true };
  }

  @Get('ready')
  @Public()
  async ready() {
    await this.connection.db!.command({ ping: 1 });
    return { ok: true };
  }
}

@Module({})
export class AppModule {
  static with(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        MongooseModule.forRoot(config.MONGODB_URI, {
          dbName: config.MONGODB_DB,
          maxPoolSize: 10,
          serverSelectionTimeoutMS: 8000,
          retryAttempts: 2,
          writeConcern: { w: 'majority' },
        }),
        DatabaseModule,
      ],
      controllers: [
        HealthController,
        AuthController,
        FactoriesController,
        PeopleController,
        PricingController,
        DeliveriesController,
        TripsController,
        NotificationsController,
      ],
      providers: [
        { provide: 'CONFIG', useValue: config },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        AuthService,
        FactoriesService,
        PeopleService,
        PricingService,
        LedgerService,
        DeliveriesService,
        SuggestionsService,
        TripsService,
        NotificationsService,
      ],
    };
  }
}
