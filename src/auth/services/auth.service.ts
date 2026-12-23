import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordService } from '../../password/password.service';
import { RefreshTokenService } from '../../tokens/refresh-token.service';
import { UsersService } from '../../users/users.service';
import { LoginDto } from '../dto/login.dto';
import { RefreshTokenDto } from '../dto/refresh-token.dto';
import { SignUpDto } from '../dto/signup.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly passwordService: PasswordService,
    private readonly usersService: UsersService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  async signup(signupDto: SignUpDto) {
    const existingUser = await this.usersService.findByEmail(signupDto.email);

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const hashedPassword = await this.passwordService.hashPassword(
      signupDto.password,
    );

    const newFormattedEmail = signupDto.email.toLowerCase().trim();
    const user = await this.usersService.createUser({
      facultyId: signupDto.facultyId,
      email: newFormattedEmail,
      name: signupDto.name,
      passwordHash: hashedPassword,
    });

    const { tokens } = await this.refreshTokenService.createSession(user);
    const { passwordHash: _, ...safeUser } = user;

    return {
      user: safeUser,
      ...tokens,
    };
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(loginDto.email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValidPassword = await this.passwordService.verifyPassword(
      loginDto.password,
      user.passwordHash,
    );

    if (!isValidPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const { tokens } = await this.refreshTokenService.createSession(user);
    const { passwordHash: _, ...safeUser } = user;

    return {
      user: safeUser,
      ...tokens,
    };
  }

  async refresh(refreshTokenDto: RefreshTokenDto) {
    return this.refreshTokenService.rotateRefreshToken(
      refreshTokenDto.refreshToken,
    );
  }

  async logout(refreshTokenDto: RefreshTokenDto) {
    await this.refreshTokenService.revokeRefreshToken(
      refreshTokenDto.refreshToken,
    );
    return { message: 'Logged out successfully' };
  }

  async logoutAll(userId: number) {
    await this.refreshTokenService.revokeAllUserSessions(userId);
    return { message: 'Logged out from all sessions successfully' };
  }
}
