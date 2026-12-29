import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  FIELD_LIMITS,
  generateSafeDocId,
  isSafeHttpsUrl,
  normalizeEmail,
  normalizePhone,
  validateDesignRequestInput,
  type AccountStatus,
  type DesignRequestInput,
  type DesignRequestRoomType,
  type DesignRequestStatus,
  type UserRole,
} from './authValidation';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface FirestoreUserRecord {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  profileImage: string;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DesignRequestRecord {
  requestId: string;
  customerId: string;
  customerName: string;
  projectTitle: string;
  description: string;
  roomType: DesignRequestRoomType;
  budgetUsd: number;
  projectStatus: DesignRequestStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogRecord {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: 'user' | 'design_request' | 'project' | 'admin' | 'auth';
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface CloudProjectMeta {
  projectId: string;
  ownerId: string;
  name: string;
  roomType: 'living' | 'bedroom' | 'kitchen' | 'dining' | 'bathroom' | 'office' | 'study' | 'studio';
  status: 'draft' | 'in_progress' | 'completed';
  isFavorite: boolean;
  sceneSummary: string;
  createdAt: string;
  updatedAt: string;
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapUserDoc(data: Record<string, unknown>): FirestoreUserRecord {
  return {
    uid: String(data.uid ?? ''),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    phone: String(data.phone ?? ''),
    role: data.role === 'ADMIN' ? 'ADMIN' : 'CUSTOMER',
    profileImage: String(data.profileImage ?? ''),
    accountStatus: data.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
    emailVerified: Boolean(data.emailVerified),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapDesignRequestDoc(data: Record<string, unknown>): DesignRequestRecord {
  return {
    requestId: String(data.requestId ?? ''),
    customerId: String(data.customerId ?? ''),
    customerName: String(data.customerName ?? ''),
    projectTitle: String(data.projectTitle ?? ''),
    description: String(data.description ?? ''),
    roomType: (String(data.roomType ?? 'living') as DesignRequestRoomType),
    budgetUsd: Number(data.budgetUsd ?? 0),
    projectStatus: (String(data.projectStatus ?? 'pending') as DesignRequestStatus),
    adminNotes: String(data.adminNotes ?? ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapActivityLogDoc(data: Record<string, unknown>): ActivityLogRecord {
  return {
    logId: String(data.logId ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorEmail: String(data.actorEmail ?? ''),
    action: String(data.action ?? ''),
    targetType: (String(data.targetType ?? 'auth') as ActivityLogRecord['targetType']),
    targetId: String(data.targetId ?? ''),
    summary: String(data.summary ?? ''),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function getUserProfileDoc(uid: string): Promise<FirestoreUserRecord | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapUserDoc(snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfileDoc(params: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  profileImage?: string;
  emailVerified: boolean;
}): Promise<FirestoreUserRecord> {
  const existing = await getUserProfileDoc(params.uid);
  const path = `users/${params.uid}`;

  if (existing) {
    // Sync verification flag only when newly verified
    if (params.emailVerified && !existing.emailVerified) {
      try {
        await updateDoc(doc(db, 'users', params.uid), {
          emailVerified: true,
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          emailVerified: true,
          updatedAt: new Date().toISOString(),
        };
      } catch (err) {
        console.warn('Could not sync emailVerified flag:', err);
      }
    }
    return existing;
  }

  const safeName = params.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax) || 'GRUHABUDDY Member';
  const safeEmail = normalizeEmail(params.email);
  const safePhone = normalizePhone(params.phone ?? '');
  const safePhoto = params.profileImage && isSafeHttpsUrl(params.profileImage) ? params.profileImage : '';

  const payload = {
    uid: params.uid,
    fullName: safeName.length >= 2 ? safeName : 'GRUHABUDDY Member',
    email: safeEmail,
    phone: safePhone,
    role: 'CUSTOMER' as const,
    profileImage: safePhoto,
    accountStatus: 'ACTIVE' as const,
    emailVerified: Boolean(params.emailVerified),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const nowIso = new Date().toISOString();
  return {
    uid: payload.uid,
    fullName: payload.fullName,
    email: payload.email,
    phone: payload.phone,
    role: 'CUSTOMER',
    profileImage: payload.profileImage,
    accountStatus: 'ACTIVE',
    emailVerified: payload.emailVerified,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateOwnUserProfileDoc(params: {
  uid: string;
  fullName: string;
  phone: string;
  profileImage?: string;
  emailVerified: boolean;
}): Promise<void> {
  const path = `users/${params.uid}`;
  const safeName = params.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax);
  const safePhone = normalizePhone(params.phone);
  const safePhoto =
    params.profileImage && isSafeHttpsUrl(params.profileImage) ? params.profileImage.trim() : '';

  try {
    await updateDoc(doc(db, 'users', params.uid), {
      fullName: safeName,
      phone: safePhone,
      profileImage: safePhoto,
      emailVerified: Boolean(params.emailVerified),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listCustomerDesignRequests(customerId: string): Promise<DesignRequestRecord[]> {
  const path = 'designRequests';
  try {
    const q = query(
      collection(db, 'designRequests'),
      where('customerId', '==', customerId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDesignRequestDoc(d.data() as Record<string, unknown>));
  } catch (err) {
    // Fallback without orderBy if composite index is still building
    try {
      const qFallback = query(
        collection(db, 'designRequests'),
        where('customerId', '==', customerId),
        limit(50)
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => mapDesignRequestDoc(d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
    throw err;
  }
}

export async function createDesignRequestDoc(params: {
  customerId: string;
  customerName: string;
  input: DesignRequestInput;
  actorEmail: string;
}): Promise<DesignRequestRecord> {
  const errs = validateDesignRequestInput(params.input);
  if (Object.keys(errs).length > 0) {
    throw new Error(Object.values(errs)[0]);
  }
  const requestId = generateSafeDocId('req');
  const path = `designRequests/${requestId}`;
  const cleanName = params.customerName.trim().slice(0, FIELD_LIMITS.fullNameMax) || 'Customer';
  const cleanTitle = params.input.projectTitle.trim().slice(0, FIELD_LIMITS.projectTitleMax);
  const cleanDesc = params.input.description.trim().slice(0, FIELD_LIMITS.descriptionMax);
  const cleanBudget = Math.max(0, Math.min(FIELD_LIMITS.budgetMax, Math.round(params.input.budgetUsd)));

  try {
    await setDoc(doc(db, 'designRequests', requestId), {
      requestId,
      customerId: params.customerId,
      customerName: cleanName,
      projectTitle: cleanTitle,
      description: cleanDesc,
      roomType: params.input.roomType,
      budgetUsd: cleanBudget,
      projectStatus: 'pending',
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  void logActivitySafe({
    actorUid: params.customerId,
    actorEmail: params.actorEmail,
    action: 'design_request_created',
    targetType: 'design_request',
    targetId: requestId,
    summary: `Submitted request "${cleanTitle}"`,
  });

  const nowIso = new Date().toISOString();
  return {
    requestId,
    customerId: params.customerId,
    customerName: cleanName,
    projectTitle: cleanTitle,
    description: cleanDesc,
    roomType: params.input.roomType as DesignRequestRoomType,
    budgetUsd: cleanBudget,
    projectStatus: 'pending',
    adminNotes: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateCustomerDesignRequestDoc(params: {
  requestId: string;
  input: DesignRequestInput;
  customerName: string;
}): Promise<void> {
  const errs = validateDesignRequestInput(params.input);
  if (Object.keys(errs).length > 0) {
    throw new Error(Object.values(errs)[0]);
  }
  const path = `designRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'designRequests', params.requestId), {
      projectTitle: params.input.projectTitle.trim().slice(0, FIELD_LIMITS.projectTitleMax),
      description: params.input.description.trim().slice(0, FIELD_LIMITS.descriptionMax),
      roomType: params.input.roomType,
      budgetUsd: Math.max(0, Math.min(FIELD_LIMITS.budgetMax, Math.round(params.input.budgetUsd))),
      customerName: params.customerName.trim().slice(0, FIELD_LIMITS.fullNameMax) || 'Customer',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDesignRequestDoc(requestId: string): Promise<void> {
  const path = `designRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'designRequests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Admin-only Firestore operations (strictly guarded by firestore.rules isAdmin()) ---
export async function adminListAllUsers(): Promise<FirestoreUserRecord[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapUserDoc(d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateUserAccount(params: {
  uid: string;
  accountStatus?: AccountStatus;
  role?: UserRole;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `users/${params.uid}`;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (params.accountStatus) patch.accountStatus = params.accountStatus;
  if (params.role) patch.role = params.role;

  try {
    await updateDoc(doc(db, 'users', params.uid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  void logActivitySafe({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: params.accountStatus ? 'user_status_updated' : 'user_role_updated',
    targetType: 'user',
    targetId: params.uid,
    summary: params.accountStatus
      ? `Set account status to ${params.accountStatus} for ${params.uid}`
      : `Updated role to ${params.role} for ${params.uid}`,
  });
}

export async function adminGrantAdminAccess(params: {
  targetUid: string;
  targetEmail: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `admins/${params.targetUid}`;
  try {
    await setDoc(doc(db, 'admins', params.targetUid), {
      uid: params.targetUid,
      email: normalizeEmail(params.targetEmail),
      grantedBy: params.actorUid,
      grantedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.targetUid), {
      role: 'ADMIN',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  void logActivitySafe({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'admin_granted',
    targetType: 'admin',
    targetId: params.targetUid,
    summary: `Granted admin access to ${normalizeEmail(params.targetEmail)}`,
  });
}

export async function adminListAllDesignRequests(): Promise<DesignRequestRecord[]> {
  const path = 'designRequests';
  try {
    const q = query(collection(db, 'designRequests'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDesignRequestDoc(d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateDesignRequest(params: {
  requestId: string;
  projectStatus: DesignRequestStatus;
  adminNotes: string;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const path = `designRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'designRequests', params.requestId), {
      projectStatus: params.projectStatus,
      adminNotes: params.adminNotes.trim().slice(0, FIELD_LIMITS.adminNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  void logActivitySafe({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'design_request_updated',
    targetType: 'design_request',
    targetId: params.requestId,
    summary: `Updated request ${params.requestId} to ${params.projectStatus}`,
  });
}

export async function adminListActivityLogs(): Promise<ActivityLogRecord[]> {
  const path = 'activityLogs';
  try {
    const q = query(collection(db, 'activityLogs'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapActivityLogDoc(d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminGetDashboardCounts(): Promise<{
  totalUsers: number;
  totalRequests: number;
  totalProjects: number;
}> {
  try {
    const [u, r, p] = await Promise.all([
      getCountFromServer(collection(db, 'users')),
      getCountFromServer(collection(db, 'designRequests')),
      getCountFromServer(collection(db, 'projects')),
    ]);
    return {
      totalUsers: u.data().count,
      totalRequests: r.data().count,
      totalProjects: p.data().count,
    };
  } catch {
    return { totalUsers: 0, totalRequests: 0, totalProjects: 0 };
  }
}

export async function adminListAllProjects(): Promise<CloudProjectMeta[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, 'projects'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          projectId: String(data.projectId ?? d.id),
          ownerId: String(data.ownerId ?? ''),
          name: String(data.name ?? 'Untitled'),
          roomType: (String(data.roomType ?? 'living') as CloudProjectMeta['roomType']),
          status: (String(data.status ?? 'draft') as CloudProjectMeta['status']),
          isFavorite: Boolean(data.isFavorite),
          sceneSummary: String(data.sceneSummary ?? ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncCloudProjectMeta(params: {
  ownerId: string;
  projectId: string;
  name: string;
  roomType: CloudProjectMeta['roomType'];
  status: CloudProjectMeta['status'];
  isFavorite: boolean;
  sceneSummary: string;
}): Promise<void> {
  const safeId = params.projectId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || generateSafeDocId('proj');
  const path = `projects/${safeId}`;
  try {
    const ref = doc(db, 'projects', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: params.name.trim().slice(0, 100) || 'Untitled Room',
        roomType: params.roomType,
        status: params.status,
        isFavorite: Boolean(params.isFavorite),
        sceneSummary: params.sceneSummary.slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        projectId: safeId,
        ownerId: params.ownerId,
        name: params.name.trim().slice(0, 100) || 'Untitled Room',
        roomType: params.roomType,
        status: params.status,
        isFavorite: Boolean(params.isFavorite),
        sceneSummary: params.sceneSummary.slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Cloud project metadata sync skipped:', path, err);
  }
}

export async function logActivitySafe(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: ActivityLogRecord['targetType'];
  targetId: string;
  summary: string;
}): Promise<void> {
  const logId = generateSafeDocId('log');
  const safeAction = params.action.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 64) || 'event';
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      logId,
      actorUid: params.actorUid,
      actorEmail: normalizeEmail(params.actorEmail),
      action: safeAction,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.trim().slice(0, FIELD_LIMITS.summaryMax),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging for unverified sessions or transient network issues
  }
}
