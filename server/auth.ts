import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_BOOTSTRAP_ADMIN_EMAIL = 'hemkumarmummina2008@gmail.com';

interface FirebaseAppletConfigFile {
  projectId?: string;
}

function readFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfigFile;
    if (typeof raw.projectId === 'string' && raw.projectId.trim() && raw.projectId !== 'remixed-project-id') {
      return raw.projectId.trim();
    }
  } catch {
    // Ignore malformed config file
  }
  return null;
}

const projectId = readFirebaseProjectId();
const adminApp =
  projectId
    ? getApps().length > 0
      ? getApp()
      : initializeApp({ projectId })
    : null;

export function getConfiguredAdminEmails(): Set<string> {
  const envVal = process.env.ADMIN_EMAILS ?? '';
  const set = new Set<string>();
  for (const part of envVal.split(',')) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned) set.add(cleaned);
  }
  set.add(DEFAULT_BOOTSTRAP_ADMIN_EMAIL.toLowerCase());
  return set;
}

export interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: 'ADMIN' | 'CUSTOMER';
  isAdmin: boolean;
  authSource: 'custom_claim' | 'admin_emails' | 'customer';
}

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser;
}

export async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedAuthUser | null> {
  if (!adminApp) return null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  const decoded = await getAuth(adminApp).verifyIdToken(idToken);
  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  const emailVerified = decoded.email_verified === true;

  const hasAdminClaim =
    decoded.admin === true ||
    decoded.role === 'ADMIN' ||
    (Array.isArray(decoded.roles) && decoded.roles.includes('ADMIN'));

  const adminEmails = getConfiguredAdminEmails();
  const isEnvAdmin = emailVerified && Boolean(email) && adminEmails.has(email);

  const isAdmin = emailVerified && (hasAdminClaim || isEnvAdmin);
  const authSource: VerifiedAuthUser['authSource'] =
    emailVerified && hasAdminClaim
      ? 'custom_claim'
      : isEnvAdmin
        ? 'admin_emails'
        : 'customer';

  return {
    uid: decoded.uid,
    email,
    emailVerified,
    role: isAdmin ? 'ADMIN' : 'CUSTOMER',
    isAdmin,
    authSource,
  };
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const verified = await verifyFirebaseBearerToken(req);
    if (!verified) {
      res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
        code: 'unauthenticated',
      });
      return;
    }
    req.authUser = verified;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid token';
    console.warn('[auth] token verification failed:', message.slice(0, 140));
    res.status(401).json({
      error: 'Your session has expired or is invalid. Please sign in again.',
      code: 'invalid_token',
    });
  }
}

export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireFirebaseAuth(req, res, () => {
    if (!req.authUser?.isAdmin) {
      res.status(403).json({
        error: 'Administrator privileges are required for this action.',
        code: 'forbidden',
      });
      return;
    }
    next();
  });
}

export function getFirebaseServerSummary() {
  const adminEmails = getConfiguredAdminEmails();
  return {
    configured: Boolean(adminApp),
    projectId: projectId ?? null,
    adminEmailsConfigured: process.env.ADMIN_EMAILS ? true : false,
    adminCountConfigured: adminEmails.size,
  };
}
