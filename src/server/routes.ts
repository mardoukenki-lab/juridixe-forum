import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  decryptAES256,
  encryptAES256,
  hashPassword,
  isAesEnvConfigured,
  isJwtEnvConfigured,
  verifyPassword,
} from './crypto.ts';
import { db } from './db.ts';
import { verifyGoogleFirebaseIdToken } from './googleAuth.ts';
import {
  authenticateJWT,
  issueAccessToken,
  optionalJWT,
  recordAuditLog,
  requirePermission,
  requireRole,
  type UserRole,
} from './rbac.ts';

export const apiRouter = Router();

// Limitation de débit stricte sur les routes d'authentification (par IP).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
});

// Limitation générale de l'API.
apiRouter.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Trop de requêtes. Réessayez plus tard.' },
  })
);

function safeJsonParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ============================================================================
// Health & Public Stats
// ============================================================================

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aesConfigured: isAesEnvConfigured(),
    jwtConfigured: isJwtEnvConfigured(),
    encryptionAlgorithm: 'AES-256-GCM',
    authScheme: 'JWT-HS256',
  });
});

apiRouter.get('/stats', (_req: Request, res: Response) => {
  const verifiedLawyers = (
    db.prepare("SELECT COUNT(*) as count FROM lawyer_profiles WHERE verification_status = 'verified'").get() as {
      count: number;
    }
  ).count;
  const totalAnswers = (db.prepare('SELECT COUNT(*) as count FROM answers').get() as { count: number }).count;
  const totalQuestions = (
    db.prepare('SELECT COUNT(*) as count FROM questions WHERE is_private = 0').get() as { count: number }
  ).count;

  const specialtyRows = db
    .prepare("SELECT specialties FROM lawyer_profiles WHERE verification_status = 'verified'")
    .all() as Array<{ specialties: string }>;
  const domainSet = new Set<string>();
  for (const row of specialtyRows) {
    for (const s of safeJsonParseArray(row.specialties)) {
      domainSet.add(s);
    }
  }

  res.json({
    verifiedLawyers,
    totalAnswers,
    totalQuestions,
    activeDomains: domainSet.size,
  });
});

// ============================================================================
// Authentication & First-Run Admin Claim
// ============================================================================

apiRouter.get('/auth/bootstrap-status', (_req: Request, res: Response) => {
  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: string } | undefined;
  const hasSecret = Boolean(process.env.ADMIN_BOOTSTRAP_SECRET && process.env.ADMIN_BOOTSTRAP_SECRET.trim().length > 0);
  res.json({
    adminClaimed: Boolean(adminRow),
    requiresBootstrapSecret: hasSecret,
  });
});

const claimAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  bootstrapSecret: z.string().optional(),
});

