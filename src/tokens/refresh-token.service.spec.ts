import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { UserType } from '../users/enums/user-type.enum';
import { UsersService } from '../users/users.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { RefreshTokenService } from './refresh-token.service';
import { RefreshTokenRepository } from './repositories/refresh-token.repository';
import { TokensService } from './tokens.service';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
  getRepositoryToken: (entity: unknown) => entity,
}));

jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn().mockImplementation(() => ({
    signAsync: jest.fn(
      (payload: Record<string, unknown>, options: jwt.SignOptions & { secret: string }) =>
        Promise.resolve(
          jwt.sign(payload, options.secret, {
            expiresIn: options.expiresIn,
          }),
        ),
    ),
    verifyAsync: jest.fn(
      (token: string, options: { secret: string }) =>
        new Promise((resolve, reject) => {
          jwt.verify(token, options.secret, (err, decoded) => {
            if (err) reject(err);
            else resolve(decoded);
          });
        }),
    ),
  })),
}));

describe('RefreshTokenService', () => {
  let service: RefreshTokenService;
  let tokensService: TokensService;
  let storedTokens: Map<string, RefreshToken>;
  let mockRepo: jest.Mocked<RefreshTokenRepository>;
  let mockUsersService: jest.Mocked<Pick<UsersService, 'findById'>>;

  const mockUser: User = {
    userId: 1,
    facultyId: 1,
    email: 'yousef@example.com',
    fullName: 'yousef',
    isForeign: false,
    type: UserType.GENERAL,
    role: UserRole.STUDENT,
    passwordHash: 'hashed-pw',
    dataRelated: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    storedTokens = new Map<string, RefreshToken>();

    mockRepo = {
      createAndSave: jest.fn(async (input) => {
        const record: RefreshToken = {
          ...input,
          revokedAt: null,
          replacedByTokenId: null,
          createdAt: new Date(),
        };
        storedTokens.set(record.id, record);
        return { ...record };
      }),
      findById: jest.fn(async (id) => {
        const found = storedTokens.get(id);
        return found ? { ...found } : null;
      }),
      findByTokenHash: jest.fn(async (tokenHash) => {
        for (const record of storedTokens.values()) {
          if (record.tokenHash === tokenHash) {
            return { ...record };
          }
        }
        return null;
      }),
      revokeById: jest.fn(async (id, revokedAt = new Date(), replacedBy = null) => {
        const record = storedTokens.get(id);
        if (record) {
          record.revokedAt = revokedAt;
          record.replacedByTokenId = replacedBy;
        }
      }),
      revokeFamily: jest.fn(async (familyId, revokedAt = new Date()) => {
        for (const record of storedTokens.values()) {
          if (record.familyId === familyId && record.revokedAt === null) {
            record.revokedAt = revokedAt;
          }
        }
      }),
      revokeAllForUser: jest.fn(async (userId, revokedAt = new Date()) => {
        for (const record of storedTokens.values()) {
          if (record.userId === userId && record.revokedAt === null) {
            record.revokedAt = revokedAt;
          }
        }
      }),
      deleteExpired: jest.fn(async (now = new Date()) => {
        let count = 0;
        for (const [id, record] of storedTokens.entries()) {
          if (record.expiresAt <= now) {
            storedTokens.delete(id);
            count += 1;
          }
        }
        return count;
      }),
    } as unknown as jest.Mocked<RefreshTokenRepository>;

    mockUsersService = {
      findById: jest.fn(async (id) => (id === mockUser.userId ? mockUser : null)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtService,
        TokensService,
        RefreshTokenService,
        { provide: RefreshTokenRepository, useValue: mockRepo },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    service = module.get(RefreshTokenService);
    tokensService = module.get(TokensService);
  });

  it('creates a session and stores only the SHA-256 hash of the refresh token', async () => {
    const { tokens, tokenId } = await service.createSession(mockUser);

    expect(tokens.accessToken).toBeDefined();
    expect(tokens.refreshToken).toBeDefined();

    const stored = storedTokens.get(tokenId);
    expect(stored).toBeDefined();
    expect(stored?.tokenHash).not.toBe(tokens.refreshToken);
    expect(stored?.tokenHash).toBe(tokensService.hashToken(tokens.refreshToken));
    expect(
      tokensService.verifyTokenHash(tokens.refreshToken, stored!.tokenHash),
    ).toBe(true);
  });

  it('rotates a valid refresh token and revokes the old one', async () => {
    const { tokens: initial, tokenId: oldId } =
      await service.createSession(mockUser);

    const rotated = await service.rotateRefreshToken(initial.refreshToken);
    expect(rotated.accessToken).toBeDefined();
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    const oldRecord = storedTokens.get(oldId);
    expect(oldRecord?.revokedAt).not.toBeNull();
    expect(oldRecord?.replacedByTokenId).not.toBeNull();
  });

  it('revokes the entire token family when a revoked refresh token is reused', async () => {
    const { tokens: initial, tokenId: oldId } =
      await service.createSession(mockUser);
    const rotated = await service.rotateRefreshToken(initial.refreshToken);

    await expect(
      service.rotateRefreshToken(initial.refreshToken),
    ).rejects.toThrow(UnauthorizedException);

    const oldRecord = storedTokens.get(oldId);
    const newRecord = await mockRepo.findByTokenHash(
      tokensService.hashToken(rotated.refreshToken),
    );
    expect(oldRecord?.revokedAt).not.toBeNull();
    expect(newRecord?.revokedAt).not.toBeNull();
  });

  it('rejects an expired refresh token stored in the database', async () => {
    const { tokens, tokenId } = await service.createSession(mockUser);
    const stored = storedTokens.get(tokenId)!;
    stored.expiresAt = new Date(Date.now() - 1000);

    await expect(
      service.rotateRefreshToken(tokens.refreshToken),
    ).rejects.toThrow(UnauthorizedException);
    expect(stored.revokedAt).not.toBeNull();
  });

  it('revokes the refresh token on logout', async () => {
    const { tokens, tokenId } = await service.createSession(mockUser);

    await service.revokeRefreshToken(tokens.refreshToken);
    expect(storedTokens.get(tokenId)?.revokedAt).not.toBeNull();
  });
});
