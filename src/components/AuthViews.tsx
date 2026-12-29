import { useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  validateEmail,
  validatePassword,
  validateRegistrationInput,
  type UserRole,
} from '../lib/authValidation';

const STUDIO_AUTH_IMAGE = '/src/assets/images/hero_living_room_1798446097701.jpg';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

interface AuthShellProps {
  title: string;
  subtitle: string;
  eyebrow: string;
  onBackHome: () => void;
  children: React.ReactNode;
}

function AuthShell({ title, subtitle, eyebrow, onBackHome, children }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-[#F6F4F0] text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]">
      <div className="mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[1.05fr_0.95fr]">
        {/* Architectural visual side */}
        <div className="relative hidden overflow-hidden bg-[#1C1B19] lg:block">
          <img
            src={STUDIO_AUTH_IMAGE}
            alt="Sunlit GRUHABUDDY architectural living room"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#131311]/85 via-[#131311]/30 to-[#131311]/25" />
          <div className="absolute inset-0 flex flex-col justify-between p-10 text-[#F6F4F0]">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex w-fit items-center gap-2 font-display text-2xl font-semibold tracking-[0.06em] cursor-pointer"
            >
              GRUHABUDDY
            </button>
            <div className="max-w-md">
              <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#D8C7AE]">
                Interior Design Studio
              </p>
              <h2 className="mt-2 font-display text-4xl font-medium leading-[1.1] text-balance">
                Thoughtful spaces, secured for every client.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#E7E1D7]/90">
                Save your architectural rooms, request tailored interior consultations, and track design milestones in one private workspace.
              </p>
            </div>
          </div>
        </div>

        {/* Form column */}
        <div className="flex flex-col justify-between px-6 py-8 sm:px-10 lg:px-14">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#5F5B53] transition-colors hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </button>
            <span className="font-display text-lg font-semibold tracking-[0.06em] lg:hidden">
              GRUHABUDDY
            </span>
          </div>

          <div className="mx-auto my-8 w-full max-w-md">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#6A573E] dark:text-[#B59C7A]">
              {eyebrow}
            </p>
            <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight text-balance">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
              {subtitle}
            </p>

            <div className="mt-7">{children}</div>
          </div>

          <p className="text-center text-xs text-[#7D776C] dark:text-[#8E887E]">
            Protected by Firebase Authentication &amp; role-verified Firestore security rules
          </p>
        </div>
      </div>
    </div>
  );
}

interface LoginViewProps {
  notice?: string | null;
  onSuccess: (role: UserRole) => void;
  onNavigateRegister: () => void;
  onNavigateForgot: () => void;
  onBackHome: () => void;
}

