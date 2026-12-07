import { Module } from '@nestjs/common';
import { AuthService } from './services/auth.service';
import { PasswordService } from '../password/password.service';
import { UsersService } from '../users/users.service';

@Module({
  providers: [AuthService, PasswordService,UsersService],
})
export class AuthModule {}