<!-- src/routes/admin/elections/[id]/+page.svelte -->
<script lang="ts">
  import { enhance, type SubmitFunction } from "$app/forms";
  import {
    AlignEndHorizontal,
    Archive,
    Calendar,
    Check,
    CircleAlert,
    CircleCheck,
    CircleX,
    Clock,
    FilePen,
    Image,
    Info,
    Lock,
    Plus,
    RefreshCw,
    Search,
    Trash,
    TriangleAlert,
    UserPlus,
    Users,
  } from "@lucide/svelte";
  import type { PageProps } from "./$types";

  let { data, form }: PageProps = $props();

  // Auto-fill state variables
  let selectedNrc = $state("");
  let selectedMember = $derived(data.memberPool.find((m) => m.nrc === selectedNrc));

  let givenNames = $state("");
  let surname = $state("");
  let nrc = $state("");
  let msczMembershipNumber = $state("");
  let highestQualification = $state("");
  let image = $state("");

  $effect(() => {
    if (selectedMember) {
      givenNames = selectedMember.givenNames;
      surname = selectedMember.surname;
      nrc = selectedMember.nrc;
      msczMembershipNumber = selectedMember.msczMembershipNumber || "";
      if (selectedMember.highestQualification) highestQualification = selectedMember.highestQualification;
      if (selectedMember.image) image = selectedMember.image;
    }
  });

  function clearForm() {
    selectedNrc = "";
    givenNames = "";
    surname = "";
    nrc = "";
    msczMembershipNumber = "";
    highestQualification = "";
    image = "";
  }

  // Automatically clear state variables after successful native form submission
  const submitCandidate: SubmitFunction = () => {
    return ({ result, update }) => {
      if (result.type === "success") {
        clearForm();
      }
      return update({ reset: true });
    };
  };

  const fmt = new Intl.DateTimeFormat("en-ZM", {
    timeZone: "Africa/Lusaka",
    dateStyle: "medium",
    timeStyle: "short",
  });

  const confirmFirst = (message: string): SubmitFunction => {
    return ({ cancel }) => {
      if (!confirm(message)) cancel();
    };
  };

  type ElectionStatusConfig = {
    class: string;
    icon: typeof FilePen;
  };

  const electionStatusMap: Record<string, ElectionStatusConfig> = {
    draft: { class: "badge-ghost", icon: FilePen },
    scheduled: { class: "badge-info", icon: Clock },
    active: { class: "badge-success", icon: CircleCheck },
    closed: { class: "badge-warning", icon: CircleAlert },
    archived: { class: "badge-neutral", icon: Archive },
  };

  let statusConfig = $derived(getElectionStatusConfig(data.election.status));

  let runoffModal: HTMLDialogElement | null = $state(null);

  function getElectionStatusConfig(status: string): ElectionStatusConfig {
    return (
      electionStatusMap[status.toLowerCase()] || {
        class: "badge-ghost",
        icon: FilePen,
      }
    );
  }

  function getCandidateName(c: { name?: string; surname?: string; givenNames?: string }): string {
    if (c.givenNames && c.surname) return `${c.givenNames} ${c.surname}`;
    return c.name || "Unknown Candidate";
  }
</script>

<svelte:head>
  <title>{data.election.title} · MSCZ Admin</title>
</svelte:head>

