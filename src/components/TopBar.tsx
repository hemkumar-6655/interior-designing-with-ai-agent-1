import { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, Shield, User, X } from 'lucide-react';

export type AppSection =
  | 'landing'
  | 'dashboard'
  | 'studio'
  | 'templates'
  | 'library'
  | 'projects'
  | 'profile'
  | 'plan'
  | 'scan'
  | 'photo'
  | 'moodboard'
  | 'preferences'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'admin';

interface TopBarProps {
  activeSection: AppSection;
  profileName?: string;
  profileEmail?: string;
  profileAvatarUrl?: string;
  isAuthenticated?: boolean;
  isAdmin?: boolean;
  userRoleLabel?: 'CUSTOMER' | 'ADMIN';
  onNavigate: (section: AppSection) => void;
  onNewProject: () => void;
  onLogout?: () => void;
}

const NAV_ITEMS: { id: AppSection; label: string }[] = [
  { id: 'landing', label: 'Home' },
  { id: 'studio', label: 'Studio' },
  { id: 'photo', label: 'Photo to 3D' },
  { id: 'moodboard', label: 'Moodboard' },
  { id: 'templates', label: 'Templates' },
  { id: 'library', label: 'Library' },
  { id: 'projects', label: 'Projects' },
  { id: 'plan', label: 'Plan' },
];

