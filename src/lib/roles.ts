// src/lib/roles.ts
// Pure constants + helpers. Safe to import from client AND server code.

export const ROLE = {
  voter: "voter",
  admin: "admin",
  superAdmin: "super_admin",
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

/** Roles allowed into /admin. super_admin is a strict superset of admin. */
export const ADMIN_ROLES: readonly string[] = [ROLE.admin, ROLE.superAdmin];

/**
 * Better-Auth stores multiple roles as a comma-separated string ("admin,voter").
 * Matching is exact and case-sensitive on purpose.
 */
export function hasRole(userRole: string | null | undefined, allowed: readonly string[]): boolean {
  if (!userRole) return false;
  return userRole.split(",").some((r) => allowed.includes(r.trim()));
}

export const isAdminRole = (role: string | null | undefined) => hasRole(role, ADMIN_ROLES);
export const isSuperAdminRole = (role: string | null | undefined) =>
  hasRole(role, [ROLE.superAdmin]);
