<script lang="ts">
  import PlaceholderPage from "#lib/components/PlaceholderPage.svelte";
  import { Lock } from "@lucide/svelte";
</script>

<PlaceholderPage title="Privacy Policy" icon={Lock}>
  <div class="space-y-3 text-left">
    <h3 class="font-semibold text-base-content">What we'll cover:</h3>
    <ul class="list-inside list-disc space-y-1 text-sm text-base-content/60">
      <li>How we collect and protect your personal data</li>
      <li>MSCZ membership verification process</li>
      <li>Data retention and deletion policies</li>
      <li>Your rights regarding your information</li>
    </ul>
  </div>
</PlaceholderPage>
