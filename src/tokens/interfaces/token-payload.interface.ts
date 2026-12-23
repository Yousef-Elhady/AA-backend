import { UserRole } from '../../users/enums/user-role.enum';

export type TokenType = 'access' | 'refresh';

export interface AccessTokenPayload {
  sub: number;
  email: string;
  role: UserRole;
  type: 'access';
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: number;
  jti: string;
  familyId: string;
  type: 'refresh';
  iat?: number;
  exp?: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
}