apiRouter.post('/auth/claim-admin', authLimiter, async (req: Request, res: Response) => {
  const parsed = claimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Données invalides pour la création du compte administrateur.' });
    return;
  }

  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
  if (configuredSecret) {
    const provided = parsed.data.bootstrapSecret?.trim() ?? '';
    if (!provided || !timingSafeStringEqual(provided, configuredSecret)) {
      recordAuditLog({
        action: 'ADMIN_CLAIM_DENIED',
        resource: '/api/auth/claim-admin',
        outcome: 'DENIED',
        detail: 'Code de bootstrap administrateur invalide',
      });
      res.status(403).json({ error: 'Code secret de bootstrap invalide.' });
      return;
    }
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();

  // Atomic check-and-insert inside SQLite IMMEDIATE transaction
  const claimTx = db.transaction(() => {
    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existingAdmin) {
      return { conflict: 'Un compte administrateur est déjà initialisé.' };
    }
    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existingEmail) {
      return { conflict: 'Cette adresse email est déjà utilisée.' };
    }
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, city, is_active, created_at)
       VALUES (?, ?, ?, ?, 'admin', 'Abidjan', 1, ?)`
    ).run(userId, normalizedEmail, passwordHash, parsed.data.fullName, now);
    return { conflict: null };
  });

  const result = claimTx();
  if (result.conflict) {
    res.status(409).json({ error: result.conflict });
    return;
  }

  recordAuditLog({
    actorId: userId,
    actorRole: 'admin',
    action: 'ADMIN_CLAIMED',
    resource: '/api/auth/claim-admin',
    outcome: 'SUCCESS',
    detail: 'Initialisation du premier administrateur Barreau',
  });

  const { token } = issueAccessToken(userId, 'admin');
  res.status(201).json({
    token,
    user: {
      id: userId,
      email: normalizedEmail,
      fullName: parsed.data.fullName,
      role: 'admin',
      city: 'Abidjan',
      lawyerProfileId: null,
      lawyerVerified: false,
    },
  });
});

const registerSchema = z.object({
  role: z.enum(['citizen', 'lawyer']),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  city: z.string().trim().min(2).max(80).default('Abidjan'),
  phone: z.string().trim().max(40).optional(),
  acceptTerms: z.literal(true, {
    error: 'Vous devez accepter les conditions d’utilisation et la politique de confidentialité.',
  }),
  lawyerDetails: z
    .object({
      barNumber: z.string().trim().min(3).max(60),
      cabinetName: z.string().trim().min(2).max(140),
      specialties: z.array(z.string().trim().min(2).max(80)).min(1).max(8),
      languages: z.array(z.string().trim().min(2).max(40)).min(1).max(6).default(['Français']),
      yearsExperience: z.coerce.number().int().min(0).max(70).default(1),
      consultationFeeFcfa: z.coerce.number().int().min(0).max(5000000).default(25000),
      bio: z.string().trim().min(10).max(2000),
      officeAddress: z.string().trim().min(4).max(240),
      barDocumentRef: z.string().trim().min(3).max(200),
    })
    .optional(),
});

apiRouter.post('/auth/register', authLimiter, async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    const termsIssue = parsed.error.issues.some((i) => i.path[0] === 'acceptTerms');
    res.status(400).json({
      error: termsIssue
        ? 'Vous devez accepter les conditions d’utilisation et la politique de confidentialité.'
        : 'Veuillez vérifier tous les champs obligatoires du formulaire.',
    });
    return;
  }

  const data = parsed.data;
  if (data.role === 'lawyer' && !data.lawyerDetails) {
    res.status(400).json({ error: 'Les informations du cabinet et du Barreau sont requises pour un compte avocat.' });
    return;
  }

  const normalizedEmail = data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'Un compte existe déjà avec cette adresse email.' });
    return;
  }

  if (data.role === 'lawyer' && data.lawyerDetails) {
    const existingBar = db
      .prepare('SELECT id FROM lawyer_profiles WHERE bar_number = ?')
      .get(data.lawyerDetails.barNumber);
    if (existingBar) {
      res.status(409).json({ error: 'Ce numéro d’inscription au Barreau est déjà enregistré.' });
      return;
    }
  }

  const passwordHash = await hashPassword(data.password);
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const phoneEnc = encryptAES256(data.phone ?? null);

  let lawyerProfileId: string | null = null;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, city, phone_enc, is_active, created_at, terms_accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(userId, normalizedEmail, passwordHash, data.fullName, data.role, data.city, phoneEnc, now, now);

    if (data.role === 'lawyer' && data.lawyerDetails) {
      lawyerProfileId = crypto.randomUUID();
      const ld = data.lawyerDetails;
      db.prepare(
        `INSERT INTO lawyer_profiles (
          id, user_id, bar_number, cabinet_name, city, specialties, languages,
          years_experience, consultation_fee_fcfa, bio, office_address_enc, bar_document_ref_enc,
          available_today, verification_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`
      ).run(
        lawyerProfileId,
        userId,
        ld.barNumber,
        ld.cabinetName,
        data.city,
        JSON.stringify(ld.specialties),
        JSON.stringify(ld.languages),
        ld.yearsExperience,
        ld.consultationFeeFcfa,
        ld.bio,
        encryptAES256(ld.officeAddress),
        encryptAES256(ld.barDocumentRef),
        now
      );
    }
  });

  tx();

  recordAuditLog({
    actorId: userId,
    actorRole: data.role,
    action: 'USER_REGISTERED',
    resource: '/api/auth/register',
    outcome: 'SUCCESS',
    detail: data.role === 'lawyer' ? 'Inscription avocat (en attente Barreau)' : 'Inscription justiciable',
  });

  const { token } = issueAccessToken(userId, data.role);
  res.status(201).json({
    token,
    user: {
      id: userId,
      email: normalizedEmail,
      fullName: data.fullName,
      role: data.role,
      city: data.city,
      lawyerProfileId,
      lawyerVerified: false,
    },
  });
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

apiRouter.post('/auth/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email et mot de passe requis.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const userRow = db
    .prepare('SELECT id, email, password_hash, full_name, role, city, is_active FROM users WHERE email = ?')
    .get(email) as
    | {
        id: string;
        email: string;
        password_hash: string;
        full_name: string;
        role: UserRole;
        city: string;
        is_active: number;
      }
    | undefined;

  if (!userRow) {
    recordAuditLog({
      action: 'LOGIN_FAILED',
      resource: '/api/auth/login',
      outcome: 'DENIED',
      detail: `Compte introuvable (${email})`,
    });
    res.status(401).json({ error: 'Identifiants incorrects.' });
    return;
  }

  if (userRow.is_active !== 1) {
    recordAuditLog({
      actorId: userRow.id,
      actorRole: userRow.role,
      action: 'LOGIN_SUSPENDED',
      resource: '/api/auth/login',
      outcome: 'DENIED',
    });
    res.status(403).json({ error: 'Ce compte a été suspendu par l’administration.' });
    return;
  }

  if (userRow.password_hash.startsWith('!oauth:')) {
    recordAuditLog({
      actorId: userRow.id,
      actorRole: userRow.role,
      action: 'LOGIN_FAILED',
      resource: '/api/auth/login',
      outcome: 'DENIED',
      detail: 'Compte Google uniquement',
    });
    res.status(401).json({
      error: 'Ce compte utilise la connexion Google. Veuillez cliquer sur « Continuer avec Google ».',
    });
    return;
  }

  const { valid, needsRehash } = await verifyPassword(parsed.data.password, userRow.password_hash);
  if (!valid) {
    recordAuditLog({
      actorId: userRow.id,
      actorRole: userRow.role,
      action: 'LOGIN_FAILED',
      resource: '/api/auth/login',
      outcome: 'DENIED',
      detail: 'Mot de passe incorrect',
    });
    res.status(401).json({ error: 'Identifiants incorrects.' });
    return;
  }

  if (needsRehash) {
    const upgradedHash = await hashPassword(parsed.data.password);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(upgradedHash, userRow.id);
  }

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

  const { token } = issueAccessToken(userRow.id, userRow.role);
  recordAuditLog({
    actorId: userRow.id,
    actorRole: userRow.role,
    action: 'LOGIN_SUCCESS',
    resource: '/api/auth/login',
    outcome: 'SUCCESS',
  });

  res.json({
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      city: userRow.city,
      lawyerProfileId,
      lawyerVerified,
    },
  });
});

const googleAuthSchema = z.object({
  idToken: z.string().min(20).max(8192),
  city: z.string().trim().min(2).max(80).optional(),
  acceptTerms: z.boolean().optional(),
});

apiRouter.post('/auth/google', authLimiter, async (req: Request, res: Response) => {
  const parsed = googleAuthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Jeton d’authentification Google manquant ou invalide.' });
    return;
  }

  let identity;
  try {
    identity = await verifyGoogleFirebaseIdToken(parsed.data.idToken);
  } catch (err) {
    recordAuditLog({
      action: 'GOOGLE_LOGIN_DENIED',
      resource: '/api/auth/google',
      outcome: 'DENIED',
      detail: err instanceof Error ? err.message : 'Vérification du jeton Google échouée',
    });
    res.status(401).json({ error: 'Impossible de vérifier votre connexion Google.' });
    return;
  }

  const now = new Date().toISOString();
  const requestedCity = parsed.data.city || 'Abidjan';

  const tx = db.transaction(() => {
    type UserDbRow = {
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      city: string;
      auth_provider: string;
      google_sub: string | null;
      is_active: number;
    };

    const bySub = db
      .prepare(
        'SELECT id, email, full_name, role, city, auth_provider, google_sub, is_active FROM users WHERE google_sub = ?'
      )
      .get(identity.googleSub) as UserDbRow | undefined;

    if (bySub) {
      if (bySub.is_active !== 1) {
        return { errorStatus: 403 as const, error: 'Ce compte a été suspendu par l’administration.', user: null };
      }
      return { errorStatus: null, error: null, created: false, user: bySub };
    }

    const byEmail = db
      .prepare(
        'SELECT id, email, full_name, role, city, auth_provider, google_sub, is_active FROM users WHERE email = ?'
      )
      .get(identity.email) as UserDbRow | undefined;

    if (byEmail) {
      if (byEmail.is_active !== 1) {
        return { errorStatus: 403 as const, error: 'Ce compte a été suspendu par l’administration.', user: null };
      }
      if (byEmail.google_sub && byEmail.google_sub !== identity.googleSub) {
        return {
          errorStatus: 409 as const,
          error: 'Un autre compte Google est déjà associé à cette adresse email.',
          user: null,
        };
      }

      const nextProvider = byEmail.auth_provider.includes('google')
        ? byEmail.auth_provider
        : `${byEmail.auth_provider},google`;

      // Sécurité (anti pré-détournement) : l'inscription par mot de passe ne vérifie pas l'e-mail.
      // Au rattachement Google, l'ancien mot de passe est donc invalidé : seule la personne
      // qui contrôle réellement l'adresse (preuve Google) garde l'accès.
      const hadPassword = !byEmail.auth_provider.split(',').includes('google') && !byEmail.google_sub;
      db.prepare(
        "UPDATE users SET google_sub = ?, auth_provider = ?, password_hash = '!oauth:google' WHERE id = ?"
      ).run(identity.googleSub, nextProvider, byEmail.id);
      if (hadPassword) {
        recordAuditLog({
          actorId: byEmail.id,
          actorRole: byEmail.role,
          action: 'GOOGLE_LINKED_PASSWORD_INVALIDATED',
          resource: '/api/auth/google',
          outcome: 'SUCCESS',
          detail: 'Compte existant rattaché à Google : ancien mot de passe invalidé',
        });
      }

      return {
        errorStatus: null,
        error: null,
        created: false,
        user: { ...byEmail, google_sub: identity.googleSub, auth_provider: nextProvider },
      };
    }

    if (parsed.data.acceptTerms !== true) {
      return {
        errorStatus: 400 as const,
        error:
          'Aucun compte n’existe pour cette adresse. Pour en créer un avec Google, ouvrez « Créer un compte » et acceptez les conditions d’utilisation.',
        user: null,
      };
    }

    const newUserId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, city, auth_provider, google_sub, is_active, created_at, terms_accepted_at)
       VALUES (?, ?, '!oauth:google', ?, 'citizen', ?, 'google', ?, 1, ?, ?)`
    ).run(newUserId, identity.email, identity.fullName, requestedCity, identity.googleSub, now, now);

    return {
      errorStatus: null,
      error: null,
      created: true,
      user: {
        id: newUserId,
        email: identity.email,
        full_name: identity.fullName,
        role: 'citizen' as UserRole,
        city: requestedCity,
        auth_provider: 'google',
        google_sub: identity.googleSub,
        is_active: 1,
      },
    };
  });

  const outcome = tx();
  if (outcome.errorStatus || !outcome.user) {
    recordAuditLog({
      action: 'GOOGLE_LOGIN_DENIED',
      resource: '/api/auth/google',
      outcome: 'DENIED',
      detail: outcome.error ?? 'Refus connexion Google',
    });
    res.status(outcome.errorStatus ?? 403).json({ error: outcome.error });
    return;
  }

  const userRow = outcome.user;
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

  const { token } = issueAccessToken(userRow.id, userRow.role);
  recordAuditLog({
    actorId: userRow.id,
    actorRole: userRow.role,
    action: outcome.created ? 'GOOGLE_ACCOUNT_CREATED' : 'GOOGLE_LOGIN_SUCCESS',
    resource: '/api/auth/google',
    outcome: 'SUCCESS',
    detail: outcome.created ? 'Création de compte justiciable via Google' : 'Connexion via Google',
  });

  res.status(outcome.created ? 201 : 200).json({
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      city: userRow.city,
      lawyerProfileId,
      lawyerVerified,
    },
  });
});

