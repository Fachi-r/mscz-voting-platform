<script lang="ts">
  import { Construction, FileText, Mail, ShieldCheck, setLucideProps } from "@lucide/svelte";
  import type { Snippet } from "svelte";
  import DotPattern from "./DotPattern.svelte";

  let {
    title,
    icon = FileText,
    children,
  }: {
    title: string;
    icon?: typeof FileText;
    children?: Snippet;
  } = $props();

  setLucideProps({
    size: 22,
    class: "text-base-content/70",
  });
</script>

<svelte:head>
  <title>{title} | MSCZ Voting Portal</title>
</svelte:head>

<div
  class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-base-200 p-4"
>
  <!-- Subtle background pattern (matching auth page) -->
  <DotPattern />

  <div class="z-10 w-full max-w-2xl">
    <!-- Header / Branding -->
    <div class="mb-8 text-center">
      <div class="mb-4 inline-flex aspect-square h-16">
        <img src="logo.png" alt="mcsz logo" />
      </div>

      <h1 class="text-3xl font-bold text-base-content">MSCZ Voting Portal</h1>
    </div>

    <!-- Main Content Card -->
    <div class="card border border-base-300 bg-base-100 shadow-xl">
      <div class="card-body items-center text-center">
        <!-- Construction Icon -->
        <div class="mb-4">
          <Construction class="size-16 text-warning" />
        </div>

        <h2 class="card-title text-2xl">{title}</h2>

        <!-- Status Badge -->
        <div class="mb-6 badge gap-2 badge-outline badge-lg badge-warning">
          <div class="loading loading-xs loading-dots"></div>
          Under Construction
        </div>

        <!-- Main Message -->
        <div class="max-w-lg space-y-4 text-base-content/70">
          <p class="text-lg">This page is currently being prepared and will be available soon.</p>

          <!-- <div class="alert alert-info"> -->
          <!--   <Mail class="size-5 shrink-0" /> -->
          <!--   <div class="text-left"> -->
          <!--     <p class="font-medium text-base-content"> -->
          <!--       Awaiting Official Documentation -->
          <!--     </p> -->
          <!--     <p class="text-sm"> -->
          <!--       We're working closely with the Media Self-Regulation Council of -->
          <!--       Zambia (MSCZ) to ensure this page contains accurate and official -->
          <!--       information. The final content will be published as soon as we -->
          <!--       receive approval and details from MSCZ. -->
          <!--     </p> -->
          <!--   </div> -->
          <!-- </div> -->

          <!-- <p class=""> -->
          <!--   We appreciate your patience as we work to bring you comprehensive -->
          <!--   and up-to-date information. -->
          <!-- </p> -->
        </div>

        <!-- Additional Content Slot -->
        {#if children}
          <div class="mt-6 w-full px-14">
            {@render children()}
          </div>
        {/if}

        <!-- Action Button -->
        <div class="mt-8 card-actions">
          <a href="/" class="btn btn-primary">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="size-5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
                clip-rule="evenodd"
              />
            </svg>
            Return to Login
          </a>
        </div>
      </div>
    </div>

    <!-- Contact / Support -->
    <div class="mt-8 text-center">
      <p class="text-sm text-base-content/60">
        Questions or concerns?
        <a href="/support" class="link link-primary">Contact Technical Support</a>
      </p>
      <p class="mt-2 text-xs text-base-content/30">
        © {new Date().getFullYear()} Media Self-Regulation Council of Zambia
      </p>
    </div>
  </div>
</div>
