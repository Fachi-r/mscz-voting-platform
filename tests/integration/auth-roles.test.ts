import { isHttpError, isRedirect } from "@sveltejs/kit";
import { describe, expect, it } from "vite-plus/test";
import { isBanActive, requireAdmin, requireSuperAdmin } from "../../src/lib/server/admin";
import { roles } from "../../src/lib/permissions";
import { ADMIN_ROLES, hasRole, isAdminRole, isSuperAdminRole, ROLE } from "../../src/lib/roles";
import { fromNow, HOUR } from "../helpers/time";

type U = { id: string; role?: string | null; banned?: boolean | null; banExpires?: Date | null };
const locals = (user?: U) => ({ user }) as unknown as App.Locals;
const user = (role: string | null, extra: Partial<U> = {}): U => ({
  id: "u1",
  role,
  banned: false,
  banExpires: null,
  ...extra,
});

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("Expected the guard to throw");
}
const expectRedirectToLogin = (e: unknown) => {
  expect(isRedirect(e)).toBe(true);
  expect(e).toMatchObject({ status: 303, location: "/login" });
};
const expect403 = (e: unknown) => expect(isHttpError(e, 403)).toBe(true);

/**
 * Defense in depth for /admin: every load/action re-checks the session. A ban applies to
 * every role, and super_admin is a superset of admin, never a way around a suspension.
 */
describe("requireAdmin", () => {
  it("should redirect an anonymous visitor to /login with 303", () => {
    expectRedirectToLogin(thrown(() => requireAdmin(locals())));
  });

  it.each([
    ["voter", "voter"],
    ["no role", null],
    ["unknown role", "moderator"],
    ["wrong case", "ADMIN"],
    ["near miss", "superadmin"],
  ])("should answer 403 for %s", (_l, role) =>
    expect403(thrown(() => requireAdmin(locals(user(role))))),
  );

  it("should let an admin through and return the user", () => {
    const u = user("admin");
    expect(requireAdmin(locals(u))).toBe(u);
  });

  it("should let a super_admin through", () => {
    expect(requireAdmin(locals(user("super_admin")))).toMatchObject({ role: "super_admin" });
  });

  it("should accept a comma-separated multi-role string containing admin", () => {
    expect(() => requireAdmin(locals(user("voter,admin")))).not.toThrow();
  });

  it.each(["admin", "super_admin"])(
    "should answer 403 for a banned %s (a ban applies to every role)",
    (role) => {
      expect403(thrown(() => requireAdmin(locals(user(role, { banned: true })))));
    },
  );

  it("should answer 403 while a temporary ban is still running", () => {
    expect403(
      thrown(() =>
        requireAdmin(locals(user("admin", { banned: true, banExpires: fromNow(HOUR) }))),
      ),
    );
  });

  it("should let an admin back in once the ban has expired", () => {
    expect(() =>
      requireAdmin(locals(user("admin", { banned: true, banExpires: fromNow(-HOUR) }))),
    ).not.toThrow();
  });

  it("should treat a ban expiring exactly now as over (strict >, same as castBallot)", () => {
    const now = new Date("2026-06-01T10:00:00Z");
    expect(isBanActive({ banned: true, banExpires: now }, now)).toBe(false);
    expect(isBanActive({ banned: true, banExpires: new Date(now.getTime() + 1) }, now)).toBe(true);
    expect(isBanActive({ banned: true, banExpires: null }, now)).toBe(true);
    expect(isBanActive({ banned: false, banExpires: new Date(now.getTime() + 1) }, now)).toBe(
      false,
    );
    expect(isBanActive({ banned: null }, now)).toBe(false);
  });
});

describe("requireSuperAdmin", () => {
  it("should redirect an anonymous visitor to /login", () => {
    expectRedirectToLogin(thrown(() => requireSuperAdmin(locals())));
  });

  it.each(["admin", "voter", null])("should answer 403 for role %s", (role) => {
    expect403(thrown(() => requireSuperAdmin(locals(user(role)))));
  });

  it("should let a super_admin through", () => {
    expect(() => requireSuperAdmin(locals(user("super_admin")))).not.toThrow();
  });

  it("should answer 403 for a banned super_admin", () => {
    expect403(thrown(() => requireSuperAdmin(locals(user("super_admin", { banned: true })))));
  });
});

describe("role helpers", () => {
  it("should treat super_admin as an admin role", () => {
    expect(ADMIN_ROLES).toEqual([ROLE.admin, ROLE.superAdmin]);
    expect(isAdminRole("super_admin")).toBe(true);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("voter")).toBe(false);
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });

  it("should only call exactly super_admin a super admin", () => {
    expect(isSuperAdminRole("super_admin")).toBe(true);
    expect(isSuperAdminRole("admin")).toBe(false);
    expect(isSuperAdminRole("admin,super_admin")).toBe(true);
  });

  it("should match roles exactly and case-sensitively", () => {
    expect(hasRole("admin, voter", ["voter"])).toBe(true);
    expect(hasRole("Admin", ["admin"])).toBe(false);
    expect(hasRole("", ["admin"])).toBe(false);
  });
});

/** Better-Auth permission matrix: what each role may do through the admin plugin. */
describe("role permissions", () => {
  const can = (
    role: keyof typeof roles,
    perm: Parameters<(typeof roles)["admin"]["authorize"]>[0],
  ) => roles[role].authorize(perm).success;

  it("should let only super_admin change roles, delete users and set passwords", () => {
    for (const action of ["set-role", "delete", "set-password"] as const) {
      expect(can("super_admin", { user: [action] })).toBe(true);
      expect(can("admin", { user: [action] })).toBe(false);
      expect(can("voter", { user: [action] })).toBe(false);
    }
  });

  it("should let admins list and ban users, but not voters", () => {
    expect(can("admin", { user: ["list"] })).toBe(true);
    expect(can("admin", { user: ["ban"] })).toBe(true);
    expect(can("voter", { user: ["list"] })).toBe(false);
  });

  it("should let nobody impersonate a voter (secret-ballot integrity)", () => {
    for (const role of ["voter", "admin", "super_admin"] as const) {
      expect(can(role, { user: ["impersonate"] })).toBe(false);
    }
  });
});
