export type UserRole = 'CUSTOMER' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED';
export type DesignRequestStatus =
  | 'pending'
  | 'in_review'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_PATTERN = /^\+?[0-9\s\-().]{7,20}$/;

export const FIELD_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 80,
  emailMax: 120,
  phoneMax: 24,
  profileImageMax: 500,
  projectTitleMin: 3,
  projectTitleMax: 100,
  descriptionMin: 10,
  descriptionMax: 2000,
  adminNotesMax: 1000,
  budgetMax: 50_000_000,
  summaryMax: 240,
} as const;

export const ALLOWED_DESIGN_ROOM_TYPES = [
  'living',
  'bedroom',
  'kitchen',
  'dining',
  'bathroom',
  'office',
  'study',
  'studio',
  'full_home',
] as const;

export type DesignRequestRoomType = (typeof ALLOWED_DESIGN_ROOM_TYPES)[number];

export interface PasswordCheckResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  errors: string[];
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, FIELD_LIMITS.emailMax);
}

export function normalizePhone(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, FIELD_LIMITS.phoneMax);
}

export function validateFullName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < FIELD_LIMITS.fullNameMin) {
    return `Full name must be at least ${FIELD_LIMITS.fullNameMin} characters.`;
  }
  if (trimmed.length > FIELD_LIMITS.fullNameMax) {
    return `Full name must be ${FIELD_LIMITS.fullNameMax} characters or fewer.`;
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!email) return 'Email address is required.';
  if (email.length > FIELD_LIMITS.emailMax || !EMAIL_PATTERN.test(email)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePhone(raw: string, required = false): string | null {
  const phone = normalizePhone(raw);
  if (!phone) {
    return required ? 'Mobile number is required.' : null;
  }
  if (phone.length > FIELD_LIMITS.phoneMax || !PHONE_PATTERN.test(phone)) {
    return 'Enter a valid mobile number (7–20 digits).';
  }
  return null;
}

export function validatePassword(password: string): PasswordCheckResult {
  const errors: string[] = [];
  let score = 0;

  if (password.length >= 8) score += 1;
  else errors.push('At least 8 characters');

  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  else errors.push('Upper and lowercase letters');

  if (/[0-9]/.test(password)) score += 1;
  else errors.push('At least one number');

  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  else errors.push('At least one special character');

  return {
    valid: errors.length === 0,
    score: Math.min(4, score) as 0 | 1 | 2 | 3 | 4,
    errors,
  };
}

export interface RegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
}

export function validateRegistrationInput(input: RegistrationInput): Record<string, string> {
  const errs: Record<string, string> = {};
  const nameErr = validateFullName(input.fullName);
  if (nameErr) errs.fullName = nameErr;

  const emailErr = validateEmail(input.email);
  if (emailErr) errs.email = emailErr;

  const phoneErr = validatePhone(input.phone, true);
  if (phoneErr) errs.phone = phoneErr;

  const pw = validatePassword(input.password);
  if (!pw.valid) {
    errs.password = `Password needs: ${pw.errors.join(', ')}.`;
  }

  if (input.password !== input.confirmPassword) {
    errs.confirmPassword = 'Passwords do not match.';
  }

  if (!input.acceptedTerms) {
    errs.acceptedTerms = 'Please accept the Terms and Conditions to continue.';
  }

  return errs;
}

export interface DesignRequestInput {
  projectTitle: string;
  description: string;
  roomType: string;
  budgetUsd: number;
}

export function validateDesignRequestInput(input: DesignRequestInput): Record<string, string> {
  const errs: Record<string, string> = {};
  const title = input.projectTitle.trim();
  if (title.length < FIELD_LIMITS.projectTitleMin || title.length > FIELD_LIMITS.projectTitleMax) {
    errs.projectTitle = `Project title must be ${FIELD_LIMITS.projectTitleMin}–${FIELD_LIMITS.projectTitleMax} characters.`;
  }

  const desc = input.description.trim();
  if (desc.length < FIELD_LIMITS.descriptionMin || desc.length > FIELD_LIMITS.descriptionMax) {
    errs.description = `Description must be ${FIELD_LIMITS.descriptionMin}–${FIELD_LIMITS.descriptionMax} characters.`;
  }

  if (!ALLOWED_DESIGN_ROOM_TYPES.includes(input.roomType as DesignRequestRoomType)) {
    errs.roomType = 'Select a valid room type.';
  }

  if (!Number.isFinite(input.budgetUsd) || input.budgetUsd < 0 || input.budgetUsd > FIELD_LIMITS.budgetMax) {
    errs.budgetUsd = 'Enter a valid budget between $0 and $50,000,000.';
  }

  return errs;
}

