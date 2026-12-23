import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UsersService } from '../users/users.service';
import { TokenPair } from './interfaces/token-payload.interface';
import { RefreshTokenRepository } from './repositories/refresh-token.repository';
import { JwtUserClaims, TokensService } from './tokens.service';

@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly tokensService: TokensService,
    private readonly refreshTokenRepository: RefreshTokenRepository,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Generates an access + refresh token pair and stores only the hashed refresh token in DB.
   */
  async createSession(
    user: JwtUserClaims,
    familyId: string = randomUUID(),
  ): Promise<{ tokens: TokenPair; tokenId: string }> {
    const tokenId = randomUUID();

    const [accessToken, { token: refreshToken, expiresAt }] = await Promise.all([
      this.tokensService.generateAccessToken(user),
      this.tokensService.generateRefreshToken({
        sub: user.userId,
        jti: tokenId,
        familyId,
      }),
    ]);

    const tokenHash = this.tokensService.hashToken(refreshToken);

    await this.refreshTokenRepository.createAndSave({
      id: tokenId,
      userId: user.userId,
      familyId,
      tokenHash,
      expiresAt,
    });

    return {
      tokenId,
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: this.tokensService.accessTokenTtlSeconds,
        refreshExpiresIn: this.tokensService.refreshTokenTtlSeconds,
      },
    };
  }

  /**
   * Validates, rotates, and replaces a refresh token.
   * Rejects expired tokens and revokes the whole token family on reuse.
   */
  async rotateRefreshToken(rawRefreshToken: string): Promise<TokenPair> {
    const payload =
      await this.tokensService.verifyRefreshToken(rawRefreshToken);
    const tokenHash = this.tokensService.hashToken(rawRefreshToken);
    const storedToken =
      await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (!storedToken) {
      throw new UnauthorizedException('Refresh token not recognized');
    }

    if (
      !this.tokensService.verifyTokenHash(
        rawRefreshToken,
        storedToken.tokenHash,
      )
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (storedToken.id !== payload.jti || storedToken.userId !== payload.sub) {
      await this.refreshTokenRepository.revokeFamily(storedToken.familyId);
      throw new UnauthorizedException('Refresh token mismatch');
    }

    // Reuse detection: if a revoked token is presented again, compromise is assumed.
    if (storedToken.revokedAt !== null) {
      await this.refreshTokenRepository.revokeFamily(storedToken.familyId);
      throw new UnauthorizedException(
        'Refresh token reuse detected. Session family revoked.',
      );
    }

    const now = new Date();
    if (storedToken.expiresAt <= now) {
      await this.refreshTokenRepository.revokeById(storedToken.id, now);
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.usersService.findById(storedToken.userId);
    if (!user) {
      await this.refreshTokenRepository.revokeFamily(storedToken.familyId, now);
      throw new UnauthorizedException('User no longer exists');
    }

    if (user.dataRelated?.isActive === false) {
      await this.refreshTokenRepository.revokeAllForUser(user.userId, now);
      throw new ForbiddenException('Account has been disabled');
    }

    const { tokens, tokenId: newTokenId } = await this.createSession(
      user,
      storedToken.familyId,
    );

    await this.refreshTokenRepository.revokeById(
      storedToken.id,
      now,
      newTokenId,
    );

    return tokens;
  }

  /**
   * Revokes a single refresh token (logout). Works even if the JWT is already expired.
   */
  async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    const tokenHash = this.tokensService.hashToken(rawRefreshToken);
    const storedToken =
      await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (storedToken && storedToken.revokedAt === null) {
      await this.refreshTokenRepository.revokeById(storedToken.id, new Date());
    }
  }

  /**
   * Revokes all active refresh tokens for a user (logout from all devices).
   */
  async revokeAllUserSessions(userId: number): Promise<void> {
    await this.refreshTokenRepository.revokeAllForUser(userId, new Date());
  }

  /**
   * Deletes expired refresh tokens from the database.
   */
  async cleanupExpiredTokens(): Promise<number> {
    return this.refreshTokenRepository.deleteExpired(new Date());
  }
}