<!-- Breadcrumb & Header -->
<div class="mb-8">
  <div class="breadcrumbs mb-4 text-sm text-base-content/60">
    <ul>
      <li><a href="/admin" class="hover:text-primary">Elections</a></li>
      <li class="font-semibold text-base-content">{data.election.title}</li>
    </ul>
  </div>

  <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
    <div>
      <h1 class="flex flex-wrap items-center gap-3 text-3xl font-bold text-base-content">
        {data.election.title}
        <span class={`badge ${statusConfig.class} gap-1 text-sm`}>
          <statusConfig.icon class="size-3" />
          <span class="capitalize">{data.election.status}</span>
        </span>
      </h1>
      {#if data.election.description}
        <p class="mt-2 max-w-3xl text-base-content/70">
          {data.election.description}
        </p>
      {/if}
      <p class="mt-2 flex items-center gap-2 text-sm text-base-content/50">
        <Calendar class="size-4" />
        {fmt.format(data.election.startsAt)} → {fmt.format(data.election.endsAt)} (Africa/Lusaka)
      </p>
    </div>
  </div>
</div>

<!-- Global Form Feedback -->
{#if form?.message}
  <div class="mb-6 alert alert-error shadow-lg" role="alert">
    <CircleAlert class="size-6 shrink-0 stroke-current" />
    <span>{form.message}</span>
  </div>
{/if}

<!-- {#if form?.success} -->
<!--   <div class="mb-6 alert alert-success shadow-lg" role="status"> -->
<!--     <CircleCheck class="size-6 shrink-0 stroke-current" /> -->
<!--     <span>{form.success}</span> -->
<!--   </div> -->
<!-- {/if} -->

<!-- Turnout Stats -->
<div class="card mb-6 border border-base-300 bg-base-100 shadow-md">
  <div class="card-body">
    <h2 class="mb-4 card-title flex items-center gap-2 text-lg">
      <AlignEndHorizontal class="size-5 text-primary" />
      Live Turnout
    </h2>
    <div class="grid grid-cols-1 items-center gap-6 md:grid-cols-3">
      <div class="md:col-span-2">
        <div class="mb-2 flex justify-between text-sm">
          <span class="font-semibold">{data.voters} voted</span>
          <span class="text-base-content/60">of {data.eligible} eligible members</span>
        </div>
        <progress class="progress h-4 w-full progress-primary" value={data.voters} max={data.eligible > 0 ? data.eligible : 1}></progress>
        <div class="mt-1 text-right text-sm font-bold text-primary">
          {data.eligible > 0 ? Math.round((data.voters / data.eligible) * 100) : 0}% Participation
        </div>
      </div>
      <div class="rounded-lg bg-base-200 p-4 text-center">
        <p class="text-xs font-semibold tracking-wider text-base-content/60 uppercase">Status</p>
        <p class="mt-1 text-sm text-base-content/80">
          {data.election.isClosed ? "Voting is closed. Results are published." : "Results remain hidden until the election is officially closed."}
        </p>
      </div>
    </div>
  </div>
</div>

<!-- Locked Warning -->
{#if data.locked && !data.election.isClosed}
  <div class="mb-6 alert alert-warning shadow-md">
    <Lock class="size-6 shrink-0 stroke-current" />
    <div>
      <h3 class="font-bold">Election Locked</h3>
      <div class="text-sm">Ballots have been cast. Positions, candidates, and dates are now locked to protect the integrity of the vote.</div>
    </div>
  </div>
{/if}

<!-- Update Dates (Only if not locked) -->
{#if !data.locked}
  <div class="card mb-6 border border-base-300 bg-base-100 shadow-md">
    <div class="card-body">
      <h2 class="mb-4 card-title text-lg">Update Voting Window</h2>
      <form method="POST" action="?/updateDates" use:enhance>
        <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div class="form-control">
            <label class="label" for="startsAt">
              <span class="label-text font-medium">Opens (Lusaka Time)</span>
            </label>
            <input id="startsAt" name="startsAt" type="datetime-local" value={data.election.startsInput} required class="input-bordered input w-full" />
          </div>
          <div class="form-control">
            <label class="label" for="endsAt">
              <span class="label-text font-medium">Closes (Lusaka Time)</span>
            </label>
            <input id="endsAt" name="endsAt" type="datetime-local" value={data.election.endsInput} required class="input-bordered input w-full" />
          </div>
        </div>
        <div class="card-actions justify-end">
          <button type="submit" class="btn btn-primary btn-sm">
            <RefreshCw class="size-4" />
            Update Dates
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- Positions and Candidates -->
<div class="mb-6">
  <h2 class="mb-4 flex items-center gap-2 text-2xl font-bold text-base-content">
    <Users class="size-6 text-primary" />
    Positions & Candidates
  </h2>

  {#if data.polls.length === 0}
    <div class="alert alert-info">
      <Info class="size-6 shrink-0 stroke-current" />
      <span>No positions have been added to this election yet.</span>
    </div>
  {:else}
    <div class="space-y-6">
      {#each data.polls as poll (poll.id)}
        <div class="card border border-base-300 bg-base-100 shadow-md">
          <div class="card-body">
            <!-- Position Header -->
            <div class="mb-4 flex flex-col justify-between gap-4 border-b border-base-300 pb-4 sm:flex-row sm:items-center">
              <h3 class="m-0 flex items-center gap-2 text-xl font-bold text-base-content">
                {poll.position}
                <span class="badge badge-outline badge-sm font-normal">
                  {poll.maxSelections} seat{poll.maxSelections === 1 ? "" : "s"}
                </span>
              </h3>
              {#if !data.locked}
                <form method="POST" action="?/deletePoll" use:enhance={confirmFirst(`Delete "${poll.position}" and all its candidates? This cannot be undone.`)}>
                  <input type="hidden" name="pollId" value={poll.id} />
                  <button type="submit" class="btn gap-1 btn-error btn-sm">
                    <Trash class="size-4" />
                    Delete Position
                  </button>
                </form>
              {/if}
            </div>

            <!-- Candidates List -->
            {#if poll.candidates.length === 0}
              <p class="mb-4 text-base-content/50 italic">No candidates added yet.</p>
            {:else}
              <div class="mb-4 overflow-x-auto">
                <table class="table table-sm">
                  <thead>
                    <tr class="text-xs text-base-content/60 uppercase">
                      <th>Candidate</th>
                      <th>NRC</th>
                      <th>MSCZ No.</th>
                      <th>Qualification</th>
                      <th>Photo</th>
                      <th class="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each poll.candidates as c (c.id)}
                      <tr class="hover">
                        <td class="text-sm font-medium">{c.name ?? ""}</td>
                        <td class="font-mono text-xs">{c.nrc || "—"}</td>
                        <td class="text-xs">{c.msczMembershipNumber || "—"}</td>
                        <td class="max-w-37.5 truncate text-xs text-base-content/70" title={c.highestQualification}>
                          {c.highestQualification || "—"}
                        </td>
                        <td>
                          {#if c.image}
                            <a href={c.image} target="_blank" class="flex link items-center gap-1 text-xs link-primary">
                              <Image class="size-3" />
                              View
                            </a>
                          {:else}
                            <span class="text-xs text-base-content/30">None</span>
                          {/if}
                        </td>
                        <td class="text-right">
                          {#if !data.locked}
                            <form method="POST" action="?/deleteCandidate" use:enhance={confirmFirst(`Remove candidate "${getCandidateName(c)}"?`)}>
                              <input type="hidden" name="candidateId" value={c.id} />
                              <button type="submit" class="btn btn-ghost text-error btn-xs hover:bg-error/10"> Remove </button>
                            </form>
                          {/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}

            <!-- Add Candidate Form -->
            {#if !data.locked}
              {@const formId = `add-candidate-${poll.id}`}
              <form id={formId} method="POST" action="?/addCandidate" use:enhance={submitCandidate} class="rounded-lg border border-base-300 bg-base-200/50 p-4">
                <input type="hidden" name="pollId" value={poll.id} />

                <!-- Quick Select Dropdown -->
                <div class="mb-6 rounded-lg bg-base-100 p-4 ring-1 ring-base-300">
                  <label class="label py-1" for="member-search-{poll.id}">
                    <span class="label-text flex items-center gap-2 text-sm font-bold text-primary uppercase">
                      <UserPlus class="size-4" /> Quick Select Member
                    </span>
                  </label>
                  <div class="relative">
                    <Search class="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-base-content/40" />
                    <input
                      id="member-search-{poll.id}"
                      list="member-pool-{poll.id}"
                      bind:value={selectedNrc}
                      placeholder="Search by NRC or Name..."
                      class="input-bordered input w-full pl-10"
                      autocomplete="off"
                    />
                    <datalist id="member-pool-{poll.id}">
                      {#each data.memberPool as m}
                        <option value={m.nrc} label={`${m.givenNames} ${m.surname} (${m.nrc})`}></option>
                      {/each}
                    </datalist>
                  </div>
                  {#if selectedMember}
                    <div class="mt-2 flex items-center justify-between text-xs text-success">
                      <span
                        >✓ Auto-filled details for {selectedMember.givenNames}
                        {selectedMember.surname}</span
                      >
                      <button type="button" class="btn btn-ghost text-error btn-xs" onclick={clearForm}> Clear </button>
                    </div>
                  {/if}
                </div>

                <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  <div class="form-control">
                    <label class="label py-1" for="givenNames-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">Given Names</span>
                    </label>
                    <input name="givenNames" bind:value={givenNames} required placeholder="e.g., Jane" class="input-bordered input w-full input-sm" />
                  </div>

                  <div class="form-control">
                    <label class="label py-1" for="surname-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">Surname</span>
                    </label>
                    <input name="surname" bind:value={surname} required placeholder="e.g., Mwamba" class="input-bordered input w-full input-sm" />
                  </div>

                  <div class="form-control">
                    <label class="label py-1" for="nrc-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">NRC</span>
                    </label>
                    <input name="nrc" bind:value={nrc} required placeholder="123456/78/1" class="input-bordered input w-full font-mono input-sm" />
                  </div>

                  <div class="form-control">
                    <label class="label py-1" for="msczMembershipNumber-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">MSCZ Membership No.</span>
                    </label>
                    <input name="msczMembershipNumber" bind:value={msczMembershipNumber} required placeholder="e.g., MSCZ-2024-001" class="input-bordered input w-full input-sm" />
                  </div>

                  <div class="form-control">
                    <label class="label py-1" for="highestQualification-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">Highest Qualification</span>
                    </label>
                    <input name="highestQualification" bind:value={highestQualification} required placeholder="e.g., Bachelor of Laws" class="input-bordered input w-full input-sm" />
                  </div>

                  <div class="form-control">
                    <label class="label py-1" for="image-{poll.id}">
                      <span class="label-text text-xs font-semibold uppercase">Photo URL (Optional)</span>
                    </label>
                    <input name="image" type="url" bind:value={image} placeholder="https://example.com/photo.jpg" class="input-bordered input w-full input-sm" />
                  </div>
                </div>

                <div class="flex justify-end">
                  <button type="submit" class="btn gap-1 btn-primary btn-sm">
                    <Plus class="size-4" />
                    Add Candidate
                  </button>
                </div>
              </form>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Add Position Form -->
  {#if !data.locked}
    <div class="card mt-6 border border-dashed border-base-300 bg-base-100 shadow-md">
      <div class="card-body">
        <h3 class="mb-4 card-title text-base">Add New Position</h3>
        <form method="POST" action="?/addPoll" use:enhance>
          <div class="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
            <div class="form-control md:col-span-7">
              <label for="position" class="label py-1">
                <span class="label-text font-medium">Position Title</span>
              </label>
              <input id="position" name="position" required maxlength="100" placeholder="e.g., Committee Member" class="input-bordered input w-full" />
            </div>
            <div class="form-control md:col-span-3">
              <label for="maxSelections" class="label py-1">
                <span class="label-text font-medium">Seats Available</span>
              </label>
              <input id="maxSelections" name="maxSelections" type="number" min="1" max="20" value="1" class="input-bordered input w-full" />
            </div>
            <div class="md:col-span-2">
              <button type="submit" class="btn w-full gap-1 btn-primary">
                <Plus class="size-4" />
                Add Position
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  {/if}
</div>

<!-- Close Election (Danger Zone) -->
{#if !data.election.isClosed}
  <div class="card mb-6 border border-error/20 bg-error/5 shadow-sm">
    <div class="card-body">
      <h2 class="card-title flex items-center gap-2 text-error">
        <TriangleAlert class="size-6" />
        Close Election
      </h2>
      <p class="max-w-3xl text-base-content/80">
        Closing ends voting immediately and publishes the results. <strong>This action cannot be undone.</strong>
        {#if data.election.status === "ended"}
          <span class="mt-2 block font-medium text-error"> The voting window has already ended. You should close it now to reveal results. </span>
        {/if}
      </p>
      <div class="mt-2 card-actions justify-end">
        <form method="POST" action="?/close" use:enhance={confirmFirst("⚠️ CLOSE ELECTION? Voting will end immediately and results will be revealed. This CANNOT be undone.")}>
          <button type="submit" class="btn gap-2 btn-error">
            <CircleX class="size-5" />
            Close Election & Reveal Results
          </button>
        </form>
      </div>
    </div>
  </div>
{/if}

<!-- Results Section -->
{#if data.results}
  <div class="mb-6">
    <h2 class="mb-4 flex items-center gap-2 text-2xl font-bold text-base-content">
      <CircleCheck class="size-6 text-success" />
      Official Results
    </h2>

    <!-- Integrity Warnings -->
    {#if data.results.some((res) => res.tie)}
      <div class="my-4 alert alert-warning">
        <TriangleAlert class="size-6 shrink-0 stroke-current" />
        <div class="flex flex-1 items-center justify-between gap-4">
          <span>
            <strong>Tie Detected:</strong> A runoff election is needed for one or more of the contested positions.
          </span>
          <button
            class="btn border-warning-content btn-outline text-warning-content btn-sm btn-warning"
            onclick={() => {
              if (!runoffModal) return;
              runoffModal.showModal();
            }}
          >
            Create Runoff
          </button>
        </div>
      </div>

      <!-- Runoff Modal -->
      <dialog bind:this={runoffModal} class="modal">
        <div class="modal-box">
          <h3 class="text-lg font-bold">Create Runoff Election</h3>
          <p class="py-4 text-sm text-base-content/70">
            This will create a new election for the tied candidates in <strong>{data.election.title}</strong>. The parent election must remain closed.
          </p>
          <form method="POST" action="?/createRunoff" use:enhance class="space-y-4">
            <input type="hidden" name="parentElectionId" value={data.election.id} />

            <div class="form-control">
              <label class="label" for="runoff_title">
                <span class="label-text font-semibold">Runoff Title (Optional)</span>
              </label>
              <input id="runoff_title" name="title" type="text" placeholder="{data.election.title} (Runoff)" class="input-bordered input w-full" />
            </div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div class="form-control">
                <label class="label" for="runoff_startsAt">
                  <span class="label-text font-semibold">Opens</span>
                </label>
                <input id="runoff_startsAt" name="startsAt" type="datetime-local" required class="input-bordered input w-full" />
              </div>
              <div class="form-control">
                <label class="label" for="runoff_endsAt">
                  <span class="label-text font-semibold">Closes</span>
                </label>
                <input id="runoff_endsAt" name="endsAt" type="datetime-local" required class="input-bordered input w-full" />
              </div>
            </div>

            {#if form?.message && form?.parentElectionId === data.election.id}
              <div class="alert text-sm alert-error">
                <CircleAlert class="size-4" />
                <span>{form.message}</span>
              </div>
            {/if}

            <div class="modal-action">
              <button
                type="button"
                class="btn btn-ghost"
                onclick={() => {
                  if (!runoffModal) return;
                  runoffModal.close();
                }}
              >
                Cancel
              </button>
              <button type="submit" class="btn btn-primary">
                <RefreshCw class="size-4" /> Create Runoff
              </button>
            </div>
          </form>
        </div>
        <form method="dialog" class="modal-backdrop">
          <button>close</button>
        </form>
      </dialog>
    {/if}

    <div class="space-y-6">
      {#each data.results as r (r.pollId)}
        <div class="card border border-base-300 bg-base-100 shadow-md">
          <div class="card-body">
            <div class="mb-2 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h3 class="text-xl font-bold text-base-content">{r.position}</h3>
              <div class="flex gap-2">
                <span class="badge badge-outline">{r.ballots} voter{r.ballots === 1 ? "" : "s"}</span>
                <span class="badge badge-outline">{r.seats} seat{r.seats === 1 ? "" : "s"}</span>
                {#if r.abstentions !== null}
                  <span class="badge badge-ghost">{r.abstentions} abstained</span>
                {/if}
              </div>
            </div>

            <!-- Results Table -->
            <div class="overflow-x-auto">
              <table class="table">
                <thead>
                  <tr class="bg-base-200">
                    <th class="font-semibold">Candidate</th>
                    <th class="text-right font-semibold">Votes</th>
                    <th class="text-right font-semibold">% of Voters</th>
                    <th class="text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {#each r.rows as row (row.id)}
                    <tr class="hover {row.status === 'elected' ? 'bg-success/5' : ''}">
                      <td class="font-medium {row.status === 'elected' ? 'text-success' : ''}">
                        {row.name}
                      </td>
                      <td class="text-right font-mono">{row.votes}</td>

                      <td class="text-right font-mono text-base-content/70">
                        <div class="flex items-center gap-3">
                          <div class="flex-1">
                            <progress class="progress {row.status === 'elected' ? 'progress-success' : 'progress-primary'} h-2 w-full" value={row.pct} max="100"></progress>
                          </div>
                          <span class="w-12 text-right font-mono text-sm text-base-content/70">
                            {row.pct}%
                          </span>
                        </div>
                      </td>
                      <td class="text-center">
                        {#if row.status === "elected"}
                          <span class="badge gap-1 badge-success">
                            <Check class="size-3" stroke-width="3" />
                            Elected
                          </span>
                        {:else if row.status === "tied"}
                          <span class="badge gap-1 badge-warning">
                            <CircleAlert class="size-3" />
                            Tied
                          </span>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      {/each}
    </div>
  </div>
{/if}
