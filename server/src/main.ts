import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind Caddy: the client's IP comes from X-Forwarded-For (used by the request limits).
  app.set('trust proxy', 1);
  // Don't advertise the framework (Caddy adds the other security headers in front).
  app.disable('x-powered-by');
  // Lets running arena rooms refund spent energy when the server stops (docker restart, deploy).
  app.enableShutdownHooks();
  app.setGlobalPrefix('api');
  app.enableCors({ origin: (process.env.CLIENT_ORIGIN ?? 'http://localhost:4300').split(',') });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`PuzzleArena API -> http://localhost:${port}/api`);
}
bootstrap();
