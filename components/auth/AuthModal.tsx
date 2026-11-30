"use client";

import Link from "next/link";
import {
  ArrowRight,
  Download,
  LayoutDashboard,
  LogOut,
  Mail,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { BrandMark } from "@/components/brand/Wordmark";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { isValidEmail, SUPER_ADMIN_EMAIL } from "@/lib/auth";
import { getStrings } from "@/lib/i18n";
import { useFleetStore } from "@/store/useFleetStore";

const QUICK_GOOGLE_ACCOUNTS: ReadonlyArray<{ email: string; name: string; tag: string }> = [
  { email: "abebe.bikila@gmail.com", name: "Abebe Bikila", tag: "Rider" },
  { email: SUPER_ADMIN_EMAIL, name: "Kanzedin Akmel", tag: "Super Admin" },
];

function GoogleLogoSvg() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.27A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.55.38-2.27V6.62H1.28A12 12 0 0 0 0 12c0 1.93.46 3.76 1.28 5.38l3.99-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.28 6.62l3.99 3.11c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

/**
 * Global Liquid Glass Email + Google OAuth modal.
 * Triggers cleanly on ride orders when unauthenticated and surfaces
 * exclusive Super Admin controls when signed in as `kanzedinakmel0@gmail.com`.
 */
export function AuthModal() {
  const locale = useFleetStore((s) => s.locale);
  const authUser = useFleetStore((s) => s.authUser);
  const authModalOpen = useFleetStore((s) => s.authModalOpen);
  const pendingRideOrderAfterAuth = useFleetStore((s) => s.pendingRideOrderAfterAuth);
  const closeAuthModal = useFleetStore((s) => s.closeAuthModal);
  const signInWithEmail = useFleetStore((s) => s.signInWithEmail);
  const signInWithGoogle = useFleetStore((s) => s.signInWithGoogle);
  const signOut = useFleetStore((s) => s.signOut);
  const setAdminModalOpen = useFleetStore((s) => s.setAdminModalOpen);

  const { canPrompt, isInstalled, triggerInstall } = usePwaInstall();

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [googleStepOpen, setGoogleStepOpen] = useState(false);
  const [googleCustomEmail, setGoogleCustomEmail] = useState("");
  const [verifyingProvider, setVerifyingProvider] = useState(false);
  const [installHintVisible, setInstallHintVisible] = useState(false);

  if (!authModalOpen) return null;

  const s = getStrings(locale);

  const handleClose = () => {
    setErrorMsg("");
    setGoogleStepOpen(false);
    setVerifyingProvider(false);
    closeAuthModal();
  };

  const completeGoogleOAuth = (targetEmail: string, targetName?: string) => {
    if (!isValidEmail(targetEmail)) {
      setErrorMsg(s.invalidEmail);
      return;
    }
    setErrorMsg("");
    setVerifyingProvider(true);
    window.setTimeout(() => {
      signInWithGoogle(targetEmail, targetName);
      setVerifyingProvider(false);
      setGoogleStepOpen(false);
    }, 280);
  };

  const handleEmailSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setErrorMsg(s.invalidEmail);
      return;
    }
    setErrorMsg("");
    signInWithEmail(email, name);
  };

  const handleCustomGoogleSubmit = (event: FormEvent) => {
    event.preventDefault();
    completeGoogleOAuth(googleCustomEmail);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={authUser ? s.account : s.signIn}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
    >
      <div className="liquid-glass-strong w-full max-w-[400px] animate-sheet-in rounded-3xl p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={28} />
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-semibold text-ink">
                {authUser ? authUser.name : "CarGo"}
              </h2>
              <p className="truncate text-[12px] text-muted">
                {authUser
                  ? authUser.email
                  : pendingRideOrderAfterAuth
                    ? s.signInToOrder
                    : s.signInBenefit}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close sign in dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-black/5 hover:text-ink"
          >
            <Icon icon={X} size={16} />
          </button>
        </div>

        {authUser ? (
          /* Signed-in Account Sheet */
          <div className="space-y-3 border-t border-black/10 pt-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/60 bg-white/60 p-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-[13px] font-semibold text-white">
                  {authUser.initials}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold text-ink">
                      {authUser.name}
                    </span>
                    {authUser.role === "super_admin" && (
                      <Badge tone="live">{s.superAdmin}</Badge>
                    )}
                  </div>
                  <p className="truncate text-[12px] text-muted">{authUser.email}</p>
                </div>
              </div>
              <Badge>{authUser.provider === "google" ? "Google" : "Email"}</Badge>
            </div>

            {authUser.role === "super_admin" && (
              <div className="space-y-2 rounded-2xl border border-live/30 bg-live-soft/80 p-3">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-live">
                  <Icon icon={ShieldCheck} size={15} />
                  <span>{s.superAdmin} Controls</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="live"
                    size="sm"
                    leadingIcon={ShieldCheck}
                    onClick={() => {
                      handleClose();
                      setAdminModalOpen(true);
                    }}
                  >
                    {s.adminConsole}
                  </Button>
                  <Link
                    href="/dispatch"
                    onClick={handleClose}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-white/80 px-3 text-[13px] font-medium text-ink hover:bg-white"
                  >
                    <Icon icon={LayoutDashboard} size={14} />
                    <span className="truncate">Dispatch</span>
                  </Link>
                </div>
              </div>
            )}

            {!isInstalled && (
              <div className="space-y-1.5">
                <Button
                  variant="secondary"
                  block
                  leadingIcon={Download}
                  onClick={async () => {
                    if (canPrompt) {
                      await triggerInstall();
                    } else {
                      setInstallHintVisible((prev) => !prev);
                    }
                  }}
                >
                  {s.installAppTitle}
                </Button>
                {installHintVisible && !canPrompt && (
                  <p className="text-center text-[11px] text-muted">{s.iosInstallHint}</p>
                )}
              </div>
            )}

            <Button variant="danger" block leadingIcon={LogOut} onClick={signOut}>
              {s.signOut}
            </Button>
          </div>
        ) : googleStepOpen ? (
          /* Google OAuth Account Chooser Flow */
          <div className="space-y-2.5 border-t border-black/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GoogleLogoSvg />
                <span className="text-[13px] font-semibold text-ink">
                  {s.chooseGoogleAccount}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGoogleStepOpen(false);
                  setErrorMsg("");
                }}
                className="text-[12px] font-medium text-muted hover:text-ink"
              >
                Back
              </button>
            </div>

            <div className="space-y-1.5">
              {QUICK_GOOGLE_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={verifyingProvider}
                  onClick={() => completeGoogleOAuth(acct.email, acct.name)}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/70 bg-white/70 px-3 py-2.5 text-left transition-colors hover:bg-white disabled:opacity-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
                      {acct.name
                        .split(" ")
                        .map((p) => p[0])
                        .join("")}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-ink">{acct.name}</p>
                      <p className="truncate text-[11px] text-muted">{acct.email}</p>
                    </div>
                  </div>
                  <Badge tone={acct.tag === "Super Admin" ? "live" : "neutral"}>
                    {acct.tag}
                  </Badge>
                </button>
              ))}
            </div>

            <form onSubmit={handleCustomGoogleSubmit} className="space-y-2 pt-1">
              <input
                type="email"
                value={googleCustomEmail}
                onChange={(e) => setGoogleCustomEmail(e.target.value)}
                placeholder={s.googleEmailHint}
                aria-label={s.useAnotherGoogle}
                className="h-10 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              {errorMsg && <p className="text-[12px] font-medium text-danger">{errorMsg}</p>}
              <Button
                type="submit"
                variant="primary"
                block
                loading={verifyingProvider}
                trailingIcon={ArrowRight}
              >
                {s.useAnotherGoogle}
              </Button>
            </form>
          </div>
        ) : (
          /* Email Login + Google OAuth Entry Flow */
          <div className="space-y-3 border-t border-black/10 pt-3">
            <button
              type="button"
              onClick={() => {
                setErrorMsg("");
                setGoogleStepOpen(true);
              }}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-2xl border border-black/10 bg-white px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface"
            >
              <GoogleLogoSvg />
              <span>{s.continueWithGoogle}</span>
            </button>

            <div className="flex items-center gap-2.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <span className="h-px flex-1 bg-black/10" />
              <span>or</span>
              <span className="h-px flex-1 bg-black/10" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-2">
              <div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={s.emailLabel}
                  aria-label={s.emailLabel}
                  className="h-10 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={s.nameOptionalLabel}
                  aria-label={s.nameOptionalLabel}
                  className="h-10 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                />
              </div>
              {errorMsg && <p className="text-[12px] font-medium text-danger">{errorMsg}</p>}
              <Button type="submit" block size="lg" leadingIcon={Mail}>
                {s.continueWithEmail}
              </Button>
            </form>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
              <Icon icon={UserCheck} size={12} />
              <span>Instant email sign-in</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
