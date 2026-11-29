import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'juridixe.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}

const rawDb = new DatabaseSync(DB_PATH, { timeout: 5000 });

type SqlParam = SQLInputValue | undefined;

function normalizeParams(params: SqlParam[]): SQLInputValue[] {
  return params.map((value) => (value === undefined ? null : value));
}

export interface PreparedStatement {
  get: (...params: SqlParam[]) => any;
  all: (...params: SqlParam[]) => any[];
  run: (...params: SqlParam[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
}

let txDepth = 0;

export const db = {
  exec(sql: string): void {
    rawDb.exec(sql);
  },

  pragma(statement: string): void {
    rawDb.exec(`PRAGMA ${statement};`);
  },

  prepare(sql: string): PreparedStatement {
    const stmt = rawDb.prepare(sql);
    return {
      get(...params: SqlParam[]) {
        return stmt.get(...normalizeParams(params));
      },
      all(...params: SqlParam[]) {
        return stmt.all(...normalizeParams(params));
      },
      run(...params: SqlParam[]) {
        return stmt.run(...normalizeParams(params));
      },
    };
  },

  transaction<TArgs extends unknown[], TResult>(fn: (...args: TArgs) => TResult): (...args: TArgs) => TResult {
    return (...args: TArgs): TResult => {
      const savepoint = txDepth > 0 ? `sp_${txDepth}` : null;
      txDepth += 1;
      rawDb.exec(savepoint ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
      try {
        const result = fn(...args);
        rawDb.exec(savepoint ? `RELEASE SAVEPOINT ${savepoint}` : 'COMMIT');
        return result;
      } catch (err) {
        try {
          rawDb.exec(savepoint ? `ROLLBACK TO SAVEPOINT ${savepoint}` : 'ROLLBACK');
        } catch {
          // Ignore rollback error if transaction was already aborted by SQLite
        }
        throw err;
      } finally {
        txDepth -= 1;
      }
    };
  },
};

// Secure, high-reliability SQLite configuration
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('citizen', 'lawyer', 'admin')),
      city TEXT NOT NULL DEFAULT 'Abidjan',
      phone_enc TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'password',
      google_sub TEXT,
      terms_accepted_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
  `);

  // Safe schema migration for existing SQLite databases created before Google Sign-In / terms acceptance support
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const colNames = new Set(userColumns.map((c) => c.name));
  if (!colNames.has('auth_provider')) {
    db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password';");
  }
  if (!colNames.has('google_sub')) {
    db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT;');
  }
  if (!colNames.has('terms_accepted_at')) {
    db.exec('ALTER TABLE users ADD COLUMN terms_accepted_at TEXT;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;');

  db.exec(`

    CREATE TABLE IF NOT EXISTS lawyer_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      bar_number TEXT NOT NULL UNIQUE,
      cabinet_name TEXT NOT NULL,
      city TEXT NOT NULL,
      specialties TEXT NOT NULL, -- JSON array of strings
      languages TEXT NOT NULL DEFAULT '["Français"]',
      years_experience INTEGER NOT NULL DEFAULT 1,
      consultation_fee_fcfa INTEGER NOT NULL DEFAULT 25000,
      bio TEXT NOT NULL,
      office_address_enc TEXT,
      bar_document_ref_enc TEXT,
      available_today INTEGER NOT NULL DEFAULT 1,
      available_slots TEXT NOT NULL DEFAULT '["Demain · 09:30","Demain · 14:00","Jeudi · 10:30","Jeudi · 16:00"]',
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
      verified_by TEXT,
      verified_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_lawyers_status ON lawyer_profiles(verification_status);
    CREATE INDEX IF NOT EXISTS idx_lawyers_city ON lawyer_profiles(city);

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      domain TEXT NOT NULL,
      city TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      confidential_context_enc TEXT,
      is_anonymous INTEGER NOT NULL DEFAULT 1,
      is_private INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_questions_author ON questions(author_id);
    CREATE INDEX IF NOT EXISTS idx_questions_domain ON questions(domain);

    CREATE TABLE IF NOT EXISTS answers (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      lawyer_profile_id TEXT NOT NULL,
      lawyer_user_id TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_profile_id) REFERENCES lawyer_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      lawyer_profile_id TEXT NOT NULL,
      lawyer_user_id TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('cabinet', 'visio')),
      slot_label TEXT NOT NULL,
      fee_fcfa INTEGER NOT NULL,
      client_notes_enc TEXT,
      meeting_link_enc TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_profile_id) REFERENCES lawyer_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_appointments_client ON appointments(client_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_lawyer ON appointments(lawyer_user_id);

    CREATE TABLE IF NOT EXISTS dossiers (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      lawyer_profile_id TEXT NOT NULL,
      lawyer_user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      domain TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'hearing_scheduled', 'closed')),
      summary_enc TEXT,
      private_notes_enc TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_profile_id) REFERENCES lawyer_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (lawyer_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_dossiers_client ON dossiers(client_id);
    CREATE INDEX IF NOT EXISTS idx_dossiers_lawyer ON dossiers(lawyer_user_id);

    CREATE TABLE IF NOT EXISTS case_documents (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      dossier_id TEXT,
      shared_with_lawyer_user_id TEXT,
      title_enc TEXT NOT NULL,
      category TEXT NOT NULL,
      content_enc TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_docs_owner ON case_documents(owner_id);
    CREATE INDEX IF NOT EXISTS idx_docs_shared ON case_documents(shared_with_lawyer_user_id);

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      lawyer_profile_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (lawyer_profile_id, client_id),
      FOREIGN KEY (lawyer_profile_id) REFERENCES lawyer_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS question_reports (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (question_id, reporter_id),
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'ERROR')),
      detail TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);
}
