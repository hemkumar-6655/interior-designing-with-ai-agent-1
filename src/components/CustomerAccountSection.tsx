import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  MailCheck,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ALLOWED_DESIGN_ROOM_TYPES,
  canCustomerDeleteDesignRequest,
  canCustomerEditDesignRequest,
  validateDesignRequestInput,
  validateFullName,
  validatePhone,
  type DesignRequestRoomType,
} from '../lib/authValidation';
import {
  createDesignRequestDoc,
  deleteDesignRequestDoc,
  listCustomerDesignRequests,
  updateCustomerDesignRequestDoc,
  type DesignRequestRecord,
} from '../lib/firestoreService';
import { formatFriendlyFirestoreError } from '../lib/firebase';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending review',
  in_review: 'In review',
  approved: 'Approved',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

interface CustomerAccountSectionProps {
  onOpenAdmin?: () => void;
  onLoggedOut: () => void;
  onToast: (msg: string) => void;
}

export function CustomerAccountSection({
  onOpenAdmin,
  onLoggedOut,
  onToast,
}: CustomerAccountSectionProps) {
  const {
    firebaseUser,
    userRecord,
    isEmailVerified,
    isAdmin,
    resendVerificationEmail,
    refreshAuthUser,
    updateAccountProfile,
    logout,
  } = useAuth();

  const [fullName, setFullName] = useState(userRecord?.fullName || firebaseUser?.displayName || '');
  const [phone, setPhone] = useState(userRecord?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [requests, setRequests] = useState<DesignRequestRecord[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestsError, setRequestsError] = useState<string | null>(null);

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState('');
  const [roomType, setRoomType] = useState<DesignRequestRoomType>('living');
  const [budgetUsd, setBudgetUsd] = useState('15000');
  const [description, setDescription] = useState('');
  const [requestFormErrors, setRequestFormErrors] = useState<Record<string, string>>({});
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [verifyingBusy, setVerifyingBusy] = useState(false);

  useEffect(() => {
    setFullName(userRecord?.fullName || firebaseUser?.displayName || '');
    setPhone(userRecord?.phone || '');
  }, [userRecord, firebaseUser]);

  const loadRequests = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingRequests(true);
    setRequestsError(null);
    try {
      const list = await listCustomerDesignRequests(firebaseUser.uid);
      setRequests(list);
    } catch (err) {
      setRequestsError(formatFriendlyFirestoreError(err));
    } finally {
      setLoadingRequests(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    setProfileError(null);
    const nameErr = validateFullName(fullName);
    const phoneErr = validatePhone(phone, false);
    if (nameErr || phoneErr) {
      setProfileError(nameErr || phoneErr);
      return;
    }
    setSavingProfile(true);
    const res = await updateAccountProfile({
      fullName,
      phone,
      profileImage: userRecord?.profileImage || '',
    });
    setSavingProfile(false);
    if (res.ok) {
      setProfileFeedback('Account profile saved to Firestore.');
      onToast('Account profile updated');
    } else {
      setProfileError(res.error || 'Could not update profile.');
    }
  };

  const handleResendVerification = async () => {
    setVerifyingBusy(true);
    const res = await resendVerificationEmail();
    setVerifyingBusy(false);
    if (res.ok) onToast('Verification email sent. Check your inbox.');
    else onToast(res.error || 'Could not send verification email.');
  };

  const handleCheckVerification = async () => {
    setVerifyingBusy(true);
    const res = await refreshAuthUser();
    setVerifyingBusy(false);
    if (res.verified) {
      onToast('Email verified. All account features are now active.');
    } else {
      onToast('Email not verified yet. Open the link in your inbox and try again.');
    }
  };

  const resetForm = () => {
    setEditingRequestId(null);
    setProjectTitle('');
    setRoomType('living');
    setBudgetUsd('15000');
    setDescription('');
    setRequestFormErrors({});
    setShowRequestForm(false);
  };

  const handleStartEdit = (req: DesignRequestRecord) => {
    setEditingRequestId(req.requestId);
    setProjectTitle(req.projectTitle);
    setRoomType(req.roomType);
    setBudgetUsd(String(req.budgetUsd));
    setDescription(req.description);
    setRequestFormErrors({});
    setShowRequestForm(true);
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!isEmailVerified) {
      setRequestFormErrors({ form: 'Please verify your email address before submitting a design request.' });
      return;
    }
    const numericBudget = Number(budgetUsd);
    const errs = validateDesignRequestInput({
      projectTitle,
      description,
      roomType,
      budgetUsd: numericBudget,
    });
    setRequestFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmittingRequest(true);
    try {
      const displayName = userRecord?.fullName || firebaseUser.displayName || 'Customer';
      if (editingRequestId) {
        await updateCustomerDesignRequestDoc({
          requestId: editingRequestId,
          customerName: displayName,
          input: { projectTitle, description, roomType, budgetUsd: numericBudget },
        });
        onToast('Design request updated');
      } else {
        await createDesignRequestDoc({
          customerId: firebaseUser.uid,
          customerName: displayName,
          actorEmail: firebaseUser.email || '',
          input: { projectTitle, description, roomType, budgetUsd: numericBudget },
        });
        onToast('Design request submitted');
      }
      resetForm();
      await loadRequests();
    } catch (err) {
      setRequestFormErrors({ form: formatFriendlyFirestoreError(err) });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleDeleteRequest = async (reqId: string) => {
    try {
      await deleteDesignRequestDoc(reqId);
      setRequests((prev) => prev.filter((r) => r.requestId !== reqId));
      onToast('Design request removed');
    } catch (err) {
      onToast(formatFriendlyFirestoreError(err));
    }
  };

  if (!firebaseUser) return null;

  return (
    <div className="space-y-8">
      {/* Verification reminder */}
      {!isEmailVerified && (
        <div className="rounded-sm border border-[#B59C7A] bg-[#FAF5EC] p-5 dark:border-[#6A573E] dark:bg-[#231F18]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#8A7152] dark:text-[#B59C7A]" />
              <div>
                <h3 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Verify your email address
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5F5B53] dark:text-[#B5AFA5]">
                  Confirm <span className="font-medium">{firebaseUser.email}</span> to unlock submitting design requests and cloud-synced studio actions.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={handleResendVerification}
                className="min-h-[38px] rounded-sm border border-[#8A7152] px-3.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:text-[#F2EFE9] dark:hover:bg-[#2D2820] cursor-pointer"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={handleCheckVerification}
                className="min-h-[38px] rounded-sm bg-[#1C1B19] px-3.5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
              >
                I&apos;ve Verified
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Header & Profile Form */}
      <section className="rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#191815]">
        <div className="flex flex-col gap-4 border-b border-[#EFECE6] pb-5 dark:border-[#2A2722] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-[#6A573E] dark:text-[#B59C7A]">
              {isAdmin ? 'ADMIN' : 'CUSTOMER'} · {userRecord?.accountStatus ?? 'ACTIVE'} ·{' '}
              {isEmailVerified ? 'Email verified' : 'Verification pending'}
            </p>
            <h2 className="mt-1 font-display text-3xl font-medium">
              {userRecord?.fullName || firebaseUser.displayName || 'Your Account'}
            </h2>
            <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">{firebaseUser.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-sm bg-[#565A42] px-4 text-xs font-medium text-[#F6F4F0] hover:bg-[#444734] cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                Admin Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                onLoggedOut();
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-sm border border-[#D3CBC0] px-4 text-xs font-medium text-[#1C1B19] hover:border-[#8A7152] dark:border-[#3A362E] dark:text-[#F2EFE9] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveAccount} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="acct-name" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Full name
            </label>
            <input
              id="acct-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
            />
          </div>
          <div>
            <label htmlFor="acct-phone" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Mobile number
            </label>
            <input
              id="acct-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="mt-1 w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-[#FAF8F5] px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
            >
              {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Account Details
            </button>
            {profileFeedback && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#565A42] dark:text-[#B59C7A]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {profileFeedback}
              </span>
            )}
            {profileError && (
              <span className="text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{profileError}</span>
            )}
          </div>
        </form>
      </section>

      {/* Design Requests */}
      <section className="rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#191815]">
        <div className="flex flex-col gap-3 border-b border-[#EFECE6] pb-4 dark:border-[#2A2722] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-medium">My Design Requests</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Private consultation briefs stored under your authenticated account ID.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRequests()}
              aria-label="Refresh design requests"
              className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-[#D3CBC0] text-[#5F5B53] hover:border-[#8A7152] dark:border-[#3A362E] dark:text-[#A6A096] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (showRequestForm) resetForm();
                else setShowRequestForm(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {showRequestForm ? 'Close Form' : 'New Request'}
            </button>
          </div>
        </div>

        {showRequestForm && (
          <form
            onSubmit={handleSubmitRequest}
            className="mt-5 grid gap-4 rounded-sm border border-[#E0DAD0] bg-[#FAF8F5] p-5 dark:border-[#322F29] dark:bg-[#131311] sm:grid-cols-2"
            noValidate
          >
            {requestFormErrors.form && (
              <div className="rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] px-3 py-2 text-xs text-[#7A2F25] sm:col-span-2">
                {requestFormErrors.form}
              </div>
            )}
            <div>
              <label htmlFor="req-title" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
                Project title
              </label>
              <input
                id="req-title"
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Courtyard Living Refresh"
                className="mt-1 w-full min-h-[40px] rounded-sm border border-[#D3CBC0] bg-white px-3 text-sm dark:border-[#3A362E] dark:bg-[#1C1B18]"
              />
              {requestFormErrors.projectTitle && (
                <p className="mt-1 text-xs text-[#9E4A3E]">{requestFormErrors.projectTitle}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="req-room" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
                  Room type
                </label>
                <select
                  id="req-room"
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value as DesignRequestRoomType)}
                  className="mt-1 w-full min-h-[40px] rounded-sm border border-[#D3CBC0] bg-white px-2.5 text-sm dark:border-[#3A362E] dark:bg-[#1C1B18]"
                >
                  {ALLOWED_DESIGN_ROOM_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="req-budget" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
                  Budget (USD)
                </label>
                <input
                  id="req-budget"
                  type="number"
                  min={0}
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(e.target.value)}
                  className="mt-1 w-full min-h-[40px] rounded-sm border border-[#D3CBC0] bg-white px-3 text-sm tabular-nums dark:border-[#3A362E] dark:bg-[#1C1B18]"
                />
                {requestFormErrors.budgetUsd && (
                  <p className="mt-1 text-xs text-[#9E4A3E]">{requestFormErrors.budgetUsd}</p>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="req-desc" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
                Design brief
              </label>
              <textarea
                id="req-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe preferred materials, lighting mood, layout goals, and timeline..."
                className="mt-1 w-full rounded-sm border border-[#D3CBC0] bg-white p-3 text-sm dark:border-[#3A362E] dark:bg-[#1C1B18]"
              />
              {requestFormErrors.description && (
                <p className="mt-1 text-xs text-[#9E4A3E]">{requestFormErrors.description}</p>
              )}
            </div>
            <div className="flex items-center gap-3 sm:col-span-2">
              <button
                type="submit"
                disabled={submittingRequest}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
              >
                {submittingRequest && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingRequestId ? 'Save Changes' : 'Submit Request'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] rounded-sm px-3 text-xs font-medium text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="mt-5">
          {loadingRequests ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#5F5B53]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your requests...
            </div>
          ) : requestsError ? (
            <p className="py-4 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{requestsError}</p>
          ) : requests.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#7D776C] dark:text-[#A6A096]">
              No design requests yet. Submit a brief above to begin collaborating with the studio.
            </p>
          ) : (
            <div className="divide-y divide-[#EFECE6] dark:divide-[#2A2722]">
              {requests.map((req) => (
                <article key={req.requestId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#7D776C] dark:text-[#A6A096]">
                      <span>{STATUS_LABEL[req.projectStatus] ?? req.projectStatus}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{req.roomType.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">${req.budgetUsd.toLocaleString()}</span>
                    </div>
                    <h3 className="mt-1 text-base font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {req.projectTitle}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#5F5B53] dark:text-[#B5AFA5]">
                      {req.description}
                    </p>
                    {req.adminNotes && (
                      <p className="mt-2 rounded-sm border border-[#E0DAD0] bg-[#FAF8F5] px-3 py-2 text-xs text-[#4C473E] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#C8C2B8]">
                        Studio note: {req.adminNotes}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {canCustomerEditDesignRequest(req.projectStatus) && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(req)}
                        aria-label={`Edit ${req.projectTitle}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#D3CBC0] text-[#5F5B53] hover:border-[#8A7152] dark:border-[#3A362E] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canCustomerDeleteDesignRequest(req.projectStatus) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRequest(req.requestId)}
                        aria-label={`Delete ${req.projectTitle}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#D3CBC0] text-[#9E4A3E] hover:border-[#9E4A3E] dark:border-[#3A362E] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
