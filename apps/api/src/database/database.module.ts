import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditService } from './audit.service.ts';
import { MODELS } from './schemas.ts';

const models = MongooseModule.forFeature(MODELS);

@Global()
@Module({ imports: [models], providers: [AuditService], exports: [models, AuditService] })
export class DatabaseModule {}
