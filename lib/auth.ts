export const SUPER_ADMIN_EMAIL = "kanzedinakmel0@gmail.com";

export type UserRole = "super_admin" | "rider";
export type AuthProvider = "email" | "google";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  provider: AuthProvider;
  initials: string;
  signedInAt: number;
}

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
): AuthUser {
  const email = rawEmail.trim().toLowerCase();
  const isAdmin = isSuperAdminEmail(email);
  const name =
    displayName?.trim() || (isAdmin ? "Kanzedin Akmel" : deriveNameFromEmail(email));

  return {
    id: `${provider}:${email}`,
    email,
    name,
    role: isAdmin ? "super_admin" : "rider",
    provider,
    initials: deriveInitials(name),
    signedInAt: Date.now(),
  };
}