function getInitials(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TopBar({
  activeSection,
  profileName,
  profileEmail,
  profileAvatarUrl,
  isAuthenticated = false,
  isAdmin = false,
  userRoleLabel,
  onNavigate,
  onNewProject,
  onLogout,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const handleNav = (id: AppSection) => {
    setMobileOpen(false);
    setMenuOpen(false);
    onNavigate(id);
  };

  const initials = getInitials(profileName);
  const profileActive = activeSection === 'profile' || activeSection === 'admin';

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#E0DAD0] bg-[#F6F4F0]/95 dark:border-[#322F29] dark:bg-[#131311]/95">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-8 lg:gap-6">
        {/* Zone 1: Persistent wordmark returning to the main landing page */}
        <button
          type="button"
          onClick={() => handleNav('landing')}
          title="Return to GRUHABUDDY Home"
          aria-label="GRUHABUDDY — Return to Home"
          className="font-display text-2xl font-semibold tracking-[0.06em] text-[#1C1B19] dark:text-[#F2EFE9] whitespace-nowrap shrink-0 cursor-pointer"
        >
          GRUHABUDDY
        </button>

        {/* Zone 2: Concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-4 lg:gap-6 text-sm font-medium text-[#5F5B53] dark:text-[#A6A096]"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#1C1B19] dark:text-[#F2EFE9]'
                    : 'hover:text-[#1C1B19] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-px bg-[#565A42] dark:bg-[#B59C7A]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action + Auth/Profile dropdown (+ mobile menu toggle) */}
        <div className="flex items-center gap-2.5 shrink-0">
          {!isAuthenticated ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('login')}
                className="hidden sm:inline-flex items-center justify-center rounded-sm border border-[#D3CBC0] px-3.5 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] dark:border-[#3A362E] dark:text-[#F2EFE9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => handleNav('register')}
                className="hidden lg:inline-flex items-center justify-center rounded-sm bg-[#1C1B19] px-3.5 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Register
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onNewProject}
              className="hidden sm:inline-flex items-center justify-center rounded-sm bg-[#1C1B19] px-4 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Project
            </button>
          )}

          {isAuthenticated && (
            <div ref={menuRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                title={profileName ? `${profileName} — Account menu` : 'Account menu'}
                aria-label="Open account menu"
                aria-expanded={menuOpen}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border transition-colors cursor-pointer ${
                  profileActive
                    ? 'border-[#565A42] ring-2 ring-[#565A42]/25 dark:border-[#B59C7A] dark:ring-[#B59C7A]/30'
                    : 'border-[#D8D1C6] bg-[#EFECE6] text-[#1C1B19] hover:border-[#8A7152] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#F2EFE9] dark:hover:border-[#B59C7A]'
                }`}
              >
                {profileAvatarUrl ? (
                  <img
                    src={profileAvatarUrl}
                    alt={profileName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : initials ? (
                  <span className="font-display text-sm font-semibold leading-none">{initials}</span>
                ) : (
                  <User className="h-4 w-4" />
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-sm border border-[#E0DAD0] bg-[#FAF8F5] py-2 shadow-lg dark:border-[#322F29] dark:bg-[#191815]"
                >
                  <div className="border-b border-[#EFECE6] px-4 py-2.5 dark:border-[#2A2722]">
                    <p className="truncate text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {profileName || 'Member'}
                    </p>
                    {profileEmail && (
                      <p className="truncate text-xs text-[#7D776C] dark:text-[#A6A096]">
                        {profileEmail}
                      </p>
                    )}
                    {userRoleLabel && (
                      <p className="mt-1 text-[11px] font-medium text-[#6A573E] dark:text-[#B59C7A]">
                        {userRoleLabel}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('profile')}
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    <User className="h-3.5 w-3.5" />
                    My Dashboard &amp; Requests
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav('admin')}
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-[#565A42] hover:bg-[#EFECE6] dark:text-[#B59C7A] dark:hover:bg-[#24221E] cursor-pointer"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      Admin Dashboard
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('preferences')}
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    Preferences
                  </button>
                  {onLogout && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="mt-1 flex w-full items-center gap-2 border-t border-[#EFECE6] px-4 py-2.5 text-left text-xs font-medium text-[#9E4A3E] hover:bg-[#EFECE6] dark:border-[#2A2722] dark:text-[#F0B7AE] dark:hover:bg-[#24221E] cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-[#1C1B19] dark:text-[#F2EFE9] md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="border-b border-[#E0DAD0] bg-[#F6F4F0] px-5 py-4 dark:border-[#322F29] dark:bg-[#131311] md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`min-h-[44px] rounded-sm px-3 text-left text-sm font-medium transition-colors ${
                  activeSection === item.id
                    ? 'bg-[#EFECE6] text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav('profile')}
              className={`min-h-[44px] rounded-sm px-3 text-left text-sm font-medium transition-colors ${
                activeSection === 'profile'
                  ? 'bg-[#EFECE6] text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                  : 'text-[#5F5B53] dark:text-[#A6A096]'
              }`}
            >
              My Profile
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNav('admin')}
                className={`min-h-[44px] rounded-sm px-3 text-left text-sm font-medium transition-colors ${
                  activeSection === 'admin'
                    ? 'bg-[#EFECE6] text-[#565A42] dark:bg-[#24221E] dark:text-[#B59C7A]'
                    : 'text-[#565A42] dark:text-[#B59C7A]'
                }`}
              >
                Admin Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => handleNav('preferences')}
              className={`min-h-[44px] rounded-sm px-3 text-left text-sm font-medium transition-colors ${
                activeSection === 'preferences'
                  ? 'bg-[#EFECE6] text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                  : 'text-[#5F5B53] dark:text-[#A6A096]'
              }`}
            >
              Preferences
            </button>
            {!isAuthenticated ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleNav('login')}
                  className="min-h-[44px] rounded-sm border border-[#D3CBC0] px-4 text-sm font-medium text-[#1C1B19] dark:border-[#3A362E] dark:text-[#F2EFE9]"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('register')}
                  className="min-h-[44px] rounded-sm bg-[#1C1B19] px-4 text-sm font-medium text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]"
                >
                  Register
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onNewProject();
                  }}
                  className="mt-2 min-h-[44px] rounded-sm bg-[#1C1B19] px-4 text-sm font-medium text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]"
                >
                  New Project
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onLogout();
                    }}
                    className="min-h-[44px] rounded-sm px-3 text-left text-sm font-medium text-[#9E4A3E] dark:text-[#F0B7AE]"
                  >
                    Sign Out
                  </button>
                )}
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

