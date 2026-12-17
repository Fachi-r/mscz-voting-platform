import { createAuthClient } from "better-auth/client";
import { adminClient, inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import type { auth } from "./auth";
import { ac, roles } from "#lib/permissions.ts";

export const authClient = createAuthClient({
  plugins: [adminClient({ ac, roles }), magicLinkClient(), inferAdditionalFields<typeof auth>()],
});