apiRouter.post('/auth/logout', authenticateJWT, (req: Request, res: Response) => {
  if (req.user?.jti) {
    const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 5;
    db.prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(req.user.jti, expiresAt);
    recordAuditLog({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'LOGOUT',
      resource: '/api/auth/logout',
      outcome: 'SUCCESS',
    });
  }
  res.json({ ok: true });
});

apiRouter.get('/auth/me', authenticateJWT, (req: Request, res: Response) => {
  const user = req.user!;
  const userRow = db
    .prepare('SELECT id, email, full_name, role, city, phone_enc, created_at FROM users WHERE id = ?')
    .get(user.id) as {
    id: string;
    email: string;
    full_name: string;
    role: UserRole;
    city: string;
    phone_enc: string | null;
    created_at: string;
  };

  let lawyerProfile: Record<string, unknown> | null = null;
  if (user.role === 'lawyer') {
    const lp = db.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(user.id) as
      | {
          id: string;
          bar_number: string;
          cabinet_name: string;
          city: string;
          specialties: string;
          languages: string;
          years_experience: number;
          consultation_fee_fcfa: number;
          bio: string;
          office_address_enc: string | null;
          bar_document_ref_enc: string | null;
          available_today: number;
          available_slots: string;
          verification_status: string;
          rejection_reason: string | null;
        }
      | undefined;

    if (lp) {
      lawyerProfile = {
        id: lp.id,
        barNumber: lp.bar_number,
        cabinetName: lp.cabinet_name,
        city: lp.city,
        specialties: safeJsonParseArray(lp.specialties),
        languages: safeJsonParseArray(lp.languages),
        yearsExperience: lp.years_experience,
        consultationFeeFcfa: lp.consultation_fee_fcfa,
        bio: lp.bio,
        officeAddress: decryptAES256(lp.office_address_enc),
        barDocumentRef: decryptAES256(lp.bar_document_ref_enc),
        availableToday: lp.available_today === 1,
        availableSlots: safeJsonParseArray(lp.available_slots),
        verificationStatus: lp.verification_status,
        rejectionReason: lp.rejection_reason,
      };
    }
  }

  res.json({
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      city: userRow.city,
      phone: decryptAES256(userRow.phone_enc),
      permissions: user.permissions,
      lawyerProfileId: user.lawyerProfileId,
      lawyerVerified: user.lawyerVerified,
      createdAt: userRow.created_at,
    },
    lawyerProfile,
  });
});

// ============================================================================
// Public Lawyer Directory & Profile
// ============================================================================

apiRouter.get('/lawyers', (req: Request, res: Response) => {
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const city = String(req.query.city ?? '').trim();
  const specialty = String(req.query.specialty ?? '').trim();
  const availableOnly = req.query.availableOnly === 'true';
  const sort = String(req.query.sort ?? 'relevance');

  const rows = db
    .prepare(
      `SELECT
        lp.id,
        lp.user_id,
        u.full_name,
        lp.bar_number,
        lp.cabinet_name,
        lp.city,
        lp.specialties,
        lp.languages,
        lp.years_experience,
        lp.consultation_fee_fcfa,
        lp.bio,
        lp.office_address_enc,
        lp.available_today,
        lp.available_slots,
        lp.verification_status,
        lp.created_at,
        (SELECT COUNT(*) FROM answers a WHERE a.lawyer_profile_id = lp.id) AS responses_count,
        (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.lawyer_profile_id = lp.id) AS avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.lawyer_profile_id = lp.id) AS reviews_count
      FROM lawyer_profiles lp
      JOIN users u ON u.id = lp.user_id
      WHERE lp.verification_status = 'verified' AND u.is_active = 1`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    full_name: string;
    bar_number: string;
    cabinet_name: string;
    city: string;
    specialties: string;
    languages: string;
    years_experience: number;
    consultation_fee_fcfa: number;
    bio: string;
    office_address_enc: string | null;
    available_today: number;
    available_slots: string;
    verification_status: string;
    created_at: string;
    responses_count: number;
    avg_rating: number;
    reviews_count: number;
  }>;

  let items = rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    fullName: r.full_name,
    barNumber: r.bar_number,
    cabinetName: r.cabinet_name,
    city: r.city,
    specialties: safeJsonParseArray(r.specialties),
    languages: safeJsonParseArray(r.languages),
    yearsExperience: r.years_experience,
    consultationFeeFcfa: r.consultation_fee_fcfa,
    bio: r.bio,
    officeAddress: decryptAES256(r.office_address_enc),
    availableToday: r.available_today === 1,
    availableSlots: safeJsonParseArray(r.available_slots),
    responsesCount: r.responses_count,
    averageRating: r.reviews_count > 0 ? Number(r.avg_rating.toFixed(1)) : null,
    reviewsCount: r.reviews_count,
    createdAt: r.created_at,
  }));

  if (city && city !== 'all') {
    items = items.filter((item) => item.city === city);
  }
  if (specialty && specialty !== 'all') {
    items = items.filter((item) => item.specialties.some((s) => s.toLowerCase().includes(specialty.toLowerCase())));
  }
  if (availableOnly) {
    items = items.filter((item) => item.availableToday);
  }
  if (search) {
    items = items.filter(
      (item) =>
        item.fullName.toLowerCase().includes(search) ||
        item.cabinetName.toLowerCase().includes(search) ||
        item.city.toLowerCase().includes(search) ||
        item.bio.toLowerCase().includes(search) ||
        item.specialties.some((s) => s.toLowerCase().includes(search))
    );
  }

  if (sort === 'rating') {
    items.sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0));
  } else if (sort === 'responses') {
    items.sort((a, b) => b.responsesCount - a.responsesCount);
  } else {
    items.sort((a, b) => b.responsesCount - a.responsesCount || b.yearsExperience - a.yearsExperience);
  }

  res.json({ lawyers: items });
});

