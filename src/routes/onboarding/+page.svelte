<!-- src/routes/onboarding/+page.svelte -->
<script lang="ts">
  import { enhance, type SubmitFunction } from "$app/forms";
  import { User, Mail, CreditCard, BadgeCheck, IdCard, ArrowRight, CircleAlert, CircleCheck, Clock, Sparkles, House, Vote } from "@lucide/svelte";
  import type { PageProps } from "./$types";
  import { ADMIN_ROLES } from "#lib/roles.ts";

  let { data, form }: PageProps = $props();

  let isSubmitting = $state(false);

  // Local state for two-way binding
  let name = $state(data.name ?? "");
  let nrc = $state(data.nrc ?? "");
  let mscz = $state(data.msczMembershipNumber ?? "");

  // Sync local state if the server returns a successful update
  $effect(() => {
    if (form?.success) {
      if (form.name) name = form.name;
      if (form.nrc) nrc = form.nrc;
      if (form.msczMembershipNumber) mscz = form.msczMembershipNumber;
    }
  });

  const handleSubmit: SubmitFunction = () => {
    isSubmitting = true;
    return async ({ update }) => {
      await update({ reset: false });
      isSubmitting = false;
    };
  };

  let isAdmin = $derived(ADMIN_ROLES.includes(data.role));
</script>

<svelte:head>
  <title>Complete Your Profile · MSCZ</title>
</svelte:head>

