import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody: true preserves the exact request bytes on req.rawBody
  // alongside the normal parsed body — needed to verify Razorpay's
  // webhook HMAC signature correctly. Every other route is unaffected;
  // req.body still works exactly as before everywhere else.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5174';
  let webOrigins = [webOrigin];
  if (process.env.NODE_ENV !== 'production') {
    const loopback = /^(https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.exec(webOrigin);
    if (loopback) {
      const [, scheme, port = ''] = loopback;
      webOrigins = ['localhost', '127.0.0.1', '[::1]'].map(host => scheme + host + port);
    }
  }
  app.enableCors({
    origin: webOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT ?? 4000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`PolyHub API running on http://localhost:${port}`);
}

bootstrap();
