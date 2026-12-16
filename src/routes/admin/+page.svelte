<!-- src/routes/admin/+page.svelte -->
<script lang="ts">
  import { Users, ClipboardCheck, UserCheck, CalendarClock, Vote, ArrowRight, Activity, ShieldAlert, TrendingUp, Sparkles } from "@lucide/svelte";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();

  const fmt = new Intl.DateTimeFormat("en-ZM", {
    timeZone: "Africa/Lusaka",
    dateStyle: "medium",
    timeStyle: "short",
  });
</script>

<svelte:head>
  <title>Admin Dashboard · MSCZ</title>
</svelte:head>

<!-- Hero / Welcome Section -->
<div class="relative mb-8 overflow-hidden rounded-2xl bg-linear-to-br from-primary/10 via-secondary/10 to-accent/10 p-8 shadow-inner ring-1 ring-base-300">
  <div class="absolute -top-12 -right-12 opacity-10">
    <Sparkles class="size-48 text-primary" />
  </div>
  <div class="relative z-10">
    <h1 class="text-3xl font-bold tracking-tight text-base-content md:text-4xl">
      Welcome back, <span class="text-primary">{data.adminName}</span> 👋
    </h1>
    <p class="mt-2 max-w-2xl text-base-content/70">
      Here's what's happening with the Media Self-regulation Council of Zambia (MSCZ) today. Manage members, oversee elections, and ensure the integrity of our democratic processes.
    </p>
  </div>
</div>

