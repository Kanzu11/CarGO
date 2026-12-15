import type { AppMode, PlayerDriverProfile, Tier } from "@/types/fleet";

export const SUPER_ADMIN_EMAIL = "kanzedinakmel0@gmail.com";

export type UserRole = "super_admin" | "rider" | "driver";
export type SignupRole = "rider" | "driver";
export type AuthProvider = "email" | "google";

/** Vehicle registration details a driver enters during signup. */
export interface DriverVehicleProfile {
  tier: Tier;
  model: string;
  year: number;
  color: string;
  plate: string;
  licenseNumber: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  provider: AuthProvider;
  initials: string;
  signedInAt: number;
  phone?: string;
  vehicle?: DriverVehicleProfile;
}

export interface AuthSignupOptions {
  role?: SignupRole;
  phone?: string;
  vehicle?: DriverVehicleProfile;
}

export type DriverSignupError = "model" | "year" | "plate" | "license" | "phone";

/** Real Ethiopian street models offered per tier in the driver signup form. */
export const VEHICLE_MODEL_PRESETS: Record<Tier, ReadonlyArray<string>> = {
  bajaj: ["Bajaj RE", "TVS King", "Bajaj Maxima", "Piaggio Ape"],
  economy: ["Toyota Corolla", "Toyota Vitz", "Toyota Yaris", "Suzuki Dzire", "Hyundai Atos"],
  minivan: ["Toyota HiAce", "Toyota Noah", "Nissan Urvan", "Hyundai H-1"],
  cargo: ["Isuzu NPR", "Isuzu FSR", "Toyota Hilux", "Sinotruk Howo"],
};

export const VEHICLE_COLOR_PRESETS: ReadonlyArray<string> = [
  "Blue & White",
  "White",
  "Sky Blue",
  "Silver",
  "Black",
  "Yellow",
  "Red",
];

export const DEFAULT_VEHICLE_COLOR: Record<Tier, string> = {
  bajaj: "Sky Blue",
  economy: "Blue & White",
  minivan: "Blue & White",
  cargo: "White",
};

/**
 * Exclusive Super Admin check — grants admin privileges strictly to
 * `kanzedinakmel0@gmail.com` regardless of whitespace or casing.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

/** Validates standard user email syntax before creating an Email or Google session. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Accepts Ethio Telecom (09…) and Safaricom (07…) numbers with optional +251 prefix. */
export function isValidEthiopianPhone(phone: string): boolean {
  const compact = phone.replace(/[\s()-]/g, "");
  return /^(\+?251|0)?[79]\d{8}$/.test(compact);
}

/** Uppercases and collapses whitespace in a plate such as `3-A 12345` → `3-A12345`. */
export function normalizePlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, " ").replace(/\s*-\s*/g, "-");
}

/** Ethiopian plates mix a region/code prefix with a 4–6 digit serial (e.g. `3-A12345`, `AA 2-48213`). */
export function isValidPlate(plate: string): boolean {
  const normalized = normalizePlate(plate);
  if (!/^[\p{L}\p{N} -]{5,16}$/u.test(normalized)) return false;
  const digits = normalized.replace(/\D/g, "");
  return digits.length >= 4;
}

/** Returns the first invalid driver signup field, or `null` when everything is valid. */
export function validateDriverSignup(
  vehicle: DriverVehicleProfile,
  phone: string,
  now = new Date(),
): DriverSignupError | null {
  if (vehicle.model.trim().length < 2) return "model";
  const maxYear = now.getFullYear() + 1;
  if (!Number.isInteger(vehicle.year) || vehicle.year < 1985 || vehicle.year > maxYear) {
    return "year";
  }
  if (!isValidPlate(vehicle.plate)) return "plate";
  if (!/^[\p{L}\p{N}-]{4,20}$/u.test(vehicle.licenseNumber.trim())) return "license";
  if (!isValidEthiopianPhone(phone)) return "phone";
  return null;
}

/** Human readable vehicle summary, e.g. `Toyota Corolla · 2016 · Blue & White`. */
export function formatVehicleLabel(vehicle: DriverVehicleProfile): string {
  return `${vehicle.model.trim()} · ${vehicle.year} · ${vehicle.color}`;
}

/** Only the Super Admin can switch between Rider and Driver views. */
export function canSwitchAppMode(user: AuthUser | null | undefined): boolean {
  return user?.role === "super_admin";
}

/** Only the Super Admin can pause/resume the background traffic simulation. */
export function canSimulateTraffic(user: AuthUser | null | undefined): boolean {
  return user?.role === "super_admin";
}

