import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from './crypto.ts';
import { db } from './db.ts';

export type UserRole = 'citizen' | 'lawyer' | 'admin';

export type Permission =
  | 'question:create'
  | 'question:read_public'
  | 'question:read_own'
  | 'question:read_private_verified'
  | 'question:answer'
  | 'appointment:create_own'
  | 'appointment:read_own'
  | 'appointment:manage_own'
  | 'appointment:manage_assigned'
  | 'dossier:create_assigned'
  | 'dossier:read_own'
  | 'dossier:manage_assigned'
  | 'document:create_own'
  | 'document:read_own'
  | 'document:delete_own'
  | 'review:create_own'
  | 'lawyer:onboard'
  | 'admin:verify_lawyer'
  | 'admin:manage_users'
  | 'admin:moderate_forum'
  | 'admin:view_audit_logs';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  citizen: [
    'question:create',
    'question:read_public',
    'question:read_own',
    'appointment:create_own',
    'appointment:read_own',
    'appointment:manage_own',
    'dossier:read_own',
    'document:create_own',
    'document:read_own',
    'document:delete_own',
    'review:create_own',
  ],
  lawyer: [
    'question:read_public',
    'question:read_own',
    'question:read_private_verified',
    'question:answer',
    'appointment:read_own',
    'appointment:manage_assigned',
    'dossier:create_assigned',
    'dossier:read_own',
    'dossier:manage_assigned',
    'document:read_own',
    'lawyer:onboard',
  ],
  admin: [
    'question:read_public',
    'admin:verify_lawyer',
    'admin:manage_users',
    'admin:moderate_forum',
    'admin:view_audit_logs',
  ],
};

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  permissions: readonly Permission[];
  jti: string;
  lawyerProfileId: string | null;
  lawyerVerified: boolean;
}

export interface JwtClaims {
  sub: string;
  role: UserRole;
  jti: string;
  iat?: number;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function issueAccessToken(userId: string, role: UserRole): { token: string; jti: string; expiresInSeconds: number } {
  const jti = crypto.randomUUID();
  const expiresInSeconds = 60 * 60 * 4; // 4 hours
  const payload: JwtClaims = { sub: userId, role, jti };
  const token = jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
    issuer: 'juridixe-api',
    audience: 'juridixe-web',
  });
  return { token, jti, expiresInSeconds };
}

export function recordAuditLog(params: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  resource: string;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  detail?: string;
}): void {
  try {
    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, resource, outcome, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.actorId ?? null,
      params.actorRole ?? null,
      params.action,
      params.resource,
      params.outcome,
      params.detail ?? null,
      new Date().toISOString()
    );
  } catch {
    // Audit logging should never crash request flow
  }
}

function resolveUserFromToken(token: string): AuthenticatedUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'juridixe-api',
      audience: 'juridixe-web',
    }) as JwtClaims;

    if (!decoded?.sub || !decoded?.jti) return null;

    // Check token revocation list
    const revoked = db
      .prepare('SELECT jti FROM revoked_tokens WHERE jti = ?')
      .get(decoded.jti) as { jti: string } | undefined;
    if (revoked) return null;

    const userRow = db
      .prepare('SELECT id, email, full_name, role, is_active FROM users WHERE id = ?')
      .get(decoded.sub) as
      | { id: string; email: string; full_name: string; role: UserRole; is_active: number }
      | undefined;

    if (!userRow || userRow.is_active !== 1) return null;

    let lawyerProfileId: string | null = null;
    let lawyerVerified = false;

    if (userRow.role === 'lawyer') {
      const lp = db
        .prepare('SELECT id, verification_status FROM lawyer_profiles WHERE user_id = ?')
        .get(userRow.id) as { id: string; verification_status: string } | undefined;
      if (lp) {
        lawyerProfileId = lp.id;
        lawyerVerified = lp.verification_status === 'verified';
      }
    }

    const basePermissions = ROLE_PERMISSIONS[userRow.role] ?? [];
    const effectivePermissions =
      userRow.role === 'lawyer' && !lawyerVerified
        ? basePermissions.filter(
            (p) =>
              p !== 'question:answer' &&
              p !== 'question:read_private_verified' &&
              p !== 'dossier:create_assigned' &&
              p !== 'dossier:manage_assigned' &&
              p !== 'appointment:manage_assigned'
          )
        : basePermissions;

    return {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      permissions: effectivePermissions,
      jti: decoded.jti,
      lawyerProfileId,
      lawyerVerified,
    };
  } catch {
    return null;
  }
}

export function optionalJWT(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) {
      const resolved = resolveUserFromToken(token);
      if (resolved) {
        req.user = resolved;
      }
    }
  }
  next();
}

export function authenticateJWT(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise (jeton Bearer manquant).' });
    return;
  }
  const token = header.slice(7).trim();
  const resolved = resolveUserFromToken(token);
  if (!resolved) {
    res.status(401).json({ error: 'Jeton JWT invalide, expiré ou révoqué.' });
    return;
  }
  req.user = resolved;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'ROLE_ACCESS_DENIED',
        resource: req.originalUrl,
        outcome: 'DENIED',
        detail: `Rôle requis: ${allowedRoles.join(', ')}`,
      });
      res.status(403).json({ error: 'Accès refusé : rôle insuffisant.' });
      return;
    }
    next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'PERMISSION_DENIED',
        resource: req.originalUrl,
        outcome: 'DENIED',
        detail: `Permission requise: ${permission}`,
      });
      res.status(403).json({
        error:
          req.user.role === 'lawyer' && !req.user.lawyerVerified
            ? 'Accès restreint : votre inscription au Barreau est en attente de vérification par un administrateur.'
            : `Permission insuffisante (${permission}).`,
      });
      return;
    }
    next();
  };
}
