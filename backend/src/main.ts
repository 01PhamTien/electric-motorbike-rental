import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Existing self-hosted model photos are shared with the mobile client. Expose only this public asset directory.
  const legacyModelPhotos = resolve(process.cwd(), '../frontend/public/images/vehicle-models');
  if (existsSync(legacyModelPhotos)) {
    app.useStaticAssets(legacyModelPhotos, { prefix: '/images/vehicle-models/', index: false, dotfiles: 'deny', redirect: false });
  }
  app.setGlobalPrefix('api');
  app.enableCors({
  origin: [
    'http://localhost:5173',
    'https://volgo.gt.tc',
    'http://volgo.gt.tc',
  ],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'ngrok-skip-browser-warning',
  ],
  credentials: true,
});
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );

  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const config = new DocumentBuilder()
      .setTitle('Electric Motorbike Rental API')
      .setDescription('API quản lý và cho thuê xe máy điện tại Đà Nẵng')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(Number(process.env.PORT || 3000));
}
bootstrap();
