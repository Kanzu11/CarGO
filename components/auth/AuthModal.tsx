"use client";

import Link from "next/link";
import {
  ArrowRight,
  Car,
  CarFront,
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
import { Vehicle3dPreview } from "@/components/rider/Vehicle3dPreview";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import {
  DEFAULT_VEHICLE_COLOR,
  formatVehicleLabel,
  isSuperAdminEmail,
  isValidEmail,
  loadRegisteredAccount,
  normalizePlate,
  SUPER_ADMIN_EMAIL,
  validateDriverSignup,
  VEHICLE_COLOR_PRESETS,
  VEHICLE_MODEL_PRESETS,
  type AuthProvider,
  type DriverVehicleProfile,
  type SignupRole,
} from "@/lib/auth";
import { cn } from "@/lib/cn";
import { getStrings, localizeTier } from "@/lib/i18n";
import { TIER_ORDER } from "@/lib/tiers";
import { useFleetStore } from "@/store/useFleetStore";
import type { Tier } from "@/types/fleet";

interface QuickGoogleAccount {
  email: string;
  name: string;
  tag: string;
  role?: SignupRole;
  phone?: string;
  presetVehicle?: DriverVehicleProfile;
}

const QUICK_GOOGLE_ACCOUNTS: ReadonlyArray<QuickGoogleAccount> = [
  { email: "abebe.bikila@gmail.com", name: "Abebe Bikila", tag: "Rider", role: "rider" },
  {
    email: "dawit.corolla@gmail.com",
    name: "Dawit Mekonnen",
    tag: "Driver",
    role: "driver",
    phone: "0911482109",
    presetVehicle: {
      tier: "economy",
      model: "Toyota Corolla",
      year: 2018,
      color: "Blue & White",
      plate: "3-A 48210",
      licenseNumber: "AA-DL-90421",
    },
  },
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
 * Global Liquid Glass Email + Google OAuth modal supporting separate Rider vs Driver
 * authentication, Driver vehicle registration, and exclusive Super Admin access.
 */
export function AuthModal() {
  const locale = useFleetStore((s) => s.locale);
  const authUser = useFleetStore((s) => s.authUser);
  const mode = useFleetStore((s) => s.mode);
  const setMode = useFleetStore((s) => s.setMode);
  const authModalOpen = useFleetStore((s) => s.authModalOpen);
  const pendingRideOrderAfterAuth = useFleetStore((s) => s.pendingRideOrderAfterAuth);
  const closeAuthModal = useFleetStore((s) => s.closeAuthModal);
  const signInWithEmail = useFleetStore((s) => s.signInWithEmail);
  const signInWithGoogle = useFleetStore((s) => s.signInWithGoogle);
  const signOut = useFleetStore((s) => s.signOut);
  const setAdminModalOpen = useFleetStore((s) => s.setAdminModalOpen);

  const { canPrompt, isInstalled, triggerInstall } = usePwaInstall();

  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [selectedRole, setSelectedRole] = useState<SignupRole>("rider");
  const [driverStep, setDriverStep] = useState<"account" | "vehicle">("account");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [googleStepOpen, setGoogleStepOpen] = useState(false);
  const [googleCustomEmail, setGoogleCustomEmail] = useState("");
  const [verifyingProvider, setVerifyingProvider] = useState(false);
  const [installHintVisible, setInstallHintVisible] = useState(false);

  // Pending identity carried into Step 2 (vehicle registration) for drivers
  const [pendingProvider, setPendingProvider] = useState<AuthProvider>("email");
  const [pendingEmail, setPendingEmail] = useState("");
  const [pendingName, setPendingName] = useState("");

  // Driver vehicle details
  const [vehicleTier, setVehicleTier] = useState<Tier>("economy");
  const [vehicleModel, setVehicleModel] = useState(VEHICLE_MODEL_PRESETS.economy[0]!);
  const [vehicleYear, setVehicleYear] = useState("2018");
  const [vehicleColor, setVehicleColor] = useState(DEFAULT_VEHICLE_COLOR.economy);
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");

  if (!authModalOpen) return null;

  const s = getStrings(locale);
  const activeRole: SignupRole = pendingRideOrderAfterAuth ? "rider" : selectedRole;

  const resetTransientSteps = () => {
    setErrorMsg("");
    setGoogleStepOpen(false);
    setDriverStep("account");
    setVerifyingProvider(false);
  };

  const handleClose = () => {
    resetTransientSteps();
    closeAuthModal();
  };

  const handleTierSelect = (tier: Tier) => {
    setVehicleTier(tier);
    setVehicleModel(VEHICLE_MODEL_PRESETS[tier][0]!);
    setVehicleColor(DEFAULT_VEHICLE_COLOR[tier]);
  };

  const beginVehicleStep = (
    provider: AuthProvider,
    targetEmail: string,
    targetName?: string,
    prefill?: DriverVehicleProfile,
    prefillPhone?: string,
  ) => {
    setPendingProvider(provider);
    setPendingEmail(targetEmail.trim().toLowerCase());
    setPendingName(targetName?.trim() || "");
    if (prefill) {
      setVehicleTier(prefill.tier);
      setVehicleModel(prefill.model);
      setVehicleYear(String(prefill.year));
      setVehicleColor(prefill.color);
      setVehiclePlate(prefill.plate);
      setLicenseNumber(prefill.licenseNumber);
    }
    if (prefillPhone) {
      setPhone(prefillPhone);
    }
    setErrorMsg("");
    setGoogleStepOpen(false);
    setDriverStep("vehicle");
  };

  const completeIdentityStep = (
    provider: AuthProvider,
    rawEmail: string,
    rawName?: string,
    quickDriver?: QuickGoogleAccount,
  ) => {
    if (!isValidEmail(rawEmail)) {
      setErrorMsg(s.invalidEmail);
      return;
    }
    const cleanEmail = rawEmail.trim().toLowerCase();

    // Super Admin signs straight into full controls
    if (isSuperAdminEmail(cleanEmail)) {
      resetTransientSteps();
      if (provider === "google") {
        signInWithGoogle(cleanEmail, rawName);
      } else {
        signInWithEmail(cleanEmail, rawName);
      }
      return;
    }

    const stored = loadRegisteredAccount(cleanEmail);
    const targetRole: SignupRole = quickDriver?.role ?? activeRole;

    if (targetRole === "driver") {
      // Returning driver on "Sign in" signs straight in with their saved vehicle
      if (authTab === "signin" && stored?.role === "driver" && stored.vehicle) {
        resetTransientSteps();
        if (provider === "google") {
          signInWithGoogle(cleanEmail, rawName || stored.name);
        } else {
          signInWithEmail(cleanEmail, rawName || stored.name);
        }
        return;
      }
      // Quick Google driver demo on "Sign in" logs straight in with their preset Corolla
      if (authTab === "signin" && quickDriver?.presetVehicle) {
        resetTransientSteps();
        signInWithGoogle(cleanEmail, rawName, {
          role: "driver",
          phone: quickDriver.phone,
          vehicle: quickDriver.presetVehicle,
        });
        return;
      }
      // New driver signup (or driver without a stored vehicle) enters car registration info
      beginVehicleStep(
        provider,
        cleanEmail,
        rawName || stored?.name,
        quickDriver?.presetVehicle ?? stored?.vehicle,
        quickDriver?.phone ?? stored?.phone,
      );
      return;
    }

    // Returning driver using Sign in restores driver mode even if Rider tab was left selected
    if (authTab === "signin" && stored?.role === "driver" && stored.vehicle && !pendingRideOrderAfterAuth) {
      resetTransientSteps();
      if (provider === "google") {
        signInWithGoogle(cleanEmail, rawName || stored.name);
      } else {
        signInWithEmail(cleanEmail, rawName || stored.name);
      }
      return;
    }

    // Rider flow
    if (authTab === "signup" && phone.trim() && !validatePhoneOptional(phone)) {
      setErrorMsg(s.invalidPhone);
      return;
    }
    resetTransientSteps();
    const signupOpts = {
      role: "rider" as const,
      phone: phone.trim() || undefined,
    };
    if (provider === "google") {
      signInWithGoogle(cleanEmail, rawName, signupOpts);
    } else {
      signInWithEmail(cleanEmail, rawName, signupOpts);
    }
  };

  const completeGoogleOAuth = (
    targetEmail: string,
    targetName?: string,
    quickAccount?: QuickGoogleAccount,
  ) => {
    if (!isValidEmail(targetEmail)) {
      setErrorMsg(s.invalidEmail);
      return;
    }
    setErrorMsg("");
    setVerifyingProvider(true);
    window.setTimeout(() => {
      setVerifyingProvider(false);
      completeIdentityStep("google", targetEmail, targetName, quickAccount);
    }, 220);
  };

  const handleEmailSubmit = (event: FormEvent) => {
    event.preventDefault();
    completeIdentityStep("email", email, name);
  };

  const handleCustomGoogleSubmit = (event: FormEvent) => {
    event.preventDefault();
    completeGoogleOAuth(googleCustomEmail);
  };

  const handleDriverVehicleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const yearNum = Number.parseInt(vehicleYear, 10);
    const vehicleProfile: DriverVehicleProfile = {
      tier: vehicleTier,
      model: vehicleModel.trim(),
      year: yearNum,
      color: vehicleColor,
      plate: normalizePlate(vehiclePlate),
      licenseNumber: licenseNumber.trim().toUpperCase(),
    };
    const err = validateDriverSignup(vehicleProfile, phone);
    if (err) {
      const errMap = {
        model: s.invalidVehicleModel,
        year: s.invalidVehicleYear,
        plate: s.invalidPlate,
        license: s.invalidLicense,
        phone: s.invalidPhone,
      } as const;
      setErrorMsg(errMap[err]);
      return;
    }

    const opts = {
      role: "driver" as const,
      phone: phone.trim(),
      vehicle: vehicleProfile,
    };
    resetTransientSteps();
    if (pendingProvider === "google") {
      signInWithGoogle(pendingEmail, pendingName, opts);
    } else {
      signInWithEmail(pendingEmail, pendingName, opts);
    }
  };

  const modelPresets = VEHICLE_MODEL_PRESETS[vehicleTier];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={authUser ? s.account : s.signIn}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
    >
      <div className="liquid-glass-strong max-h-[88dvh] w-full max-w-[420px] scroll-y animate-sheet-in rounded-3xl p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={28} />
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-semibold text-ink">
                {authUser
                  ? authUser.name
                  : driverStep === "vehicle"
                    ? s.vehicleInfoTitle
                    : "CarGo"}
              </h2>
              <p className="truncate text-[12px] text-muted">
                {authUser
                  ? authUser.email
                  : driverStep === "vehicle"
                    ? s.vehicleInfoDesc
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
                    <Badge tone={authUser.role !== "rider" ? "live" : "neutral"}>
                      {authUser.role === "super_admin"
                        ? s.superAdmin
                        : authUser.role === "driver"
                          ? s.driver
                          : s.rider}
                    </Badge>
                  </div>
                  <p className="truncate text-[12px] text-muted">{authUser.email}</p>
                </div>
              </div>
              <Badge>{authUser.provider === "google" ? "Google" : "Email"}</Badge>
            </div>

            {authUser.role === "driver" && authUser.vehicle && (
              <div className="flex items-center gap-3 rounded-2xl border border-white/60 bg-white/65 p-3">
                <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white/80 p-0.5">
                  <Vehicle3dPreview tier={authUser.vehicle.tier} selected />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      {s.myVehicle}
                    </span>
                    <Badge mono>{authUser.vehicle.plate}</Badge>
                  </div>
                  <p className="truncate text-[13px] font-semibold text-ink">
                    {formatVehicleLabel(authUser.vehicle)}
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    {authUser.vehicle.licenseNumber}
                    {authUser.phone ? ` · ${authUser.phone}` : ""}
                  </p>
                </div>
              </div>
            )}

            {authUser.role === "super_admin" && (
              <div className="space-y-2.5 rounded-2xl border border-live/30 bg-live-soft/80 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-live">
                    <Icon icon={ShieldCheck} size={15} />
                    <span>{s.superAdmin}</span>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-white/75 p-0.5">
                    {(["rider", "driver"] as const).map((targetMode) => (
                      <button
                        key={targetMode}
                        type="button"
                        onClick={() => setMode(targetMode)}
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors",
                          mode === targetMode ? "bg-brand text-white" : "text-muted hover:text-ink",
                        )}
                      >
                        {targetMode === "rider" ? s.rider : s.driver}
                      </button>
                    ))}
                  </div>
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
        ) : driverStep === "vehicle" ? (
          /* Driver Step 2: Vehicle Registration */
          <form onSubmit={handleDriverVehicleSubmit} className="space-y-3 border-t border-black/10 pt-3">
            {/* Live 3D Ethiopian car preview + tier selector */}
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/70 bg-white/65 p-2.5">
              <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white p-1">
                <Vehicle3dPreview tier={vehicleTier} selected />
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                {TIER_ORDER.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => handleTierSelect(tier)}
                    className={cn(
                      "h-7 truncate rounded-lg px-2 text-[11px] font-semibold transition-colors",
                      vehicleTier === tier
                        ? "bg-brand text-white"
                        : "border border-black/10 bg-white/80 text-ink hover:bg-white",
                    )}
                  >
                    {localizeTier(tier, locale).name}
                  </button>
                ))}
              </div>
            </div>

            {/* Make & model + quick Ethiopian street model chips */}
            <div className="space-y-1.5">
              <input
                type="text"
                required
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                placeholder={s.vehicleModelLabel}
                aria-label={s.vehicleModelLabel}
                className="h-9 w-full rounded-xl border border-black/10 bg-white/85 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {modelPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVehicleModel(preset)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      vehicleModel === preset
                        ? "border-brand bg-brand text-white"
                        : "border-black/10 bg-white/75 text-ink hover:bg-white",
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Year & Color */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={1985}
                max={new Date().getFullYear() + 1}
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
                placeholder={s.vehicleYearLabel}
                aria-label={s.vehicleYearLabel}
                className="num h-9 w-full rounded-xl border border-black/10 bg-white/85 px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
              />
              <select
                value={vehicleColor}
                onChange={(e) => setVehicleColor(e.target.value)}
                aria-label={s.vehicleColorLabel}
                className="h-9 w-full rounded-xl border border-black/10 bg-white/85 px-2.5 text-[13px] text-ink focus:border-brand focus:outline-none"
              >
                {VEHICLE_COLOR_PRESETS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Plate & Driver's license */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder={s.plateLabel}
                aria-label={s.plateLabel}
                className="h-9 w-full rounded-xl border border-black/10 bg-white/85 px-3 font-mono text-[12px] uppercase text-ink placeholder:font-sans placeholder:normal-case placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <input
                type="text"
                required
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder={s.licenseLabel}
                aria-label={s.licenseLabel}
                className="h-9 w-full rounded-xl border border-black/10 bg-white/85 px-3 font-mono text-[12px] uppercase text-ink placeholder:font-sans placeholder:normal-case placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </div>

            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={s.phoneLabel}
              aria-label={s.phoneLabel}
              className="h-9 w-full rounded-xl border border-black/10 bg-white/85 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
            />

            {errorMsg && <p className="text-[12px] font-medium text-danger">{errorMsg}</p>}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setErrorMsg("");
                  setDriverStep("account");
                }}
              >
                {s.backLabel}
              </Button>
              <Button
                type="submit"
                variant="live"
                className="flex-1"
                trailingIcon={ArrowRight}
              >
                {s.finishDriverSignup}
              </Button>
            </div>
          </form>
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
                {s.backLabel}
              </button>
            </div>

            <div className="space-y-1.5">
              {QUICK_GOOGLE_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={verifyingProvider}
                  onClick={() => completeGoogleOAuth(acct.email, acct.name, acct)}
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
                  <Badge tone={acct.tag === "Super Admin" || acct.tag === "Driver" ? "live" : "neutral"}>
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
          /* Entry Step: Sign In / Create Account Tabs + Rider vs Driver Role Cards + Email/Google */
          <div className="space-y-2.5 border-t border-black/10 pt-3">
            {/* Auth mode pill toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 p-1">
              {(["signin", "signup"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setAuthTab(tab);
                    setErrorMsg("");
                  }}
                  className={cn(
                    "h-8 rounded-lg text-[12px] font-semibold transition-colors",
                    authTab === tab ? "bg-white text-ink shadow-xs" : "text-muted hover:text-ink",
                  )}
                >
                  {tab === "signin" ? s.signInTab : s.createAccountTab}
                </button>
              ))}
            </div>

            {/* Separate Rider vs Driver account type selector */}
            {!pendingRideOrderAfterAuth && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {s.joinAsTitle}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole("rider");
                      setErrorMsg("");
                    }}
                    className={cn(
                      "flex flex-col items-start gap-0.5 rounded-2xl border p-2.5 text-left transition-all",
                      activeRole === "rider"
                        ? "border-brand bg-brand text-white"
                        : "border-white/70 bg-white/70 text-ink hover:bg-white",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <Icon icon={CarFront} size={14} />
                      <span>{s.rider}</span>
                    </div>
                    <span
                      className={cn(
                        "line-clamp-1 text-[10px]",
                        activeRole === "rider" ? "text-white/80" : "text-muted",
                      )}
                    >
                      {s.joinAsRiderDesc}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole("driver");
                      setErrorMsg("");
                    }}
                    className={cn(
                      "flex flex-col items-start gap-0.5 rounded-2xl border p-2.5 text-left transition-all",
                      activeRole === "driver"
                        ? "border-live bg-live text-white"
                        : "border-white/70 bg-white/70 text-ink hover:bg-white",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <Icon icon={Car} size={14} />
                      <span>{s.driver}</span>
                    </div>
                    <span
                      className={cn(
                        "line-clamp-1 text-[10px]",
                        activeRole === "driver" ? "text-white/85" : "text-muted",
                      )}
                    >
                      {s.joinAsDriverDesc}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setErrorMsg("");
                setGoogleStepOpen(true);
              }}
              className="flex h-10 w-full items-center justify-center gap-2.5 rounded-2xl border border-black/10 bg-white px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-surface"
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
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={s.emailLabel}
                aria-label={s.emailLabel}
                className="h-9 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={s.nameOptionalLabel}
                  aria-label={s.nameOptionalLabel}
                  className="h-9 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                />
                {authTab === "signup" && (
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={s.phoneLabel}
                    aria-label={s.phoneLabel}
                    className="h-9 w-full rounded-xl border border-black/10 bg-white/80 px-3 text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                )}
              </div>
              {errorMsg && <p className="text-[12px] font-medium text-danger">{errorMsg}</p>}
              <Button
                type="submit"
                block
                size="lg"
                variant={activeRole === "driver" ? "live" : "primary"}
                leadingIcon={activeRole === "driver" ? ArrowRight : Mail}
              >
                {activeRole === "driver" && authTab === "signup"
                  ? `${s.continueLabel} · ${s.vehicleInfoTitle}`
                  : s.continueWithEmail}
              </Button>
            </form>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
              <Icon icon={UserCheck} size={12} />
              <span>{s.returningAccountHint}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function validatePhoneOptional(phone: string): boolean {
  const compact = phone.replace(/[\s()-]/g, "");
  return /^(\+?251|0)?[79]\d{8}$/.test(compact);
}
