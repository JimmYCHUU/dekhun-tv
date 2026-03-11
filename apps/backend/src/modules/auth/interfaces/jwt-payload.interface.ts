/** JWT payload shape embedded in access tokens */
export interface JwtPayload {
  /** User UUID */
  sub: string;
  /** User email */
  email: string;
  /** User role for RBAC */
  role: string;
  /** Issued-at timestamp (seconds) */
  iat?: number;
  /** Expiry timestamp (seconds) */
  exp?: number;
}
