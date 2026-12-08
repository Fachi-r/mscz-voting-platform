<script lang="ts">
  import PlaceholderPage from "#lib/components/PlaceholderPage.svelte";
  import { ClipboardCheck, Database, ShieldAlert } from "@lucide/svelte";
</script>

<PlaceholderPage title="Audit & Compliance Dashboard" icon={ClipboardCheck}>
  <div class="space-y-4 text-left">
    <p class="text-base-content/70">
      The comprehensive audit dashboard is currently undergoing final compliance verification by the
      Media Self-Regulation Council of Zambia (MSCZ) to ensure strict adherence to electoral data
      privacy laws.
    </p>

    <h3 class="mt-6 flex items-center gap-2 font-semibold text-base-content">
      <Database class="size-4" />
      Once approved, this dashboard will provide:
    </h3>
    <ul class="list-inside list-disc space-y-1 text-sm text-base-content/60">
      <li>Immutable cryptographic logs of all cast ballots</li>
      <li>Real-time database integrity checksums</li>
      <li>Returning officer access and authentication trails</li>
      <li>Exportable compliance reports for independent observers</li>
    </ul>
  </div>
</PlaceholderPage>