apiRouter.get('/lawyers/:id', (req: Request, res: Response) => {
  const row = db
    .prepare(
      `SELECT
        lp.*,
        u.full_name,
        (SELECT COUNT(*) FROM answers a WHERE a.lawyer_profile_id = lp.id) AS responses_count,
        (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.lawyer_profile_id = lp.id) AS avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.lawyer_profile_id = lp.id) AS reviews_count
      FROM lawyer_profiles lp
      JOIN users u ON u.id = lp.user_id
      WHERE lp.id = ? AND lp.verification_status = 'verified' AND u.is_active = 1`
    )
    .get(req.params.id) as
    | {
        id: string;
        user_id: string;
        full_name: string;
        bar_number: string;
        cabinet_name: string;
        city: string;
        specialties: string;
        languages: string;
        years_experience: number;
        consultation_fee_fcfa: number;
        bio: string;
        office_address_enc: string | null;
        available_today: number;
        available_slots: string;
        responses_count: number;
        avg_rating: number;
        reviews_count: number;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Cabinet avocat introuvable ou non vérifié.' });
    return;
  }

  const recentAnswers = db
    .prepare(
      `SELECT a.id, a.content, a.created_at, q.id as question_id, q.title as question_title, q.domain
       FROM answers a
       JOIN questions q ON q.id = a.question_id
       WHERE a.lawyer_profile_id = ? AND q.is_private = 0
       ORDER BY a.created_at DESC
       LIMIT 10`
    )
    .all(row.id) as Array<{
    id: string;
    content: string;
    created_at: string;
    question_id: string;
    question_title: string;
    domain: string;
  }>;

  const reviews = db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.created_at, u.full_name as client_name, u.city as client_city
       FROM reviews r
       JOIN users u ON u.id = r.client_id
       WHERE r.lawyer_profile_id = ?
       ORDER BY r.created_at DESC
       LIMIT 20`
    )
    .all(row.id) as Array<{
    id: string;
    rating: number;
    comment: string;
    created_at: string;
    client_name: string;
    client_city: string;
  }>;

  res.json({
    lawyer: {
      id: row.id,
      userId: row.user_id,
      fullName: row.full_name,
      barNumber: row.bar_number,
      cabinetName: row.cabinet_name,
      city: row.city,
      specialties: safeJsonParseArray(row.specialties),
      languages: safeJsonParseArray(row.languages),
      yearsExperience: row.years_experience,
      consultationFeeFcfa: row.consultation_fee_fcfa,
      bio: row.bio,
      officeAddress: decryptAES256(row.office_address_enc),
      availableToday: row.available_today === 1,
      availableSlots: safeJsonParseArray(row.available_slots),
      responsesCount: row.responses_count,
      averageRating: row.reviews_count > 0 ? Number(row.avg_rating.toFixed(1)) : null,
      reviewsCount: row.reviews_count,
    },
    recentAnswers: recentAnswers.map((a) => ({
      id: a.id,
      content: a.content,
      createdAt: a.created_at,
      questionId: a.question_id,
      questionTitle: a.question_title,
      domain: a.domain,
    })),
    reviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at,
      clientName: r.client_name,
      clientCity: r.client_city,
    })),
  });
});

const updateLawyerProfileSchema = z.object({
  bio: z.string().trim().min(10).max(2000).optional(),
  consultationFeeFcfa: z.coerce.number().int().min(0).max(5000000).optional(),
  availableToday: z.boolean().optional(),
  availableSlots: z.array(z.string().trim().min(3).max(60)).max(12).optional(),
  officeAddress: z.string().trim().min(4).max(240).optional(),
  specialties: z.array(z.string().trim().min(2).max(80)).min(1).max(8).optional(),
});

apiRouter.patch(
  '/lawyers/me',
  authenticateJWT,
  requireRole('lawyer'),
  requirePermission('lawyer:onboard'),
  (req: Request, res: Response) => {
    const parsed = updateLawyerProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de profil invalides.' });
      return;
    }

    const current = db.prepare('SELECT * FROM lawyer_profiles WHERE user_id = ?').get(req.user!.id) as
      | Record<string, unknown>
      | undefined;
    if (!current) {
      res.status(404).json({ error: 'Profil avocat introuvable.' });
      return;
    }

    const data = parsed.data;
    db.prepare(
      `UPDATE lawyer_profiles
       SET bio = COALESCE(?, bio),
           consultation_fee_fcfa = COALESCE(?, consultation_fee_fcfa),
           available_today = COALESCE(?, available_today),
           available_slots = COALESCE(?, available_slots),
           office_address_enc = COALESCE(?, office_address_enc),
           specialties = COALESCE(?, specialties)
       WHERE user_id = ?`
    ).run(
      data.bio ?? null,
      data.consultationFeeFcfa ?? null,
      data.availableToday !== undefined ? (data.availableToday ? 1 : 0) : null,
      data.availableSlots ? JSON.stringify(data.availableSlots) : null,
      data.officeAddress ? encryptAES256(data.officeAddress) : null,
      data.specialties ? JSON.stringify(data.specialties) : null,
      req.user!.id
    );

    res.json({ ok: true });
  }
);

// ============================================================================
// Legal Forum Q&A
// ============================================================================

apiRouter.get('/questions', optionalJWT, (req: Request, res: Response) => {
  const domain = String(req.query.domain ?? '').trim();
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const mineOnly = req.query.mine === 'true';

  if (mineOnly && !req.user) {
    res.status(401).json({ error: 'Authentification requise pour consulter vos questions.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT q.*, u.full_name as author_name
       FROM questions q
       JOIN users u ON u.id = q.author_id
       ORDER BY q.created_at DESC`
    )
    .all() as Array<{
    id: string;
    author_id: string;
    author_name: string;
    domain: string;
    city: string;
    title: string;
    body: string;
    confidential_context_enc: string | null;
    is_anonymous: number;
    is_private: number;
    status: string;
    created_at: string;
  }>;

  const user = req.user;
  const visibleRows = rows.filter((q) => {
    if (mineOnly) {
      return q.author_id === user?.id;
    }
    if (q.is_private === 0) return true;
    if (!user) return false;
    if (q.author_id === user.id) return true;
    if (user.role === 'lawyer' && user.lawyerVerified) return true;
    return false;
  });

  const answerStmt = db.prepare(
    `SELECT a.id, a.content, a.created_at, lp.id as lawyer_profile_id, lp.bar_number, u.full_name as lawyer_name
     FROM answers a
     JOIN lawyer_profiles lp ON lp.id = a.lawyer_profile_id
     JOIN users u ON u.id = a.lawyer_user_id
     WHERE a.question_id = ?
     ORDER BY a.created_at ASC`
  );

  const reportCountStmt = db.prepare('SELECT COUNT(*) AS c FROM question_reports WHERE question_id = ?');

  let result = visibleRows.map((q) => {
    const canViewConfidential =
      Boolean(user) && (user!.id === q.author_id || (user!.role === 'lawyer' && user!.lawyerVerified));

    const answers = answerStmt.all(q.id) as Array<{
      id: string;
      content: string;
      created_at: string;
      lawyer_profile_id: string;
      bar_number: string;
      lawyer_name: string;
    }>;

    return {
      id: q.id,
      isOwner: user?.id === q.author_id,
      authorDisplay: q.is_anonymous === 1 && user?.id !== q.author_id ? 'Justiciable anonyme' : q.author_name,
      domain: q.domain,
      city: q.city,
      title: q.title,
      body: q.body,
      reportsCount:
        user?.role === 'admin'
          ? (reportCountStmt.get(q.id) as { c: number }).c
          : undefined,
      hasConfidentialContext: Boolean(q.confidential_context_enc),
      confidentialContext: canViewConfidential ? decryptAES256(q.confidential_context_enc) : null,
      isAnonymous: q.is_anonymous === 1,
      isPrivate: q.is_private === 1,
      status: q.status,
      createdAt: q.created_at,
      answers: answers.map((a) => ({
        id: a.id,
        content: a.content,
        createdAt: a.created_at,
        lawyerProfileId: a.lawyer_profile_id,
        barNumber: a.bar_number,
        lawyerName: a.lawyer_name,
      })),
    };
  });

  if (domain && domain !== 'all') {
    result = result.filter((q) => q.domain.toLowerCase().includes(domain.toLowerCase()));
  }
  if (search) {
    result = result.filter(
      (q) =>
        q.title.toLowerCase().includes(search) ||
        q.body.toLowerCase().includes(search) ||
        q.domain.toLowerCase().includes(search) ||
        q.city.toLowerCase().includes(search)
    );
  }

  res.json({ questions: result });
});

