import { auth } from "#lib/server/auth.ts";
import { fail, redirect } from "@sveltejs/kit";
import { APIError } from "better-auth/api";
import type { Actions } from "./$types";

export const actions: Actions = {
  signInMagicLink: async (event) => {
    const formData = await event.request.formData();
    const email = formData.get("email")?.toString().trim().toLowerCase() ?? "";

    if (!email) {
      return fail(400, { message: "Please enter your registered email address." });
    }

    try {
      await auth.api.signInMagicLink({
        body: {
          email,
          callbackURL: "/elections",
        },
        headers: event.request.headers,
      });
    } catch (error) {
      if (error instanceof APIError) {
        return fail(400, { message: error.message || "Could not send voting link." });
      }
      return fail(500, { message: "Unexpected error sending link." });
    }

    // Return a generic success message whether the email exists or not (prevents email enumeration)
    return {
      success: true,
      message: "If your email is on the MSCZ voter roll, a fresh voting link has been sent to your inbox.",
    };
  },

  // Kept strictly for the 2–3 admins
  signInAdmin: async (event) => {
    const formData = await event.request.formData();
    const email = formData.get("email")?.toString().trim().toLowerCase() ?? "";
    const password = formData.get("password")?.toString() ?? "";

    try {
      await auth.api.signInEmail({
        body: {
          email,
          password,
          callbackURL: "/admin",
        },
        headers: event.request.headers,
      });
    } catch (error) {
      if (error instanceof APIError) {
        return fail(400, { message: error.message || "Invalid admin credentials." });
      }
      return fail(500, { message: "Unexpected error during admin login." });
    }

    return redirect(302, "/admin");
  },
};