export function LoginView({
  notice,
  onSuccess,
  onNavigateRegister,
  onNavigateForgot,
  onBackHome,
}: LoginViewProps) {
  const { loginWithEmail, loginWithGoogle, authBusy, authError, clearAuthError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberSession, setRememberSession] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldError(emailErr);
      return;
    }
    if (!password) {
      setFieldError('Please enter your password.');
      return;
    }
    setFieldError(null);
    const result = await loginWithEmail({ email, password, rememberSession });
    if (result.ok && result.role) {
      onSuccess(result.role);
    }
  };

  const handleGoogle = async () => {
    clearAuthError();
    setFieldError(null);
    const result = await loginWithGoogle(rememberSession);
    if (result.ok && result.role) {
      onSuccess(result.role);
    }
  };

  const displayError = fieldError || authError;

  return (
    <AuthShell
      eyebrow="Client & Studio Access"
      title="Sign in to GruhaBuddy"
      subtitle="Access your personal interior design dashboard, saved room concepts, and active design requests."
      onBackHome={onBackHome}
    >
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-sm border border-[#B59C7A]/50 bg-[#EFECE6] px-4 py-3 text-xs leading-relaxed text-[#4C473E] dark:border-[#6A573E] dark:bg-[#22201C] dark:text-[#D8D1C6]"
        >
          {notice}
        </div>
      )}

      {displayError && (
        <div
          role="alert"
          className="mb-4 rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] px-4 py-3 text-xs leading-relaxed text-[#7A2F25] dark:border-[#C26A5C]/40 dark:bg-[#2B1B18] dark:text-[#F0B7AE]"
        >
          {displayError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
            Email address
          </label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full min-h-[44px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
              required
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Password
            </label>
            <button
              type="button"
              onClick={onNavigateForgot}
              className="text-xs font-medium text-[#6A573E] hover:underline dark:text-[#B59C7A] cursor-pointer"
            >
              Forgot Password?
            </button>
          </div>
          <div className="relative mt-1.5">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full min-h-[44px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-10 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7D776C] hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#4C473E] dark:text-[#B5AFA5]">
          <input
            type="checkbox"
            checked={rememberSession}
            onChange={(e) => setRememberSession(e.target.checked)}
            className="h-4 w-4 rounded-sm border-[#C7BEB0] accent-[#565A42]"
          />
          Remember session on this device
        </label>

        <button
          type="submit"
          disabled={authBusy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-sm font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
        >
          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign In
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-[#7D776C]">
        <span className="h-px flex-1 bg-[#E0DAD0] dark:bg-[#322F29]" />
        <span>or continue with</span>
        <span className="h-px flex-1 bg-[#E0DAD0] dark:bg-[#322F29]" />
      </div>

      <button
        type="button"
        disabled={authBusy}
        onClick={handleGoogle}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-sm border border-[#D3CBC0] bg-white px-5 text-sm font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] hover:bg-[#FAF8F5] disabled:opacity-60 dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9] dark:hover:border-[#B59C7A] cursor-pointer"
      >
        <GoogleIcon />
        Sign in with Google
      </button>

      <p className="mt-6 text-center text-xs text-[#5F5B53] dark:text-[#A6A096]">
        New to GruhaBuddy?{' '}
        <button
          type="button"
          onClick={onNavigateRegister}
          className="font-medium text-[#1C1B19] underline underline-offset-4 hover:text-[#565A42] dark:text-[#F2EFE9] dark:hover:text-[#B59C7A] cursor-pointer"
        >
          Create an account
        </button>
      </p>
    </AuthShell>
  );
}

interface RegisterViewProps {
  onSuccess: (role: UserRole, emailVerificationSent: boolean) => void;
  onNavigateLogin: () => void;
  onBackHome: () => void;
}

export function RegisterView({
  onSuccess,
  onNavigateLogin,
  onBackHome,
}: RegisterViewProps) {
  const { registerWithEmail, loginWithGoogle, authBusy, authError, clearAuthError } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const pwCheck = validatePassword(password);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const validationErrors = validateRegistrationInput({
      fullName,
      email,
      phone,
      password,
      confirmPassword,
      acceptedTerms,
    });
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    const result = await registerWithEmail({ fullName, email, phone, password });
    if (result.ok && result.role) {
      onSuccess(result.role, true);
    }
  };

  const handleGoogle = async () => {
    clearAuthError();
    setErrors({});
    const result = await loginWithGoogle(true);
    if (result.ok && result.role) {
      onSuccess(result.role, false);
    }
  };

  return (
    <AuthShell
      eyebrow="Customer Registration"
      title="Create your account"
      subtitle="Join GruhaBuddy as a client to save designs, submit interior requests, and collaborate with the studio."
      onBackHome={onBackHome}
    >
      {authError && (
        <div
          role="alert"
          className="mb-4 rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] px-4 py-3 text-xs leading-relaxed text-[#7A2F25] dark:border-[#C26A5C]/40 dark:bg-[#2B1B18] dark:text-[#F0B7AE]"
        >
          {authError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
            Full name
          </label>
          <div className="relative mt-1">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ananya Sharma"
              className="w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
              required
            />
          </div>
          {errors.fullName && <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.fullName}</p>}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Email address
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
                required
              />
            </div>
            {errors.email && <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="reg-phone" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Mobile number
            </label>
            <div className="relative mt-1">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
              <input
                id="reg-phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
                required
              />
            </div>
            {errors.phone && <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.phone}</p>}
          </div>
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
            Password
          </label>
          <div className="relative mt-1">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-10 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7D776C] hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {password && (
            <div className="mt-2">
              <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1 rounded-sm ${
                      pwCheck.score >= step
                        ? pwCheck.score === 4
                          ? 'bg-[#565A42]'
                          : 'bg-[#B59C7A]'
                        : 'bg-[#E0DAD0] dark:bg-[#322F29]'
                    }`}
                  />
                ))}
              </div>
              {pwCheck.errors.length > 0 && (
                <p className="mt-1 text-[11px] text-[#7D776C] dark:text-[#A6A096]">
                  Required: {pwCheck.errors.join(' · ')}
                </p>
              )}
            </div>
          )}
          {errors.password && <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.password}</p>}
        </div>

        <div>
          <label htmlFor="reg-confirm" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
            Confirm password
          </label>
          <div className="relative mt-1">
            <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
            <input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full min-h-[42px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
              required
            />
          </div>
          {errors.confirmPassword && (
            <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.confirmPassword}</p>
          )}
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[#4C473E] dark:text-[#B5AFA5]">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded-sm border-[#C7BEB0] accent-[#565A42]"
            />
            <span>
              I accept the Terms and Conditions and understand that new accounts are created with the Customer role.
            </span>
          </label>
          {errors.acceptedTerms && (
            <p className="mt-1 text-xs text-[#9E4A3E] dark:text-[#F0B7AE]">{errors.acceptedTerms}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={authBusy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-sm font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
        >
          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
          Create Account
        </button>
      </form>

      <div className="my-4 flex items-center gap-3 text-xs text-[#7D776C]">
        <span className="h-px flex-1 bg-[#E0DAD0] dark:bg-[#322F29]" />
        <span>or register with</span>
        <span className="h-px flex-1 bg-[#E0DAD0] dark:bg-[#322F29]" />
      </div>

      <button
        type="button"
        disabled={authBusy}
        onClick={handleGoogle}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-sm border border-[#D3CBC0] bg-white px-5 text-sm font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] hover:bg-[#FAF8F5] disabled:opacity-60 dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9] cursor-pointer"
      >
        <GoogleIcon />
        Continue with Google
      </button>

      <p className="mt-5 text-center text-xs text-[#5F5B53] dark:text-[#A6A096]">
        Already have an account?{' '}
        <button
          type="button"
          onClick={onNavigateLogin}
          className="font-medium text-[#1C1B19] underline underline-offset-4 hover:text-[#565A42] dark:text-[#F2EFE9] dark:hover:text-[#B59C7A] cursor-pointer"
        >
          Sign in
        </button>
      </p>
    </AuthShell>
  );
}

interface ForgotPasswordViewProps {
  onNavigateLogin: () => void;
  onBackHome: () => void;
}

export function ForgotPasswordView({ onNavigateLogin, onBackHome }: ForgotPasswordViewProps) {
  const { sendPasswordReset, authBusy, authError, clearAuthError } = useAuth();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const err = validateEmail(email);
    if (err) {
      setFieldError(err);
      return;
    }
    setFieldError(null);
    const result = await sendPasswordReset(email);
    if (result.ok) setSent(true);
  };

  return (
    <AuthShell
      eyebrow="Account Recovery"
      title="Reset your password"
      subtitle="Enter the email address associated with your GruhaBuddy account and we will send a secure reset link."
      onBackHome={onBackHome}
    >
      {sent ? (
        <div className="rounded-sm border border-[#565A42]/40 bg-[#EFECE6] p-5 dark:border-[#B59C7A]/40 dark:bg-[#22201C]">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#565A42] dark:text-[#B59C7A]" />
            <div>
              <h2 className="font-display text-xl font-medium">Reset link sent</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4C473E] dark:text-[#C8C2B8]">
                If an account exists for <span className="font-medium">{email}</span>, a password reset link is on its way. Check your inbox and spam folder.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateLogin}
            className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-sm bg-[#1C1B19] px-5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
          >
            Return to Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {(fieldError || authError) && (
            <div
              role="alert"
              className="rounded-sm border border-[#9E4A3E]/40 bg-[#FBECE9] px-4 py-3 text-xs leading-relaxed text-[#7A2F25] dark:border-[#C26A5C]/40 dark:bg-[#2B1B18] dark:text-[#F0B7AE]"
            >
              {fieldError || authError}
            </div>
          )}

          <div>
            <label htmlFor="reset-email" className="block text-xs font-medium text-[#4C473E] dark:text-[#C8C2B8]">
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D776C]" />
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[44px] rounded-sm border border-[#D3CBC0] bg-white pl-10 pr-3 text-sm text-[#1C1B19] placeholder:text-[#9A9387] focus:border-[#565A42] focus:outline-none dark:border-[#3A362E] dark:bg-[#1C1B18] dark:text-[#F2EFE9]"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-5 text-sm font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-60 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
          >
            {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            Send Reset Link
          </button>

          <p className="pt-2 text-center text-xs text-[#5F5B53] dark:text-[#A6A096]">
            Remembered your password?{' '}
            <button
              type="button"
              onClick={onNavigateLogin}
              className="font-medium text-[#1C1B19] underline underline-offset-4 hover:text-[#565A42] dark:text-[#F2EFE9] cursor-pointer"
            >
              Back to Sign In
            </button>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