const createQuestionSchema = z.object({
  domain: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  title: z.string().trim().min(6).max(200),
  body: z.string().trim().min(15).max(4000),
  confidentialContext: z.string().trim().max(4000).optional(),
  isAnonymous: z.boolean().default(true),
  isPrivate: z.boolean().default(false),
});

apiRouter.post(
  '/questions',
  authenticateJWT,
  requirePermission('question:create'),
  (req: Request, res: Response) => {
    const parsed = createQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Veuillez renseigner un titre et une description complète (min. 15 caractères).' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const d = parsed.data;
    const confidentialEnc = encryptAES256(d.confidentialContext);

    db.prepare(
      `INSERT INTO questions (
        id, author_id, domain, city, title, body, confidential_context_enc, is_anonymous, is_private, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(
      id,
      req.user!.id,
      d.domain,
      d.city,
      d.title,
      d.body,
      confidentialEnc,
      d.isAnonymous ? 1 : 0,
      d.isPrivate ? 1 : 0,
      now
    );

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'QUESTION_CREATED',
      resource: `/api/questions/${id}`,
      outcome: 'SUCCESS',
      detail: confidentialEnc ? 'Contenu confidentiel chiffré AES-256-GCM' : 'Question publique',
    });

    res.status(201).json({ id, createdAt: now });
  }
);

const createAnswerSchema = z.object({
  content: z.string().trim().min(15).max(5000),
});

apiRouter.post(
  '/questions/:id/answers',
  authenticateJWT,
  requirePermission('question:answer'),
  (req: Request, res: Response) => {
    const parsed = createAnswerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Votre réponse juridique doit contenir au moins 15 caractères.' });
      return;
    }

    const question = db.prepare('SELECT id FROM questions WHERE id = ?').get(req.params.id);
    if (!question) {
      res.status(404).json({ error: 'Question introuvable.' });
      return;
    }

    const answerId = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO answers (id, question_id, lawyer_profile_id, lawyer_user_id, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(answerId, req.params.id, req.user!.lawyerProfileId!, req.user!.id, parsed.data.content, now);

      db.prepare("UPDATE questions SET status = 'answered' WHERE id = ?").run(req.params.id);
    });
    tx();

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ANSWER_PUBLISHED',
      resource: `/api/questions/${req.params.id}/answers`,
      outcome: 'SUCCESS',
    });

    res.status(201).json({ id: answerId, createdAt: now });
  }
);

const reportQuestionSchema = z.object({
  reason: z.enum(['donnees_personnelles', 'contenu_illicite', 'diffamation', 'spam', 'autre']),
  details: z.string().trim().max(500).optional(),
});

apiRouter.post('/questions/:id/report', authenticateJWT, (req: Request, res: Response) => {
  const parsed = reportQuestionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Motif de signalement invalide.' });
    return;
  }
  const question = db.prepare('SELECT id, author_id FROM questions WHERE id = ?').get(req.params.id) as
    | { id: string; author_id: string }
    | undefined;
  if (!question) {
    res.status(404).json({ error: 'Question introuvable.' });
    return;
  }
  if (question.author_id === req.user!.id) {
    res.status(400).json({ error: 'Vous ne pouvez pas signaler votre propre question (vous pouvez la supprimer).' });
    return;
  }
  const inserted = db
    .prepare(
      `INSERT OR IGNORE INTO question_reports (id, question_id, reporter_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(crypto.randomUUID(), question.id, req.user!.id, parsed.data.reason, parsed.data.details ?? null, new Date().toISOString());
  if (inserted.changes > 0) {
    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'QUESTION_REPORTED',
      resource: `/api/questions/${question.id}`,
      outcome: 'SUCCESS',
      detail: `Motif: ${parsed.data.reason}`,
    });
  }
  res.json({ ok: true });
});

apiRouter.delete('/questions/:id', authenticateJWT, (req: Request, res: Response) => {
  const question = db.prepare('SELECT id, author_id FROM questions WHERE id = ?').get(req.params.id) as
    | { id: string; author_id: string }
    | undefined;
  if (!question) {
    res.status(404).json({ error: 'Question introuvable.' });
    return;
  }
  if (question.author_id !== req.user!.id) {
    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'QUESTION_DELETE_DENIED',
      resource: `/api/questions/${question.id}`,
      outcome: 'DENIED',
    });
    res.status(403).json({ error: 'Seul l’auteur peut supprimer sa question.' });
    return;
  }
  db.prepare('DELETE FROM questions WHERE id = ?').run(question.id);
  recordAuditLog({
    actorId: req.user!.id,
    actorRole: req.user!.role,
    action: 'QUESTION_DELETED_BY_AUTHOR',
    resource: `/api/questions/${question.id}`,
    outcome: 'SUCCESS',
  });
  res.json({ ok: true });
});

// ============================================================================
// Strict Isolation: Appointments
// ============================================================================

