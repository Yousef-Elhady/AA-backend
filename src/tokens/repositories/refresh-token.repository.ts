import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { RefreshToken } from '../entities/refresh-token.entity';

export interface CreateRefreshTokenInput {
  id: string;
  userId: number;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

@Injectable()
export class RefreshTokenRepository {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly repository: Repository<RefreshToken>,
  ) {}

  async createAndSave(input: CreateRefreshTokenInput): Promise<RefreshToken> {
    const entity = this.repository.create({
      id: input.id,
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      replacedByTokenId: null,
    });
    return this.repository.save(entity);
  }

  async findById(id: string): Promise<RefreshToken | null> {
    return this.repository.findOneBy({ id });
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.repository.findOneBy({ tokenHash });
  }

  async revokeById(
    id: string,
    revokedAt: Date = new Date(),
    replacedByTokenId: string | null = null,
  ): Promise<void> {
    await this.repository.update(
      { id },
      {
        revokedAt,
        replacedByTokenId,
      },
    );
  }

  async revokeFamily(
    familyId: string,
    revokedAt: Date = new Date(),
  ): Promise<void> {
    await this.repository.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt },
    );
  }

  async revokeAllForUser(
    userId: number,
    revokedAt: Date = new Date(),
  ): Promise<void> {
    await this.repository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt },
    );
  }

  async deleteExpired(now: Date = new Date()): Promise<number> {
    const result = await this.repository.delete({
      expiresAt: LessThanOrEqual(now),
    });
    return result.affected ?? 0;
  }
}