<!-- Stats Grid -->
<div class="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
  <!-- Total Members -->
  <div class="card bg-base-100 shadow-md ring-1 ring-base-300 transition-transform hover:scale-[1.02]">
    <div class="card-body p-6">
      <div class="flex items-center justify-between">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-info/10 text-info">
          <Users class="size-6" />
        </div>
        <span class="badge badge-outline badge-sm badge-info">Total</span>
      </div>
      <div class="mt-4">
        <p class="text-sm font-medium text-base-content/60">Registered Members</p>
        <p class="text-3xl font-bold text-base-content">
          {data.stats.members.total}
        </p>
      </div>
      <div class="mt-2 flex items-center gap-2 text-xs text-base-content/50">
        <UserCheck class="size-3 text-success" />
        <span>{data.stats.members.verified} verified</span>
      </div>
    </div>
  </div>

  <!-- Active Elections -->
  <div class="card bg-base-100 shadow-md ring-1 ring-base-300 transition-transform hover:scale-[1.02]">
    <div class="card-body p-6">
      <div class="flex items-center justify-between">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-success/10 text-success">
          <CalendarClock class="size-6" />
        </div>
        <span class="badge badge-outline badge-sm badge-success">Live</span>
      </div>
      <div class="mt-4">
        <p class="text-sm font-medium text-base-content/60">Active Elections</p>
        <p class="text-3xl font-bold text-base-content">
          {data.stats.elections.open}
        </p>
      </div>
      <div class="mt-2 flex items-center gap-2 text-xs text-base-content/50">
        <span>{data.stats.elections.upcoming} upcoming</span>
        <span class="text-base-content/30">•</span>
        <span>{data.stats.elections.closed} closed</span>
      </div>
    </div>
  </div>

  <!-- Total Votes Cast -->
  <div class="card bg-base-100 shadow-md ring-1 ring-base-300 transition-transform hover:scale-[1.02]">
    <div class="card-body p-6">
      <div class="flex items-center justify-between">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Vote class="size-6" />
        </div>
        <span class="badge badge-outline badge-sm badge-primary">Ballots</span>
      </div>
      <div class="mt-4">
        <p class="text-sm font-medium text-base-content/60">Total Votes Cast</p>
        <p class="text-3xl font-bold text-base-content">
          {data.stats.totalVotes.toLocaleString()}
        </p>
      </div>
      <div class="mt-2 flex items-center gap-2 text-xs text-base-content/50">
        <TrendingUp class="size-3" />
        <span>Across all elections</span>
      </div>
    </div>
  </div>

  <!-- Pending Actions -->
  <div class="card bg-base-100 shadow-md ring-1 ring-base-300 transition-transform hover:scale-[1.02] {data.stats.pendingVerification > 0 ? 'bg-warning/5 ring-warning/50' : ''}">
    <div class="card-body p-6">
      <div class="flex items-center justify-between">
        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-warning/10 text-warning">
          <ShieldAlert class="size-6" />
        </div>
        {#if data.stats.pendingVerification > 0}
          <span class="badge animate-pulse badge-sm badge-warning">Action Needed</span>
        {:else}
          <span class="badge badge-ghost badge-sm">All Clear</span>
        {/if}
      </div>
      <div class="mt-4">
        <p class="text-sm font-medium text-base-content/60">Pending Verifications</p>
        <p class="text-3xl font-bold text-base-content">
          {data.stats.pendingVerification}
        </p>
      </div>
      <div class="mt-2 text-xs text-base-content/50">
        {#if data.stats.pendingVerification > 0}
          Members awaiting NRC review
        {:else}
          No pending member reviews
        {/if}
      </div>
    </div>
  </div>
</div>

<!-- Main Content Grid -->
<div class="grid grid-cols-1 gap-8 lg:grid-cols-3">
  <!-- Recent Elections Activity -->
  <div class="card bg-base-100 shadow-md ring-1 ring-base-300 lg:col-span-2">
    <div class="card-body">
      <div class="mb-4 flex items-center justify-between">
        <h2 class="card-title flex items-center gap-2 text-xl">
          <Activity class="size-5 text-primary" />
          Recent Elections
        </h2>
        <a href="/admin/elections" class="btn gap-1 btn-ghost btn-sm">
          View All <ArrowRight class="size-4" />
        </a>
      </div>

      {#if data.recentElections.length === 0}
        <div class="flex flex-col items-center justify-center py-12 text-center">
          <ClipboardCheck class="mb-4 size-12 text-base-content/20" />
          <p class="text-base-content/60">No elections created yet.</p>
          <a href="/admin/elections#create-election" class="btn mt-4 btn-primary btn-sm">Create First Election</a>
        </div>
      {:else}
        <ul class="space-y-3">
          {#each data.recentElections as e (e.id)}
            <li class="flex items-center justify-between rounded-lg bg-base-200/40 p-4 transition-colors hover:bg-base-200">
              <div class="flex items-center gap-4">
                <div class="flex h-10 w-10 items-center justify-center rounded-full bg-base-100 ring-1 ring-base-300">
                  <CalendarClock class="size-5 text-base-content/60" />
                </div>
                <div>
                  <a href="/admin/elections/{e.id}" class="font-semibold text-base-content hover:text-primary hover:underline">
                    {e.title}
                  </a>
                  <p class="text-xs text-base-content/50">
                    {fmt.format(e.startsAt)} → {fmt.format(e.endsAt)}
                  </p>
                </div>
              </div>
              <div class="badge {e.status === 'open' ? 'badge-success' : e.status === 'upcoming' ? 'badge-info' : 'badge-ghost'} gap-1 capitalize">
                {e.status}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>

  <!-- Quick Actions & System Health -->
  <div class="space-y-6">
    <div class="card bg-base-100 shadow-md ring-1 ring-base-300">
      <div class="card-body">
        <h2 class="card-title text-lg">Quick Actions</h2>
        <div class="mt-2 space-y-2">
          <a href="/admin/members?filter=pending" class="btn btn-block justify-start gap-3 btn-outline">
            <UserCheck class="size-4" />
            Review Pending Members
          </a>
          <a href="/admin/elections#create-election" class="btn btn-block justify-start gap-3 btn-primary">
            <CalendarClock class="size-4" />
            Create New Election
          </a>
        </div>
      </div>
    </div>

    <div class="card bg-base-200/50 shadow-sm ring-1 ring-base-300">
      <div class="card-body">
        <h3 class="card-title text-sm font-semibold text-base-content/70">System Information</h3>
        <ul class="mt-2 space-y-2 text-sm">
          <li class="flex justify-between">
            <span class="text-base-content/60">Timezone</span>
            <span class="font-mono text-base-content">Africa/Lusaka</span>
          </li>
          <li class="flex justify-between">
            <span class="text-base-content/60">Database</span>
            <span class="badge gap-1 badge-xs badge-success">Connected</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</div>