apiRouter.get(
  '/appointments',
  authenticateJWT,
  requirePermission('appointment:read_own'),
  (req: Request, res: Response) => {
    const user = req.user!;
    let rows: Array<{
      id: string;
      client_id: string;
      client_name: string;
      client_email: string;
      lawyer_profile_id: string;
      lawyer_user_id: string;
      lawyer_name: string;
      cabinet_name: string;
      mode: string;
      slot_label: string;
      fee_fcfa: number;
      client_notes_enc: string | null;
      meeting_link_enc: string | null;
      status: string;
      created_at: string;
    }> = [];

    if (user.role === 'citizen') {
      rows = db
        .prepare(
          `SELECT a.*, uc.full_name as client_name, uc.email as client_email,
                  ul.full_name as lawyer_name, lp.cabinet_name
           FROM appointments a
           JOIN users uc ON uc.id = a.client_id
           JOIN users ul ON ul.id = a.lawyer_user_id
           JOIN lawyer_profiles lp ON lp.id = a.lawyer_profile_id
           WHERE a.client_id = ?
           ORDER BY a.created_at DESC`
        )
        .all(user.id) as typeof rows;
    } else if (user.role === 'lawyer') {
      rows = db
        .prepare(
          `SELECT a.*, uc.full_name as client_name, uc.email as client_email,
                  ul.full_name as lawyer_name, lp.cabinet_name
           FROM appointments a
           JOIN users uc ON uc.id = a.client_id
           JOIN users ul ON ul.id = a.lawyer_user_id
           JOIN lawyer_profiles lp ON lp.id = a.lawyer_profile_id
           WHERE a.lawyer_user_id = ?
           ORDER BY a.created_at DESC`
        )
        .all(user.id) as typeof rows;
    }

    res.json({
      appointments: rows.map((r) => ({
        id: r.id,
        clientId: r.client_id,
        clientName: r.client_name,
        clientEmail: r.client_email,
        lawyerProfileId: r.lawyer_profile_id,
        lawyerName: r.lawyer_name,
        cabinetName: r.cabinet_name,
        mode: r.mode,
        slotLabel: r.slot_label,
        feeFcfa: r.fee_fcfa,
        clientNotes: decryptAES256(r.client_notes_enc),
        meetingLink: decryptAES256(r.meeting_link_enc),
        status: r.status,
        createdAt: r.created_at,
      })),
    });
  }
);

const createAppointmentSchema = z.object({
  lawyerProfileId: z.string().uuid(),
  mode: z.enum(['cabinet', 'visio']),
  slotLabel: z.string().trim().min(3).max(80),
  clientNotes: z.string().trim().max(2000).optional(),
});

