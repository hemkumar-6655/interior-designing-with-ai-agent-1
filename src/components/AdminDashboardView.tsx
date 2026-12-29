import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  FolderKanban,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  adminGetDashboardCounts,
  adminGrantAdminAccess,
  adminListActivityLogs,
  adminListAllDesignRequests,
  adminListAllProjects,
  adminListAllUsers,
  adminUpdateDesignRequest,
  adminUpdateUserAccount,
  type ActivityLogRecord,
  type CloudProjectMeta,
  type DesignRequestRecord,
  type FirestoreUserRecord,
} from '../lib/firestoreService';
import { formatFriendlyFirestoreError } from '../lib/firebase';
import type { DesignRequestStatus } from '../lib/authValidation';

type AdminTab = 'users' | 'requests' | 'projects' | 'activity' | 'setup';

interface AdminDashboardViewProps {
  onBackWorkspace: () => void;
  onToast: (msg: string) => void;
}

const REQUEST_STATUSES: DesignRequestStatus[] = [
  'pending',
  'in_review',
  'approved',
  'in_progress',
  'completed',
  'cancelled',
];

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function AdminDashboardView({ onBackWorkspace, onToast }: AdminDashboardViewProps) {
  const { firebaseUser, getIdTokenHeader } = useAuth();
  const [tab, setTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverVerified, setServerVerified] = useState<{
    authorized: boolean;
    authSource?: string;
    projectId?: string | null;
  } | null>(null);

  const [counts, setCounts] = useState({ totalUsers: 0, totalRequests: 0, totalProjects: 0 });
  const [users, setUsers] = useState<FirestoreUserRecord[]>([]);
  const [requests, setRequests] = useState<DesignRequestRecord[]>([]);
  const [projects, setProjects] = useState<CloudProjectMeta[]>([]);
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string, DesignRequestStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getIdTokenHeader();
      const verifyRes = await fetch('/api/admin/overview', { headers });
      if (!verifyRes.ok) {
        const errBody = (await verifyRes.json().catch(() => ({}))) as { error?: string };
        setServerVerified({ authorized: false });
        setError(errBody.error || 'Server denied administrator access.');
        setLoading(false);
        return;
      }
      const verifyData = (await verifyRes.json()) as {
        authorized: boolean;
        admin?: { authSource?: string };
        server?: { projectId?: string | null };
      };
      setServerVerified({
        authorized: true,
        authSource: verifyData.admin?.authSource,
        projectId: verifyData.server?.projectId,
      });

      const [c, u, r, p, l] = await Promise.all([
        adminGetDashboardCounts(),
        adminListAllUsers(),
        adminListAllDesignRequests(),
        adminListAllProjects(),
        adminListActivityLogs(),
      ]);
      setCounts(c);
      setUsers(u);
      setRequests(r);
      setProjects(p);
      setLogs(l);
      const nextNotes: Record<string, string> = {};
      const nextStatuses: Record<string, DesignRequestStatus> = {};
      for (const req of r) {
        nextNotes[req.requestId] = req.adminNotes;
        nextStatuses[req.requestId] = req.projectStatus;
      }
      setNotesDraft(nextNotes);
      setStatusDraft(nextStatuses);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
    }
  }, [getIdTokenHeader]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleAccountStatus = async (user: FirestoreUserRecord) => {
    if (!firebaseUser) return;
    if (user.uid === firebaseUser.uid) {
      onToast('You cannot suspend your own administrator account.');
      return;
    }
    const nextStatus = user.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyId(user.uid);
    try {
      await adminUpdateUserAccount({
        uid: user.uid,
        accountStatus: nextStatus,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, accountStatus: nextStatus } : u))
      );
      onToast(`Account set to ${nextStatus}`);
    } catch (err) {
      onToast(formatFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handlePromoteAdmin = async (user: FirestoreUserRecord) => {
    if (!firebaseUser || user.role === 'ADMIN') return;
    setBusyId(user.uid);
    try {
      await adminGrantAdminAccess({
        targetUid: user.uid,
        targetEmail: user.email,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, role: 'ADMIN' } : u))
      );
      onToast(`Granted Firestore admin record to ${user.email}. Also add to ADMIN_EMAILS (or set custom claim) for server API access.`);
    } catch (err) {
      onToast(formatFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveRequestUpdate = async (req: DesignRequestRecord) => {
    if (!firebaseUser) return;
    setBusyId(req.requestId);
    const nextStatus = statusDraft[req.requestId] ?? req.projectStatus;
    const nextNotes = notesDraft[req.requestId] ?? req.adminNotes;
    try {
      await adminUpdateDesignRequest({
        requestId: req.requestId,
        projectStatus: nextStatus,
        adminNotes: nextNotes,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
      });
      setRequests((prev) =>
        prev.map((r) =>
          r.requestId === req.requestId
            ? { ...r, projectStatus: nextStatus, adminNotes: nextNotes }
            : r
        )
      );
      onToast(`Updated "${req.projectTitle}"`);
    } catch (err) {
      onToast(formatFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q)
    );
  });

  const pendingRequestsCount = requests.filter((r) => r.projectStatus === 'pending').length;

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E0DAD0] pb-6 dark:border-[#322F29] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-[#6A573E] dark:text-[#B59C7A]">
            Protected Administration
            {serverVerified?.authorized && (
              <>
                {' '}· Verified via {serverVerified.authSource === 'custom_claim' ? 'custom claim' : 'ADMIN_EMAILS'}
              </>
            )}
          </p>
          <h1 className="mt-1 font-display text-4xl font-medium">Admin Console</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-sm border border-[#D3CBC0] px-4 text-xs font-medium hover:border-[#8A7152] dark:border-[#3A362E] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={onBackWorkspace}
            className="min-h-[40px] rounded-sm bg-[#1C1B19] px-4 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
          >
            Return to Studio
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-sm border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#191815]">
          <p className="text-xs text-[#7D776C]">Registered Accounts</p>
          <p className="mt-1 font-display text-3xl font-medium tabular-nums">{counts.totalUsers}</p>
        </div>
        <div className="rounded-sm border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#191815]">
          <p className="text-xs text-[#7D776C]">Design Requests</p>
          <p className="mt-1 font-display text-3xl font-medium tabular-nums">{counts.totalRequests}</p>
        </div>
        <div className="rounded-sm border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#191815]">
          <p className="text-xs text-[#7D776C]">Pending Review</p>
          <p className="mt-1 font-display text-3xl font-medium tabular-nums">{pendingRequestsCount}</p>
        </div>
        <div className="rounded-sm border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#191815]">
          <p className="text-xs text-[#7D776C]">Cloud Projects</p>
          <p className="mt-1 font-display text-3xl font-medium tabular-nums">{counts.totalProjects}</p>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="mt-8 flex flex-wrap gap-1 border-b border-[#E0DAD0] dark:border-[#322F29]">
        {[
          { id: 'users' as AdminTab, label: 'Customers', icon: Users },
          { id: 'requests' as AdminTab, label: 'Design Requests', icon: ShieldCheck },
          { id: 'projects' as AdminTab, label: 'Projects', icon: FolderKanban },
          { id: 'activity' as AdminTab, label: 'Activity Log', icon: Activity },
          { id: 'setup' as AdminTab, label: 'Admin Provisioning', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[42px] items-center gap-2 border-b-2 px-4 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#565A42] text-[#1C1B19] dark:border-[#B59C7A] dark:text-[#F2EFE9]'
                  : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="flex items-center gap-2 py-12 text-sm text-[#5F5B53]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying administrator session and loading records...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] p-5 text-sm text-[#7A2F25] dark:bg-[#2B1B18] dark:text-[#F0B7AE]"
          >
            {error}
          </div>
        ) : tab === 'users' ? (
          <div className="space-y-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers by name, email, or phone..."
              aria-label="Search customers"
              className="w-full max-w-sm min-h-[40px] rounded-sm border border-[#D3CBC0] bg-white px-3 text-sm dark:border-[#3A362E] dark:bg-[#191815]"
            />
            <div className="overflow-x-auto rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#191815]">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-[#EFECE6] text-xs text-[#7D776C] dark:border-[#2A2722]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Member</th>
                    <th className="px-4 py-3 font-medium">Phone</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Joined</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2A2722]">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">{u.fullName}</p>
                        <p className="text-xs text-[#7D776C]">
                          {u.email} · {u.emailVerified ? 'Verified' : 'Unverified'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                        {u.phone || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">{u.role}</td>
                      <td className="px-4 py-3 text-xs">{u.accountStatus}</td>
                      <td className="px-4 py-3 text-xs tabular-nums text-[#7D776C]">{formatDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {u.role !== 'ADMIN' && (
                            <button
                              type="button"
                              disabled={busyId === u.uid}
                              onClick={() => void handlePromoteAdmin(u)}
                              className="min-h-[34px] rounded-sm border border-[#D3CBC0] px-3 text-xs font-medium hover:border-[#565A42] dark:border-[#3A362E] cursor-pointer"
                            >
                              Make Admin
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === u.uid || u.uid === firebaseUser?.uid}
                            onClick={() => void handleToggleAccountStatus(u)}
                            className="min-h-[34px] rounded-sm border border-[#D3CBC0] px-3 text-xs font-medium hover:border-[#9E4A3E] disabled:opacity-40 dark:border-[#3A362E] cursor-pointer"
                          >
                            {u.accountStatus === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#7D776C]">
                        No matching users found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : tab === 'requests' ? (
          <div className="space-y-4">
            {requests.length === 0 ? (
              <p className="py-8 text-sm text-[#7D776C]">No customer design requests submitted yet.</p>
            ) : (
              requests.map((req) => (
                <div
                  key={req.requestId}
                  className="rounded-sm border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#191815]"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#7D776C]">
                        {req.customerName} · {req.roomType.replace('_', ' ')} ·{' '}
                        <span className="tabular-nums">${req.budgetUsd.toLocaleString()}</span> ·{' '}
                        {formatDate(req.createdAt)}
                      </p>
                      <h3 className="mt-1 text-lg font-medium">{req.projectTitle}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#5F5B53] dark:text-[#B5AFA5]">
                        {req.description}
                      </p>
                    </div>
                    <div className="grid w-full gap-2.5 lg:w-80">
                      <select
                        value={statusDraft[req.requestId] ?? req.projectStatus}
                        aria-label={`Status for ${req.projectTitle}`}
                        onChange={(e) =>
                          setStatusDraft((prev) => ({
                            ...prev,
                            [req.requestId]: e.target.value as DesignRequestStatus,
                          }))
                        }
                        className="min-h-[38px] rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] px-2.5 text-xs dark:border-[#3A362E] dark:bg-[#131311]"
                      >
                        {REQUEST_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={notesDraft[req.requestId] ?? req.adminNotes}
                        onChange={(e) =>
                          setNotesDraft((prev) => ({ ...prev, [req.requestId]: e.target.value }))
                        }
                        placeholder="Studio notes visible to customer..."
                        className="w-full rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] p-2.5 text-xs dark:border-[#3A362E] dark:bg-[#131311]"
                      />
                      <button
                        type="button"
                        disabled={busyId === req.requestId}
                        onClick={() => void handleSaveRequestUpdate(req)}
                        className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-4 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                      >
                        {busyId === req.requestId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Update Request
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : tab === 'projects' ? (
          <div className="overflow-x-auto rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#191815]">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-[#EFECE6] text-xs text-[#7D776C] dark:border-[#2A2722]">
                <tr>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Room</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2A2722]">
                {projects.map((p) => (
                  <tr key={p.projectId}>
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3 text-xs capitalize text-[#5F5B53]">{p.roomType}</td>
                    <td className="px-4 py-3 text-xs">{p.status.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-[#7D776C]">{formatDate(p.updatedAt)}</td>
                  </tr>
                ))}
                {projects.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#7D776C]">
                      No cloud-synced projects saved yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === 'activity' ? (
          <div className="rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#191815]">
            <div className="divide-y divide-[#EFECE6] dark:divide-[#2A2722]">
              {logs.map((log) => (
                <div key={log.logId} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm text-[#1C1B19] dark:text-[#F2EFE9]">{log.summary}</p>
                    <p className="text-xs text-[#7D776C]">
                      {log.actorEmail || log.actorUid} · {log.action}
                    </p>
                  </div>
                  <span className="text-xs tabular-nums text-[#7D776C]">{formatDate(log.createdAt)}</span>
                </div>
              ))}
              {logs.length === 0 && (
                <p className="px-5 py-8 text-center text-sm text-[#7D776C]">No audit log entries recorded yet.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-2xl space-y-4 rounded-sm border border-[#E0DAD0] bg-white p-6 text-sm leading-relaxed dark:border-[#322F29] dark:bg-[#191815]">
            <h2 className="font-display text-2xl font-medium">Trusted Administrator Provisioning</h2>
            <p className="text-[#4C473E] dark:text-[#B5AFA5]">
              Public registration always creates accounts with the <span className="font-medium">CUSTOMER</span> role. Administrator privileges require a verified email matching either your server-side <code className="font-mono text-xs">ADMIN_EMAILS</code> variable, a Firebase Auth custom claim, or a trusted document inside <code className="font-mono text-xs">/admins/&#123;uid&#125;</code>.
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[#4C473E] dark:text-[#B5AFA5]">
              <li>Set <code className="font-mono text-xs">ADMIN_EMAILS</code> in your server environment (AI Studio Settings → Secrets) with comma-separated verified admin emails.</li>
              <li>In Firebase Console → Authentication → Sign-in method, enable <strong>Email/Password</strong> alongside Google Sign-In.</li>
              <li>In Firebase Console → Authentication → Settings → Authorized domains, add your preview and published app hostnames.</li>
              <li>To assign custom claims via Firebase Admin SDK (<code className="font-mono text-xs">setCustomUserClaims</code>), use a user-owned Google Cloud / Firebase project with IAM access for the server account.</li>
            </ol>
          </div>
        )}
      </div>
    </main>
  );
}
