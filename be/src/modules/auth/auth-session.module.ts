import { Global, Module } from '@nestjs/common';

import { RedisModule } from 'src/infrastructure/redis/redis.module';

import { AuthSessionService } from './service/auth-session.service';

/**
 * @Global() để AuthSessionService có thể được
 * inject vào AccessTokenGuard / OptionalAccessTokenGuard
 * ở bất kỳ module nào mà không cần import lại.
 *
 * Import module này ở AppModule là đủ.
 */
@Global()
@Module({
  imports: [RedisModule],

  providers: [AuthSessionService],

  exports: [AuthSessionService],
})
export class AuthSessionModule {}