apiRouter.post(
  '/appointments',
  authenticateJWT,
  requirePermission('appointment:create_own'),
  (req: Request, res: Response) => {
    const parsed = createAppointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Informations de rendez-vous invalides.' });
      return;
    }

    const lawyer = db
      .prepare("SELECT id, user_id, consultation_fee_fcfa FROM lawyer_profiles WHERE id = ? AND verification_status = 'verified'")
      .get(parsed.data.lawyerProfileId) as
      | { id: string; user_id: string; consultation_fee_fcfa: number }
      | undefined;

    if (!lawyer) {
      res.status(404).json({ error: 'Avocat vérifié introuvable.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const meetingCode =
      parsed.data.mode === 'visio' ? `https://visio.juridixe.ci/salle/${crypto.randomBytes(6).toString('hex')}` : null;

    db.prepare(
      `INSERT INTO appointments (
        id, client_id, lawyer_profile_id, lawyer_user_id, mode, slot_label, fee_fcfa,
        client_notes_enc, meeting_link_enc, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      id,
      req.user!.id,
      lawyer.id,
      lawyer.user_id,
      parsed.data.mode,
      parsed.data.slotLabel,
      lawyer.consultation_fee_fcfa,
      encryptAES256(parsed.data.clientNotes),
      encryptAES256(meetingCode),
      now
    );

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'APPOINTMENT_BOOKED',
      resource: `/api/appointments/${id}`,
      outcome: 'SUCCESS',
      detail: 'Motif et lien chiffrés AES-256-GCM',
    });

    res.status(201).json({ id, createdAt: now });
  }
);

const updateAppointmentSchema = z.object({
  status: z.enum(['confirmed', 'completed', 'cancelled']),
});

apiRouter.patch('/appointments/:id', authenticateJWT, (req: Request, res: Response) => {
  const parsed = updateAppointmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Statut de rendez-vous invalide.' });
    return;
  }

  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id) as
    | { id: string; client_id: string; lawyer_user_id: string; status: string }
    | undefined;

  if (!appt) {
    res.status(404).json({ error: 'Rendez-vous introuvable.' });
    return;
  }

  const user = req.user!;
  const isClientOwner = user.role === 'citizen' && appt.client_id === user.id;
  const isAssignedVerifiedLawyer =
    user.role === 'lawyer' && user.lawyerVerified && appt.lawyer_user_id === user.id;

  if (!isClientOwner && !isAssignedVerifiedLawyer) {
    recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: 'APPOINTMENT_ISOLATION_VIOLATION',
      resource: `/api/appointments/${req.params.id}`,
      outcome: 'DENIED',
    });
    res.status(403).json({ error: 'Accès interdit à ce rendez-vous.' });
    return;
  }

  if (isClientOwner && parsed.data.status !== 'cancelled') {
    res.status(403).json({ error: 'Un client peut uniquement annuler son propre rendez-vous.' });
    return;
  }

  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(parsed.data.status, appt.id);
  recordAuditLog({
    actorId: user.id,
    actorRole: user.role,
    action: 'APPOINTMENT_UPDATED',
    resource: `/api/appointments/${appt.id}`,
    outcome: 'SUCCESS',
    detail: `Nouveau statut: ${parsed.data.status}`,
  });
  res.json({ ok: true });
});

// ============================================================================
// Strict Isolation: Client-Lawyer Dossiers (AES-256 Encrypted)
// ============================================================================

apiRouter.get(
  '/dossiers',
  authenticateJWT,
  requirePermission('dossier:read_own'),
  (req: Request, res: Response) => {
    const user = req.user!;
    const rows = (
      user.role === 'citizen'
        ? db
            .prepare(
              `SELECT d.*, uc.full_name as client_name, uc.email as client_email, ul.full_name as lawyer_name, lp.cabinet_name
               FROM dossiers d
               JOIN users uc ON uc.id = d.client_id
               JOIN users ul ON ul.id = d.lawyer_user_id
               JOIN lawyer_profiles lp ON lp.id = d.lawyer_profile_id
               WHERE d.client_id = ?
               ORDER BY d.updated_at DESC`
            )
            .all(user.id)
        : db
            .prepare(
              `SELECT d.*, uc.full_name as client_name, uc.email as client_email, ul.full_name as lawyer_name, lp.cabinet_name
               FROM dossiers d
               JOIN users uc ON uc.id = d.client_id
               JOIN users ul ON ul.id = d.lawyer_user_id
               JOIN lawyer_profiles lp ON lp.id = d.lawyer_profile_id
               WHERE d.lawyer_user_id = ?
               ORDER BY d.updated_at DESC`
            )
            .all(user.id)
    ) as Array<{
      id: string;
      reference_code: string;
      client_id: string;
      client_name: string;
      client_email: string;
      lawyer_profile_id: string;
      lawyer_user_id: string;
      lawyer_name: string;
      cabinet_name: string;
      title: string;
      domain: string;
      status: string;
      summary_enc: string | null;
      private_notes_enc: string | null;
      created_at: string;
      updated_at: string;
    }>;

    res.json({
      dossiers: rows.map((d) => ({
        id: d.id,
        referenceCode: d.reference_code,
        clientId: d.client_id,
        clientName: d.client_name,
        clientEmail: d.client_email,
        lawyerProfileId: d.lawyer_profile_id,
        lawyerName: d.lawyer_name,
        cabinetName: d.cabinet_name,
        title: d.title,
        domain: d.domain,
        status: d.status,
        summary: decryptAES256(d.summary_enc),
        // Private cabinet notes are strictly isolated to the assigned lawyer
        privateNotes: user.role === 'lawyer' ? decryptAES256(d.private_notes_enc) : null,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      })),
    });
  }
);

const createDossierSchema = z.object({
  clientEmail: z.string().trim().email(),
  title: z.string().trim().min(4).max(160),
  domain: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(5).max(4000),
  privateNotes: z.string().trim().max(4000).optional(),
});

apiRouter.post(
  '/dossiers',
  authenticateJWT,
  requirePermission('dossier:create_assigned'),
  (req: Request, res: Response) => {
    const parsed = createDossierSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du dossier invalides.' });
      return;
    }

    const clientUser = db
      .prepare("SELECT id FROM users WHERE email = ? AND role = 'citizen' AND is_active = 1")
      .get(parsed.data.clientEmail.toLowerCase()) as { id: string } | undefined;

    if (!clientUser) {
      res.status(404).json({ error: 'Aucun compte client actif trouvé pour cette adresse email.' });
      return;
    }

    const id = crypto.randomUUID();
    const ref = `JX-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO dossiers (
        id, reference_code, client_id, lawyer_profile_id, lawyer_user_id, title, domain,
        status, summary_enc, private_notes_enc, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`
    ).run(
      id,
      ref,
      clientUser.id,
      req.user!.lawyerProfileId!,
      req.user!.id,
      parsed.data.title,
      parsed.data.domain,
      encryptAES256(parsed.data.summary),
      encryptAES256(parsed.data.privateNotes),
      now,
      now
    );

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DOSSIER_CREATED',
      resource: `/api/dossiers/${id}`,
      outcome: 'SUCCESS',
      detail: `Référence ${ref} (chiffrée AES-256-GCM)`,
    });

    res.status(201).json({ id, referenceCode: ref, createdAt: now });
  }
);

const updateDossierSchema = z.object({
  status: z.enum(['open', 'in_progress', 'hearing_scheduled', 'closed']).optional(),
  summary: z.string().trim().min(5).max(4000).optional(),
  privateNotes: z.string().trim().max(4000).optional(),
});

apiRouter.patch(
  '/dossiers/:id',
  authenticateJWT,
  requirePermission('dossier:manage_assigned'),
  (req: Request, res: Response) => {
    const parsed = updateDossierSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mise à jour de dossier invalide.' });
      return;
    }

    const dossier = db.prepare('SELECT id, lawyer_user_id FROM dossiers WHERE id = ?').get(req.params.id) as
      | { id: string; lawyer_user_id: string }
      | undefined;
    if (!dossier) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    if (dossier.lawyer_user_id !== req.user!.id) {
      recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'DOSSIER_ISOLATION_VIOLATION',
        resource: `/api/dossiers/${req.params.id}`,
        outcome: 'DENIED',
      });
      res.status(403).json({ error: 'Accès interdit : ce dossier appartient à un autre cabinet.' });
      return;
    }

    const d = parsed.data;
    db.prepare(
      `UPDATE dossiers
       SET status = COALESCE(?, status),
           summary_enc = COALESCE(?, summary_enc),
           private_notes_enc = COALESCE(?, private_notes_enc),
           updated_at = ?
       WHERE id = ?`
    ).run(
      d.status ?? null,
      d.summary ? encryptAES256(d.summary) : null,
      d.privateNotes !== undefined ? encryptAES256(d.privateNotes) : null,
      new Date().toISOString(),
      dossier.id
    );

    res.json({ ok: true });
  }
);

// ============================================================================
// Strict Isolation: AES-256 Encrypted Confidential Documents Vault
// ============================================================================

apiRouter.get(
  '/documents',
  authenticateJWT,
  requirePermission('document:read_own'),
  (req: Request, res: Response) => {
    const user = req.user!;
    const rows = (
      user.role === 'citizen'
        ? db
            .prepare(
              `SELECT cd.*, u.full_name as owner_name, ul.full_name as shared_lawyer_name
               FROM case_documents cd
               JOIN users u ON u.id = cd.owner_id
               LEFT JOIN users ul ON ul.id = cd.shared_with_lawyer_user_id
               WHERE cd.owner_id = ?
               ORDER BY cd.created_at DESC`
            )
            .all(user.id)
        : db
            .prepare(
              `SELECT cd.*, u.full_name as owner_name, ul.full_name as shared_lawyer_name
               FROM case_documents cd
               JOIN users u ON u.id = cd.owner_id
               LEFT JOIN users ul ON ul.id = cd.shared_with_lawyer_user_id
               WHERE cd.shared_with_lawyer_user_id = ?
               ORDER BY cd.created_at DESC`
            )
            .all(user.id)
    ) as Array<{
      id: string;
      owner_id: string;
      owner_name: string;
      shared_with_lawyer_user_id: string | null;
      shared_lawyer_name: string | null;
      title_enc: string;
      category: string;
      content_enc: string;
      byte_size: number;
      created_at: string;
    }>;

    res.json({
      documents: rows.map((r) => ({
        id: r.id,
        ownerName: r.owner_name,
        sharedLawyerName: r.shared_lawyer_name,
        title: decryptAES256(r.title_enc) ?? 'Document confidentiel',
        category: r.category,
        content: decryptAES256(r.content_enc) ?? '',
        byteSize: r.byte_size,
        encryptedAlgorithm: 'AES-256-GCM',
        createdAt: r.created_at,
      })),
    });
  }
);

const createDocumentSchema = z.object({
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  content: z.string().trim().min(4).max(10000),
  sharedWithLawyerProfileId: z.string().uuid().optional().or(z.literal('')),
});

apiRouter.post(
  '/documents',
  authenticateJWT,
  requirePermission('document:create_own'),
  (req: Request, res: Response) => {
    const parsed = createDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du document invalides.' });
      return;
    }

    let sharedLawyerUserId: string | null = null;
    if (parsed.data.sharedWithLawyerProfileId) {
      const lp = db
        .prepare("SELECT user_id FROM lawyer_profiles WHERE id = ? AND verification_status = 'verified'")
        .get(parsed.data.sharedWithLawyerProfileId) as { user_id: string } | undefined;
      if (!lp) {
        res.status(404).json({ error: 'Avocat destinataire introuvable ou non vérifié.' });
        return;
      }
      sharedLawyerUserId = lp.user_id;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const titleEnc = encryptAES256(parsed.data.title)!;
    const contentEnc = encryptAES256(parsed.data.content)!;
    const byteSize = Buffer.byteLength(parsed.data.content, 'utf8');

    db.prepare(
      `INSERT INTO case_documents (
        id, owner_id, shared_with_lawyer_user_id, title_enc, category, content_enc, byte_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, sharedLawyerUserId, titleEnc, parsed.data.category, contentEnc, byteSize, now);

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DOCUMENT_ENCRYPTED_STORED',
      resource: `/api/documents/${id}`,
      outcome: 'SUCCESS',
      detail: 'Titre et contenu chiffrés AES-256-GCM',
    });

    res.status(201).json({ id, createdAt: now });
  }
);

apiRouter.delete(
  '/documents/:id',
  authenticateJWT,
  requirePermission('document:delete_own'),
  (req: Request, res: Response) => {
    const doc = db.prepare('SELECT id, owner_id FROM case_documents WHERE id = ?').get(req.params.id) as
      | { id: string; owner_id: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Pièce introuvable.' });
      return;
    }
    if (doc.owner_id !== req.user!.id) {
      recordAuditLog({
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'DOCUMENT_ISOLATION_VIOLATION',
        resource: `/api/documents/${req.params.id}`,
        outcome: 'DENIED',
      });
      res.status(403).json({ error: 'Accès interdit à ce document.' });
      return;
    }

    db.prepare('DELETE FROM case_documents WHERE id = ?').run(doc.id);
    res.json({ ok: true });
  }
);

// ============================================================================
// Client Reviews on Verified Lawyers
// ============================================================================

const createReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(10).max(1000),
});

