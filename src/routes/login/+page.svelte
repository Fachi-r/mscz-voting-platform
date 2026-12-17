<script lang="ts">
  import DotPattern from "#lib/components/DotPattern.svelte";
  import { enhance } from "$app/forms";
  import { CircleAlert, CircleCheck, Eye, EyeOff, Lock, Mail, Send, setLucideProps } from "@lucide/svelte";
  import type { ActionData } from "./$types";

  let { form }: { form: ActionData } = $props();

  let showPassword = $state(false);
  let isSubmitting = $state(false);
  let submittingAction = $state<string | null>(null);

  setLucideProps({
    size: 20,
  });

  function createSubmitHandler(action: string) {
    return () => {
      isSubmitting = true;
      submittingAction = action;
      return async ({ update }: { update: () => Promise<void> }) => {
        await update();
        isSubmitting = false;
        submittingAction = null;
      };
    };
  }
</script>

<svelte:head>
  <title>Voter Access | MSCZ Voting Portal</title>
</svelte:head>

<div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-base-200 p-4">
  <DotPattern />

  <div class="z-10 w-full max-w-md">
    <!-- Header / Branding -->
    <div class="mb-8 text-center">
      <div class="mb-4 inline-flex aspect-square h-16">
        <img src="/logo.svg" alt="MSCZ logo" />
      </div>
      <h1 class="text-3xl font-bold text-base-content">MSCZ Voting Portal</h1>
      <p class="mt-2 text-base-content/60">Check your email for your direct voting link, or request a fresh link below.</p>
    </div>

    <!-- Form Feedback Message -->
    {#if form?.message}
      <div class={["mb-6 alert shadow-lg", form?.success ? "alert-success" : "alert-error"]}>
        {#if form?.success}
          <CircleCheck class="size-6 shrink-0 stroke-current" />
        {:else}
          <CircleAlert class="size-6 shrink-0 stroke-current" />
        {/if}
        <span>{form.message}</span>
      </div>
    {/if}

    <!-- Main Auth Card -->
    <div class="card border border-base-300 bg-base-100 shadow-xl">
      <div class="card-body p-6 md:p-8">
        <!-- Primary Voter Magic Link Form -->
        <form method="POST" action="?/signInMagicLink" use:enhance={createSubmitHandler("?/signInMagicLink")} class="grid space-y-4">
          <div>
            <label class="label" for="voter-email">
              <span class="label-text font-medium">Registered Member Email</span>
            </label>
            <div class="input-bordered input flex w-full items-center gap-2 focus-within:outline-primary/50">
              <Mail class="size-4 opacity-50" />
              <input id="voter-email" type="email" name="email" placeholder="name@example.com" class="grow bg-transparent" autocomplete="email" required />
            </div>
          </div>

          <button type="submit" class="btn mt-2 w-full gap-2 shadow-lg shadow-primary/20 btn-primary" disabled={isSubmitting && submittingAction === "?/signInMagicLink"}>
            {#if isSubmitting && submittingAction === "?/signInMagicLink"}
              <span class="loading loading-sm loading-spinner"></span>
              Sending Voting Link...
            {:else}
              <Send class="size-4" />
              Send My Voting Link
            {/if}
          </button>

          <p class="pt-1 text-center text-xs text-base-content/60">Only pre-registered MSCZ members on the official voter roll can receive a link.</p>
        </form>

        <!-- Collapsible Admin Login -->
        <div class="divider my-6 text-xs text-base-content/40">Election Officials</div>

        <details class="group">
          <summary class="cursor-pointer list-none text-center text-sm font-medium text-base-content/70 hover:text-primary"> Admin Password Sign In </summary>

          <form method="POST" action="?/signInAdmin" use:enhance={createSubmitHandler("?/signInAdmin")} class="mt-4 grid space-y-4 border-t border-base-200 pt-4">
            <div>
              <label class="label" for="admin-email">
                <span class="label-text font-medium">Admin Email</span>
              </label>
              <div class="input-bordered input flex w-full items-center gap-2 focus-within:outline-primary/50">
                <Mail class="size-4 opacity-50" />
                <input id="admin-email" type="email" name="email" placeholder="admin@mscz.org.zm" class="grow bg-transparent" autocomplete="email" required />
              </div>
            </div>

            <div>
              <label class="label" for="admin-password">
                <span class="label-text font-medium">Password</span>
              </label>
              <label class="input-bordered input flex w-full items-center gap-2 focus-within:outline-primary/50">
                <Lock class="size-4 opacity-50" />
                <input id="admin-password" type={showPassword ? "text" : "password"} name="password" placeholder="••••••••" class="grow bg-transparent" autocomplete="current-password" required />
                <button type="button" class="btn btn-circle btn-ghost btn-xs" onclick={() => (showPassword = !showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>
                  {#if showPassword}
                    <EyeOff class="size-4" />
                  {:else}
                    <Eye class="size-4" />
                  {/if}
                </button>
              </label>
            </div>

            <button type="submit" class="btn w-full btn-outline btn-sm" disabled={isSubmitting && submittingAction === "?/signInAdmin"}>
              {#if isSubmitting && submittingAction === "?/signInAdmin"}
                <span class="loading loading-xs loading-spinner"></span>
                Signing In...
              {:else}
                Sign In to Admin Dashboard
              {/if}
            </button>
          </form>
        </details>
      </div>
    </div>

    <!-- Footer Links -->
    <div class="mt-8 space-y-2 text-center">
      <p class="text-sm text-base-content/50">
        Protected by end-to-end encryption.
        <a href="/privacy" class="link link-primary">Privacy Policy</a> •
        <a href="/support" class="link link-primary">Technical Support</a>
      </p>
      <p class="text-xs text-base-content/30">
        © {new Date().getFullYear()} Media Self-Regulation Council of Zambia
      </p>
    </div>
  </div>
</div>
