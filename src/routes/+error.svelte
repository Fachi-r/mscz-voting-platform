<script lang="ts">
  import DotPattern from "#lib/components/DotPattern.svelte";
  import { dev } from "$app/env";
  import { page } from "$app/state";
  import {
    Construction,
    House,
    LifeBuoy,
    TriangleAlert,
    Undo2,
    setLucideProps,
  } from "@lucide/svelte";

  setLucideProps({
    size: 18,
  });

  function goBack() {
    if (typeof window !== "undefined") {
      window.history.back();
    }
  }
</script>

<svelte:head>
  <title>
    {page.status === 404 ? "Page not found" : "Something went wrong"} | MSCZ Voting Portal
  </title>
</svelte:head>

<div class="relative min-h-screen overflow-hidden bg-base-200">
  <!-- Subtle background pattern -->
  <DotPattern />

  <main
    class="relative z-10 mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center gap-6 px-6 py-16 text-center"
  >
    {#if page.status === 404}
      <div class="badge gap-2 badge-outline badge-lg badge-warning">
        <Construction class="size-4" />
        Under construction or missing
      </div>
    {:else}
      <div class="badge gap-2 badge-outline badge-lg badge-error">
        <TriangleAlert class="size-4" />
        Unexpected error
      </div>
    {/if}

    <div class="space-y-2">
      <p class="text-7xl font-black tracking-tight text-base-content/15 md:text-8xl">
        {page.status}
      </p>

      <h1 class="text-3xl font-bold text-base-content">
        {#if page.status === 404}
          We can't find that page.
        {:else if page.status >= 500}
          Something broke on our side.
        {:else}
          That request didn't go through.
        {/if}
      </h1>

      <p class="mx-auto max-w-xl text-base-content/60">
        {#if page.status === 404}
          It may have been moved, renamed, or is still waiting for official details from MSCZ. If
          you think this page should exist, let support know.
        {:else}
          Please try again in a minute. If it keeps happening, support will want to know what you
          were doing when this appeared.
        {/if}
      </p>
    </div>

    {#if dev && page.error?.message}
      <div class="alert w-full max-w-xl justify-start text-left alert-error">
        <TriangleAlert class="size-5 shrink-0" />
        <div>
          <p class="font-semibold">Dev details</p>
          <p class="text-sm">{page.error.message}</p>
        </div>
      </div>
    {/if}

    <div class="flex flex-wrap items-center justify-center gap-3">
      <a href="/" class="btn btn-primary">
        <House class="size-4" />
        Back to login
      </a>

      <button type="button" class="btn btn-outline" onclick={goBack}>
        <Undo2 class="size-4" />
        Go back
      </button>

      <a href="/support" class="btn btn-ghost">
        <LifeBuoy class="size-4" />
        Support
      </a>
    </div>

    <p class="text-xs text-base-content/35">
      Error code {page.status}{#if page.status === 404}
        — probably not your fault.
      {:else}
        — we'll try to make this less annoying.
      {/if}
    </p>
  </main>
</div>