apiRouter.post(
  '/lawyers/:id/reviews',
  authenticateJWT,
  requirePermission('review:create_own'),
  (req: Request, res: Response) => {
    const parsed = createReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Veuillez attribuer une note (1-5) et un commentaire d’au moins 10 caractères.' });
      return;
    }

    const lawyer = db
      .prepare("SELECT id FROM lawyer_profiles WHERE id = ? AND verification_status = 'verified'")
      .get(req.params.id);
    if (!lawyer) {
      res.status(404).json({ error: 'Avocat introuvable.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM reviews WHERE lawyer_profile_id = ? AND client_id = ?')
      .get(req.params.id, req.user!.id);
    if (existing) {
      res.status(409).json({ error: 'Vous avez déjà publié un avis pour ce cabinet.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reviews (id, lawyer_profile_id, client_id, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.params.id, req.user!.id, parsed.data.rating, parsed.data.comment, now);

    res.status(201).json({ id, createdAt: now });
  }
);

// ============================================================================
// Admin RBAC Console (Barreau Verification, Users, Audit Logs)
// ============================================================================

apiRouter.get('/admin/overview', authenticateJWT, requireRole('admin'), (_req: Request, res: Response) => {
  const lawyers = db
    .prepare(
      `SELECT lp.*, u.full_name, u.email, u.is_active
       FROM lawyer_profiles lp
       JOIN users u ON u.id = lp.user_id
       ORDER BY CASE lp.verification_status WHEN 'pending' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END, lp.created_at DESC`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    full_name: string;
    email: string;
    is_active: number;
    bar_number: string;
    cabinet_name: string;
    city: string;
    specialties: string;
    years_experience: number;
    consultation_fee_fcfa: number;
    office_address_enc: string | null;
    bar_document_ref_enc: string | null;
    verification_status: string;
    rejection_reason: string | null;
    created_at: string;
  }>;

  const users = db
    .prepare('SELECT id, email, full_name, role, city, is_active, created_at FROM users ORDER BY created_at DESC')
    .all() as Array<{
    id: string;
    email: string;
    full_name: string;
    role: UserRole;
    city: string;
    is_active: number;
    created_at: string;
  }>;

  const auditLogs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 80')
    .all() as Array<{
    id: string;
    actor_id: string | null;
    actor_role: string | null;
    action: string;
    resource: string;
    outcome: string;
    detail: string | null;
    created_at: string;
  }>;

  res.json({
    lawyers: lawyers.map((l) => ({
      id: l.id,
      userId: l.user_id,
      fullName: l.full_name,
      email: l.email,
      isActive: l.is_active === 1,
      barNumber: l.bar_number,
      cabinetName: l.cabinet_name,
      city: l.city,
      specialties: safeJsonParseArray(l.specialties),
      yearsExperience: l.years_experience,
      consultationFeeFcfa: l.consultation_fee_fcfa,
      officeAddress: decryptAES256(l.office_address_enc),
      barDocumentRef: decryptAES256(l.bar_document_ref_enc),
      verificationStatus: l.verification_status,
      rejectionReason: l.rejection_reason,
      createdAt: l.created_at,
    })),
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      city: u.city,
      isActive: u.is_active === 1,
      createdAt: u.created_at,
    })),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      actorId: log.actor_id,
      actorRole: log.actor_role,
      action: log.action,
      resource: log.resource,
      outcome: log.outcome,
      detail: log.detail,
      createdAt: log.created_at,
    })),
  });
});

const verifyLawyerSchema = z.object({
  status: z.enum(['verified', 'rejected']),
  rejectionReason: z.string().trim().max(500).optional(),
});

apiRouter.patch(
  '/admin/lawyers/:id/verify',
  authenticateJWT,
  requireRole('admin'),
  requirePermission('admin:verify_lawyer'),
  (req: Request, res: Response) => {
    const parsed = verifyLawyerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Décision de vérification invalide.' });
      return;
    }

    const lp = db.prepare('SELECT id, bar_number FROM lawyer_profiles WHERE id = ?').get(req.params.id) as
      | { id: string; bar_number: string }
      | undefined;
    if (!lp) {
      res.status(404).json({ error: 'Demande avocat introuvable.' });
      return;
    }

    db.prepare(
      `UPDATE lawyer_profiles
       SET verification_status = ?,
           verified_by = ?,
           verified_at = ?,
           rejection_reason = ?
       WHERE id = ?`
    ).run(
      parsed.data.status,
      req.user!.id,
      new Date().toISOString(),
      parsed.data.status === 'rejected' ? (parsed.data.rejectionReason ?? 'Justificatif non conforme') : null,
      lp.id
    );

    recordAuditLog({
      actorId: req.user!.id,
      actorRole: 'admin',
      action: parsed.data.status === 'verified' ? 'LAWYER_VERIFIED' : 'LAWYER_REJECTED',
      resource: `/api/admin/lawyers/${lp.id}`,
      outcome: 'SUCCESS',
      detail: `Barreau: ${lp.bar_number}`,
    });

    res.json({ ok: true });
  }
);

const toggleUserStatusSchema = z.object({
  isActive: z.boolean(),
});

apiRouter.patch(
  '/admin/users/:id/status',
  authenticateJWT,
  requireRole('admin'),
  requirePermission('admin:manage_users'),
  (req: Request, res: Response) => {
    const parsed = toggleUserStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Statut utilisateur invalide.' });
      return;
    }
    if (req.params.id === req.user!.id) {
      res.status(400).json({ error: 'Impossible de suspendre votre propre compte administrateur.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(parsed.data.isActive ? 1 : 0, req.params.id);
    recordAuditLog({
      actorId: req.user!.id,
      actorRole: 'admin',
      action: parsed.data.isActive ? 'USER_ACTIVATED' : 'USER_SUSPENDED',
      resource: `/api/admin/users/${req.params.id}`,
      outcome: 'SUCCESS',
    });
    res.json({ ok: true });
  }
);

apiRouter.delete(
  '/admin/questions/:id',
  authenticateJWT,
  requireRole('admin'),
  requirePermission('admin:moderate_forum'),
  (req: Request, res: Response) => {
    const existing = db.prepare('SELECT id FROM questions WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Question introuvable.' });
      return;
    }
    db.prepare('DELETE FROM questions WHERE id = ?').run(req.params.id);
    recordAuditLog({
      actorId: req.user!.id,
      actorRole: 'admin',
      action: 'QUESTION_MODERATED',
      resource: `/api/admin/questions/${req.params.id}`,
      outcome: 'SUCCESS',
    });
    res.json({ ok: true });
  }
);
