import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, timingSafeEqual } from 'node:crypto';
import { User } from '../users/entities/user.entity';
import {
  AccessTokenPayload,
  RefreshTokenPayload,
} from './interfaces/token-payload.interface';

export type JwtUserClaims = Pick<User, 'userId' | 'email' | 'role'>;

const DEFAULT_ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
const DEFAULT_REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

@Injectable()
export class TokensService {
  constructor(private readonly jwtService: JwtService) {}

  get accessTokenTtlSeconds(): number {
    const parsed = Number(process.env.JWT_ACCESS_TTL_SECONDS);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_ACCESS_TTL_SECONDS;
  }

  get refreshTokenTtlSeconds(): number {
    const parsed = Number(process.env.JWT_REFRESH_TTL_SECONDS);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_REFRESH_TTL_SECONDS;
  }

  private get accessSecret(): string {
    return (
      process.env.JWT_ACCESS_SECRET ??
      process.env.JWT_SECRET ??
      'PlaceHolder until we use real env vars'
    );
  }

  private get refreshSecret(): string {
    return process.env.JWT_REFRESH_SECRET ?? 'PlaceHolder until we use real env vars}';
  }

  async generateAccessToken(user: JwtUserClaims): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.userId,
      email: user.email,
      role: user.role,
      type: 'access',
    };

    return this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessTokenTtlSeconds,
    });
  }

  async generateRefreshToken(
    claims: Omit<RefreshTokenPayload, 'type' | 'iat' | 'exp'>,
  ): Promise<{ token: string; expiresAt: Date }> {
    const ttlSeconds = this.refreshTokenTtlSeconds;
    const payload: RefreshTokenPayload = {
      ...claims,
      type: 'refresh',
    };

    const token = await this.jwtService.signAsync(payload, {
      secret: this.refreshSecret,
      expiresIn: ttlSeconds,
    });

    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    return { token, expiresAt };
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        token,
        { secret: this.accessSecret },
      );

      if (payload.type !== 'access') {
        throw new UnauthorizedException('Invalid access token type');
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Access token has expired');
      }
      throw new UnauthorizedException('Invalid access token');
    }
  }

  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        token,
        { secret: this.refreshSecret },
      );

      if (payload.type !== 'refresh') {
        throw new UnauthorizedException('Invalid refresh token type');
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Refresh token has expired');
      }
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  /**
   * Hashes a refresh token using SHA-256 so raw tokens are never stored in the DB.
   * SHA-256 avoids bcrypt's 72-byte limit on JWTs and enables indexed DB lookups.
   */
  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Constant-time comparison between a raw token's hash and a stored hash.
   */
  verifyTokenHash(token: string, expectedHash: string): boolean {
    const actualHash = this.hashToken(token);
    const actualBuffer = Buffer.from(actualHash, 'hex');
    const expectedBuffer = Buffer.from(expectedHash, 'hex');

    if (actualBuffer.length !== expectedBuffer.length) {
      return false;
    }

    return timingSafeEqual(actualBuffer, expectedBuffer);
  }
}
