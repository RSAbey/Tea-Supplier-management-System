import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.ts';
import type { Config } from './config.ts';

export async function createApp(config: Config): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config), {
    logger: config.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
    abortOnError: false,
  });
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api/v1');
  app.use(helmet(), cookieParser());
  app.enableShutdownHooks();
  return app;
}
