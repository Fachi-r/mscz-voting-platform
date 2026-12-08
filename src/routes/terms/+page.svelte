<script lang="ts">
  import PlaceholderPage from "#lib/components/PlaceholderPage.svelte";
  import { ScrollText } from "@lucide/svelte";
</script>

<PlaceholderPage title="Terms of Service" icon={ScrollText}>
  <div class="space-y-3 text-left">
    <h3 class="font-semibold text-base-content">What to expect:</h3>
    <ul class="list-inside list-disc space-y-1 text-sm text-base-content/60">
      <li>Usage guidelines for the voting portal</li>
      <li>Member responsibilities and obligations</li>
      <li>Compliance with MSCZ regulations</li>
      <li>Account security requirements</li>
    </ul>
  </div>
</PlaceholderPage>
