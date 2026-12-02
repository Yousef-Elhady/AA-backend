import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { PasswordModule } from './password/password.module';
import { TokensModule } from './tokens/tokens.module';

@Module({
  imports: [UsersModule, PasswordModule, TokensModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
