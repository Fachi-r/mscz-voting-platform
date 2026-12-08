<script lang="ts">
  import { enhance } from "$app/forms";
  import {
    CircleAlert,
    Eye,
    EyeOff,
    Hash,
    IdCard,
    Lock,
    Mail,
    setLucideProps,
    User,
  } from "@lucide/svelte";
  import type { ActionData } from "./$types";
  import DotPattern from "#lib/components/DotPattern.svelte";

  let { form }: { form: ActionData } = $props();

  let activeTab = $state<"login" | "signup">("login");
  let showPassword = $state(false);
  let isSubmitting = $state(false);
  let submittingAction = $state<string | null>(null);

  setLucideProps({
    size: 20,
    class: "text-base-content/50",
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
  <title>Secure Login | MSCZ Voting Portal</title>
</svelte:head>

<div
  class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-base-200 p-4"
>
  <!-- Subtle background pattern -->
  <DotPattern />

  <div class="z-10 w-full max-w-md">
    <!-- Header / Branding -->
    <div class="mb-8 text-center">
      <div class="mb-4 inline-flex aspect-square h-16">
        <img src="/logo.svg" alt="mcsz logo" />
      </div>
      <h1 class="text-3xl font-bold text-base-content">MSCZ Voting Portal</h1>
      <p class="mt-2 text-base-content/60">
        {activeTab === "login"
          ? "Welcome back! Please sign in to continue."
          : "Create your account to get started."}
      </p>
    </div>

    <!-- Form Feedback Message -->
    {#if form?.message}
      <div class="mb-6 alert animate-pulse alert-error shadow-lg">
        <CircleAlert class="size-6 shrink-0 stroke-current" />
        <span>{form.message}</span>
      </div>
    {/if}

    <!-- Main Auth Card -->
    <div class="card border border-base-300 bg-base-100 shadow-xl">
      <div class="card-body p-6 md:p-8">
        <!-- Social Login -->
        <form
          method="POST"
          action="?/signInSocial"
          use:enhance={createSubmitHandler("?/signInSocial")}
          class="m-0"
        >
          <input type="hidden" name="provider" value="google" />
          <input type="hidden" name="callbackURL" value="/" />
          <button
            type="submit"
            class="btn w-full gap-3 border-base-300 bg-base-100 font-medium text-base-content shadow-sm transition-all hover:border-base-300 hover:bg-base-200 hover:shadow-md"
            disabled={isSubmitting}
          >
            {#if isSubmitting && submittingAction === "?/signInSocial"}
              <span class="loading loading-xs loading-spinner"></span>
            {:else}
              <img class="size-5" src="google.svg" alt="Google Logo" />
            {/if}
            Continue with Google
          </button>
        </form>

        <!-- Divider -->
        <div class="divider my-6 text-sm text-base-content/40">or continue with email</div>

        <!-- Tab Switcher -->
        <div role="tablist" class="tabs-box mb-6 tabs">
          <button
            role="tab"
            class={["tab flex-1", activeTab === "login" && "tab-active"]}
            onclick={() => (activeTab = "login")}
          >
            Sign In
          </button>
          <button
            role="tab"
            class={["tab flex-1", activeTab === "signup" && "tab-active"]}
            onclick={() => (activeTab = "signup")}
          >
            Create Account
          </button>
        </div>

        <!-- Login Form -->
        {#if activeTab === "login"}
          <form
            method="POST"
            action="?/signInEmail"
            use:enhance={createSubmitHandler("?/signInEmail")}
            class="grid space-y-4"
          >
            <div>
              <label class="label" for="email">
                <span class="label-text font-medium">Email Address</span>
              </label>
              <div class="input flex items-center gap-2 focus-within:outline-primary/50">
                <Mail class="size-4 opacity-50" />
                <input
                  type="email"
                  name="email"
                  placeholder="name@mscz.org.zm"
                  class="grow bg-transparent"
                  autocomplete="email"
                  required
                />
              </div>
            </div>

            <div>
              <div class="label">
                <span class="label-text font-medium">Password</span>
                <a
                  href="/forgot-password"
                  class="label-text-alt link link-primary hover:link-secondary"
                >
                  Forgot password?
                </a>
              </div>
              <label
                class="input-bordered input flex items-center gap-2 focus-within:outline focus-within:outline-primary/50"
              >
                <Lock class="size-4 opacity-50" />
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="••••••••"
                  class="grow bg-transparent"
                  autocomplete="current-password"
                  required
                />
                <button
                  type="button"
                  class="btn btn-circle btn-ghost btn-xs"
                  onclick={() => (showPassword = !showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {#if showPassword}
                    <EyeOff class="size-4" />
                  {:else}
                    <Eye class="size-4" />
                  {/if}
                </button>
              </label>
            </div>

            <div class="flex items-center gap-2">
              <input
                type="checkbox"
                name="remember"
                class="checkbox checkbox-sm checkbox-primary"
                id="remember"
              />
              <label for="remember" class="label-text cursor-pointer">
                Remember me for 30 days
              </label>
            </div>

            <button
              type="submit"
              class="btn mt-2 w-full shadow-lg shadow-primary/20 btn-primary"
              disabled={isSubmitting && submittingAction === "?/signInEmail"}
            >
              {#if isSubmitting && submittingAction === "?/signInEmail"}
                <span class="loading loading-sm loading-spinner"></span>
                Signing In...
              {:else}
                Sign In
              {/if}
            </button>

            <p class="mt-4 text-center text-sm text-base-content/60">
              Don't have an account?
              <button
                type="button"
                class="link font-medium link-primary"
                onclick={() => (activeTab = "signup")}
              >
                Create one now
              </button>
            </p>
          </form>
        {:else}
          <!-- Signup Form -->
          <form
            method="POST"
            action="?/signUpEmail"
            use:enhance={createSubmitHandler("?/signUpEmail")}
            class="grid space-y-4"
          >
            <div>
              <label class="label" for="name">
                <span class="label-text font-medium">Full Name</span>
              </label>
              <label
                class="input-bordered input flex items-center gap-2 focus-within:outline-2 focus-within:outline-primary/50"
              >
                <User class="size-4 opacity-50" />
                <input
                  type="text"
                  name="name"
                  placeholder="John Doe"
                  class="grow bg-transparent"
                  autocomplete="name"
                  required
                />
              </label>
            </div>

            <div>
              <label class="label" for="email">
                <span class="label-text font-medium">Email Address</span>
              </label>
              <div
                class="input-bordered input flex items-center gap-2 focus-within:outline-primary/50"
              >
                <Mail class="size-4 opacity-50" />
                <input
                  type="email"
                  name="email"
                  placeholder="name@mscz.org.zm"
                  class="grow bg-transparent"
                  autocomplete="email"
                  required
                />
              </div>
            </div>

            <div>
              <label class="label" for="password">
                <span class="label-text font-medium">Password</span>
                <span class="label-text-alt text-base-content/40"> At least 8 characters </span>
              </label>
              <div
                class="input-bordered input flex items-center gap-2 focus-within:outline-primary/50"
              >
                <Lock class="size-4 opacity-50" />
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="••••••••"
                  class="grow bg-transparent"
                  autocomplete="new-password"
                  required
                  minlength="8"
                />
                <button
                  type="button"
                  class="btn btn-circle btn-ghost btn-xs"
                  onclick={() => (showPassword = !showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {#if showPassword}
                    <EyeOff class="size-4" />
                  {:else}
                    <Eye class="size-4" />
                  {/if}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="msczMembershipNumber">
                  <span class="label-text font-medium">MSCZ Number</span>
                </label>
                <label
                  class="input-bordered input flex items-center gap-2 focus-within:outline-primary/50"
                >
                  <IdCard class="size-4 opacity-50" />
                  <input
                    type="text"
                    name="msczMembershipNumber"
                    placeholder="MSCZ-2021-1234"
                    class="grow bg-transparent"
                    required
                  />
                </label>
              </div>

              <div>
                <label class="label" for="nrc">
                  <span class="label-text font-medium">NRC Number</span>
                </label>
                <label
                  class="input-bordered input flex items-center gap-2 focus-within:outline-primary/50"
                >
                  <Hash class="size-4 opacity-50" />
                  <input
                    type="text"
                    name="nrc"
                    placeholder="123456/78/9"
                    class="grow bg-transparent"
                    required
                  />
                </label>
              </div>
            </div>

            <div class="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                name="terms"
                class="checkbox mt-0.5 checkbox-sm checkbox-primary"
                id="terms"
                required
              />
              <label for="terms" class="label-text cursor-pointer text-sm">
                I agree to the
                <a href="/terms" class="link link-primary">Terms of Service</a>
                and
                <a href="/privacy" class="link link-primary">Privacy Policy</a>
              </label>
            </div>

            <button
              type="submit"
              class="btn mt-2 w-full shadow-lg shadow-primary/20 btn-primary"
              disabled={isSubmitting && submittingAction === "?/signUpEmail"}
            >
              {#if isSubmitting && submittingAction === "?/signUpEmail"}
                <span class="loading loading-sm loading-spinner"></span>
                Creating Account...
              {:else}
                Create Account
              {/if}
            </button>

            <p class="mt-4 text-center text-sm text-base-content/60">
              Already have an account?
              <button
                type="button"
                class="link font-medium link-primary"
                onclick={() => (activeTab = "login")}
              >
                Sign in instead
              </button>
            </p>
          </form>
        {/if}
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

<style>
  /* Smooth form entrance animation when switching tabs */
  form {
    animation: slideIn 0.3s ease-out;
  }

  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  /* Ensure inputs take full width */
  .input {
    width: 100%;
  }
</style>