<div class="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-base-200/50 p-4 md:p-8">
  <div class="w-full max-w-2xl">
    <!-- Header -->
    <div class="mb-6 text-center">
      <div class="mb-3 inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles class="size-8" />
      </div>
      <h1 class="text-3xl font-bold text-base-content">
        {data.isVerified ? "Welcome to MSCZ!" : "Complete Your Profile"}
      </h1>
      <p class="mt-2 text-base-content/60">
        {data.isVerified ? "Your membership is verified. You are ready to participate in elections." : "To vote in MSCZ elections, we need to verify your identity against our membership register."}
      </p>
    </div>

    <!-- Main Card -->
    <div class="card bg-base-100 shadow-xl ring-1 ring-base-300">
      <div class="card-body gap-6">
        <!-- Status Banners -->
        {#if data.isVerified && !isAdmin}
          <div class="alert alert-success">
            <BadgeCheck class="size-6 shrink-0" />
            <div>
              <h3 class="font-bold">You're Verified!</h3>
              <div class="text-xs">
                Your NRC ({nrc}) has been confirmed by an administrator.
              </div>
            </div>
          </div>
        {:else if nrc && !form?.message}
          <div class="alert alert-info">
            <Clock class="size-6 shrink-0" />
            <div>
              <h3 class="font-bold">Awaiting Verification</h3>
              <div class="text-xs">Your details have been submitted. An admin will review them shortly. You can update them below until verified.</div>
            </div>
          </div>
        {/if}

        {#if form?.message}
          <div class="alert alert-error">
            <CircleAlert class="size-6 shrink-0" />
            <span>{form.message}</span>
          </div>
        {/if}

        {#if form?.success}
          <div class="alert alert-success">
            <CircleCheck class="size-6 shrink-0" />
            <span>Details saved successfully! Awaiting admin verification.</span>
          </div>
        {/if}

        <!-- Form / Display -->
        {#if data.isVerified && !isAdmin}
          <!-- Verified View -->
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div class="stat rounded-box bg-base-200/30 p-4">
              <div class="stat-title flex items-center gap-2 text-xs">
                <User class="size-4" /> Full Name
              </div>
              <div class="stat-value text-lg font-semibold text-base-content">
                {name}
              </div>
            </div>
            <div class="stat rounded-box bg-base-200/30 p-4">
              <div class="stat-title flex items-center gap-2 text-xs">
                <Mail class="size-4" /> Email
              </div>
              <div class="stat-value truncate text-lg font-semibold text-base-content">
                {data.email}
              </div>
            </div>
            <div class="stat rounded-box bg-base-200/30 p-4">
              <div class="stat-title flex items-center gap-2 text-xs">
                <IdCard class="size-4" /> NRC
              </div>
              <div class="stat-value font-mono text-lg font-semibold text-success">
                {nrc}
              </div>
            </div>
            <div class="stat rounded-box bg-base-200/30 p-4">
              <div class="stat-title flex items-center gap-2 text-xs">
                <CreditCard class="size-4" /> MSCZ No.
              </div>
              <div class="stat-value font-mono text-lg font-semibold text-base-content">
                {mscz || "—"}
              </div>
            </div>
          </div>

          <div class="mt-4 card-actions flex flex-col justify-end gap-3 sm:flex-row">
            <a href="/" class="btn gap-2 btn-ghost">
              <House class="size-4" /> Back to Home
            </a>
            <a href="/elections" class="btn gap-2 btn-primary">
              <Vote class="size-4" /> View Elections <ArrowRight class="size-4" />
            </a>
          </div>
        {:else}
          <!-- Editable Form -->
          <form method="POST" action="?/save" use:enhance={handleSubmit} class="space-y-6">
            <div class="divider text-sm font-semibold tracking-wider text-base-content/50 uppercase">Personal Information</div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div class="form-control md:col-span-2">
                <label class="label" for="name">
                  <span class="label-text flex items-center gap-2 font-semibold"><User class="size-4" /> Full Name</span>
                </label>
                <input id="name" name="name" type="text" bind:value={name} required placeholder="Dr. Jane Doe" class="input-bordered input w-full" />
              </div>

              <div class="form-control md:col-span-2">
                <label class="label" for="email">
                  <span class="label-text flex items-center gap-2 font-semibold"><Mail class="size-4" /> Email Address</span>
                </label>
                <input id="email" type="email" value={data.email} disabled class="input-bordered input w-full cursor-not-allowed bg-base-200/50" />
                <div class="label">
                  <span class="label-text-alt text-base-content/50">Managed by your login provider</span>
                </div>
              </div>
            </div>

            <div class="divider text-sm font-semibold tracking-wider text-base-content/50 uppercase">Membership Details</div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div class="form-control">
                <label class="label" for="nrc">
                  <span class="label-text flex items-center gap-2 font-semibold"><IdCard class="size-4" /> NRC Number</span>
                  <span class="label-text-alt text-error">Required</span>
                </label>
                <input id="nrc" name="nrc" type="text" inputmode="numeric" autocomplete="off" bind:value={nrc} placeholder="123456/78/1" required class="input-bordered input w-full font-mono" />
              </div>

              <div class="form-control">
                <label class="label" for="msczMembershipNumber">
                  <span class="label-text flex items-center gap-2 font-semibold"><CreditCard class="size-4" /> MSCZ Membership No.</span>
                  <span class="label-text-alt text-base-content/50">Optional</span>
                </label>
                <input id="msczMembershipNumber" name="msczMembershipNumber" type="text" bind:value={mscz} placeholder="e.g., MSCZ-2024-001" class="input-bordered input w-full" />
              </div>
            </div>

            <div class="card-actions flex flex-row justify-center gap-3 border-t border-base-300 pt-4">
              <a href="/" class="btn gap-2 btn-ghost">
                <House class="size-4" /> Skip for now
              </a>
              <button type="submit" class="btn gap-2 btn-primary" disabled={isSubmitting}>
                {#if isSubmitting}
                  <span class="loading loading-sm loading-spinner"></span>
                  Saving...
                {:else}
                  <BadgeCheck class="size-4" />
                  {nrc ? "Update & Submit" : "Submit for Verification"}
                {/if}
              </button>
            </div>
          </form>
        {/if}
      </div>
    </div>

    <!-- Footer note -->
    <p class="mt-6 text-center text-xs text-base-content/50">By submitting your details, you confirm that you are a registered member of the Media Self-Regulation Council of Zambia.</p>
  </div>
</div>