export function isSafeHttpsUrl(value: string): boolean {
  if (!value) return true;
  if (value.length > FIELD_LIMITS.profileImageMax) return false;
  return /^https:\/\/[^\s]+$/.test(value);
}

export function canAccessAdminArea(user: {
  role?: UserRole;
  emailVerified?: boolean;
  accountStatus?: AccountStatus;
} | null): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' && user.emailVerified === true && user.accountStatus !== 'SUSPENDED';
}

export function canCustomerEditDesignRequest(status: DesignRequestStatus): boolean {
  return status === 'pending' || status === 'in_review';
}

export function canCustomerDeleteDesignRequest(status: DesignRequestStatus): boolean {
  return status === 'pending';
}

export function isFirebaseDocIdValid(id: string): boolean {
  return ID_PATTERN.test(id);
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, a number, and a symbol.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In was cancelled before completion.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact a GRUHABUDDY administrator.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). You can continue with Google Sign-In in the meantime.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet allowlisted in Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign in again before completing this action.';
    default:
      if (error instanceof Error && error.message) {
        return error.message.slice(0, 180);
      }
      return 'Authentication could not be completed. Please try again.';
  }
}

export function generateSafeDocId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${safePrefix}_${Date.now()}_${rand}`.slice(0, 128);
}

/**
 * Pure policy check mirroring firestore.rules invariants for fast unit verification.
 */
export function evaluateSimulatedRuleWrite(params: {
  collection: 'users' | 'designRequests' | 'activityLogs';
  op: 'create' | 'update';
  authUid: string | null;
  authEmail: string;
  emailVerified: boolean;
  isAdmin: boolean;
  existing?: Record<string, unknown>;
  incoming: Record<string, unknown>;
  docId: string;
}): boolean {
  if (!params.authUid) return false;
  if (!isFirebaseDocIdValid(params.docId)) return false;

  if (params.collection === 'users') {
    const allowed = ['uid', 'fullName', 'email', 'phone', 'role', 'profileImage', 'accountStatus', 'emailVerified', 'createdAt', 'updatedAt'];
    const keys = Object.keys(params.incoming);
    if (!allowed.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) return false;
    if (params.incoming.uid !== params.docId) return false;

    if (params.op === 'create') {
      return (
        params.authUid === params.docId &&
        params.incoming.role === 'CUSTOMER' &&
        params.incoming.accountStatus === 'ACTIVE' &&
        String(params.incoming.email).toLowerCase() === params.authEmail.toLowerCase() &&
        params.incoming.emailVerified === params.emailVerified
      );
    }

    if (!params.existing) return false;
    if (params.incoming.uid !== params.existing.uid) return false;
    if (params.incoming.email !== params.existing.email) return false;
    if (params.isAdmin && params.emailVerified) return true;
    return (
      params.authUid === params.docId &&
      params.incoming.role === params.existing.role &&
      params.incoming.accountStatus === params.existing.accountStatus &&
      params.incoming.emailVerified === params.emailVerified
    );
  }

  if (params.collection === 'designRequests') {
    if (!params.emailVerified) return false;
    const allowed = ['requestId', 'customerId', 'customerName', 'projectTitle', 'description', 'roomType', 'budgetUsd', 'projectStatus', 'adminNotes', 'createdAt', 'updatedAt'];
    const keys = Object.keys(params.incoming);
    if (!allowed.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) return false;
    if (String(params.incoming.description ?? '').length > FIELD_LIMITS.descriptionMax) return false;

    if (params.op === 'create') {
      return (
        params.incoming.customerId === params.authUid &&
        params.incoming.projectStatus === 'pending' &&
        params.incoming.adminNotes === ''
      );
    }
    if (!params.existing) return false;
    if (params.isAdmin) return true;
    return (
      params.existing.customerId === params.authUid &&
      canCustomerEditDesignRequest(String(params.existing.projectStatus) as DesignRequestStatus) &&
      params.incoming.projectStatus === params.existing.projectStatus &&
      params.incoming.adminNotes === params.existing.adminNotes
    );
  }

  if (params.collection === 'activityLogs') {
    if (!params.emailVerified || params.op !== 'create') return false;
    return (
      params.incoming.actorUid === params.authUid &&
      String(params.incoming.actorEmail).toLowerCase() === params.authEmail.toLowerCase()
    );
  }

  return false;
}
