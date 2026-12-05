// src/lib/permissions.ts
// Better-Auth access control. Shared by auth.ts (server) and auth-client.ts (client).
//
// NOTE: `impersonate` is deliberately granted to NOBODY. Impersonating a voter on a
// secret-ballot platform would let an admin cast a ballot "as" a member.
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl(defaultStatements);

export const roles = {
  voter: ac.newRole({ user: [], session: [] }),
  // Day-to-day admins: see users, suspend abusive accounts. Cannot change roles or delete users.
  admin: ac.newRole({ user: ["list", "ban"], session: ["list"] }),
  // Platform owners: manage admins and accounts.
  super_admin: ac.newRole({
    user: ["create", "list", "set-role", "ban", "delete", "set-password"],
    session: ["list", "revoke", "delete"],
  }),
};