/**
 * Locks the visible app mode to the signed-in role: drivers always see Driver,
 * riders & guests always see Rider, and the Super Admin can view either.
 */
export function resolveAppModeForUser(
  user: AuthUser | null | undefined,
  requested: AppMode,
): AppMode {
  if (user?.role === "super_admin") return requested;
  if (user?.role === "driver") return "driver";
  return "rider";
}

/** Profile pushed to the fleet engine so the driver's own vehicle matches their signup. */
export function toPlayerDriverProfile(
  user: AuthUser | null | undefined,
): PlayerDriverProfile | null {
  if (!user || user.role !== "driver" || !user.vehicle) return null;
  return {
    name: user.name,
    phone: user.phone,
    tier: user.vehicle.tier,
    plate: normalizePlate(user.vehicle.plate),
    vehicleLabel: formatVehicleLabel(user.vehicle),
  };
}

function deriveNameFromEmail(email: string): string {
  const localPart = email.split("@")[0] ?? "Rider";
  const cleaned = localPart.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "CarGo Rider";
  return cleaned
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function deriveInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CG";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

/** Builds a normalized client AuthUser session object for Email or Google login flows. */
export function buildAuthUser(
  rawEmail: string,
  provider: AuthProvider,
  displayName?: string,
  options: AuthSignupOptions = {},
): AuthUser {
  const email = rawEmail.trim().toLowerCase();
  const isAdmin = isSuperAdminEmail(email);
  const name =
    displayName?.trim() || (isAdmin ? "Kanzedin Akmel" : deriveNameFromEmail(email));
  const isDriver = !isAdmin && options.role === "driver" && Boolean(options.vehicle);

  const user: AuthUser = {
    id: `${provider}:${email}`,
    email,
    name,
    role: isAdmin ? "super_admin" : isDriver ? "driver" : "rider",
    provider,
    initials: deriveInitials(name),
    signedInAt: Date.now(),
  };

  const phone = options.phone?.trim();
  if (phone) user.phone = phone;
  if (isDriver && options.vehicle) {
    user.vehicle = {
      ...options.vehicle,
      model: options.vehicle.model.trim(),
      plate: normalizePlate(options.vehicle.plate),
      licenseNumber: options.vehicle.licenseNumber.trim().toUpperCase(),
    };
  }
  return user;
}

// ---------------------------------------------------------------------------
// Local account registry (demo flow): remembers each email's role & vehicle so
// returning drivers sign straight back in without re-entering car details.
// ---------------------------------------------------------------------------

const ACCOUNT_REGISTRY_KEY = "cargo-accounts-v1";

interface RegisteredAccount {
  role: SignupRole;
  name: string;
  phone?: string;
  vehicle?: DriverVehicleProfile;
}

function readRegistry(): Record<string, RegisteredAccount> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(ACCOUNT_REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, RegisteredAccount>) : {};
  } catch {
    return {};
  }
}

/** Returns the stored role/vehicle for an email, or `null` for a brand-new account. */
export function loadRegisteredAccount(email: string): RegisteredAccount | null {
  const key = email.trim().toLowerCase();
  return readRegistry()[key] ?? null;
}

/** Persists rider/driver accounts (Super Admin is derived from the email and never stored). */
export function saveRegisteredAccount(user: AuthUser): void {
  if (user.role === "super_admin") return;
  try {
    if (typeof localStorage === "undefined") return;
    const registry = readRegistry();
    registry[user.email] = {
      role: user.role,
      name: user.name,
      phone: user.phone,
      vehicle: user.vehicle,
    };
    localStorage.setItem(ACCOUNT_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Storage full or blocked (private mode) — sign-in still succeeds for this session.
  }
}

/**
 * Merges explicit signup options with a previously registered account so
 * "Sign in" restores a driver's role & vehicle while "Create account" overrides it.
 */
export function resolveSignInOptions(
  email: string,
  displayName: string | undefined,
  options: AuthSignupOptions | undefined,
): { name?: string; options: AuthSignupOptions } {
  if (options?.role) {
    return { name: displayName, options };
  }
  const registered = loadRegisteredAccount(email);
  if (!registered) {
    return { name: displayName, options: options ?? {} };
  }
  return {
    name: displayName?.trim() || registered.name,
    options: {
      role: registered.role,
      phone: options?.phone ?? registered.phone,
      vehicle: registered.vehicle,
    },
  };
}
