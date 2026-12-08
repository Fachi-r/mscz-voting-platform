<script lang="ts">
  import PlaceholderPage from "#lib/components/PlaceholderPage.svelte";
  import { CircleCheck, FingerprintPattern, Receipt } from "@lucide/svelte";
</script>

<PlaceholderPage title="Voter Receipt" icon={Receipt}>
  <div class="space-y-4 text-left">
    <!-- Success confirmation -->
    <div class="alert alert-success">
      <CircleCheck class="size-5 shrink-0" />
      <div>
        <p class="font-bold text-base-content">Your vote has been securely recorded.</p>
        <p class="text-xs">Timestamp: {new Date().toLocaleString()}</p>
      </div>
    </div>

    <p class="text-base-content/70">
      We are currently finalizing the visual layout and cryptographic hash formatting of your
      official voter receipt, pending MSCZ's official guidelines on ballot verifiability.
    </p>

    <div class="mockup-code w-full border border-base-300 bg-base-200 text-sm">
      <pre data-prefix="$"><span class="text-success">Status:</span> Ballot Encrypted & Cast</pre>
      <pre data-prefix=">"><span class="text-warning">Receipt ID:</span> Pending Generation...</pre>
      <pre data-prefix=">" class="text-warning"><span class="text-base-content/50"
          >Awaiting MSCZ cryptographic parameters</span
        ></pre>
    </div>

    <p class="flex items-center justify-center gap-1.5 text-center text-xs text-base-content/50">
      <FingerprintPattern class="size-4" />
      Your vote remains strictly anonymous and is mathematically sealed.
    </p>
  </div>
</PlaceholderPage>
