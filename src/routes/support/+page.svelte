<script lang="ts">
  import PlaceholderPage from "#lib/components/PlaceholderPage.svelte";
  import { LifeBuoy, Mail, Phone } from "@lucide/svelte";
</script>

<PlaceholderPage title="Technical Support" icon={LifeBuoy}>
  <div class="mx-auto w-full max-w-sm space-y-4 text-left">
    <p class="text-center text-sm text-base-content/60">
      Our comprehensive FAQ and automated ticketing system are currently being drafted. In the
      meantime, please reach out through the following official channels:
    </p>

    <div class="stats w-full stats-vertical border border-base-300 bg-base-200/50 shadow-sm">
      <div class="stat place-items-center">
        <div class="stat-title text-xs">Email Support</div>
        <div class="stat-value flex items-center gap-2 text-lg text-primary">
          <Mail class="size-5" />
          support@mscz.org.zm
        </div>
        <div class="stat-desc">Response within 1-2 business days</div>
      </div>

      <div class="stat place-items-center">
        <div class="stat-title text-xs">Voter Hotline</div>
        <div class="stat-value flex items-center gap-2 text-lg text-secondary">
          <Phone class="size-5" />
          +260 211 123 456
        </div>
        <div class="stat-desc">Mon - Fri, 08:00 - 17:00 CAT</div>
      </div>
    </div>

    <p class="text-center text-xs text-base-content/40 italic">
      * Official SLAs and escalation matrices are pending final approval from the MSCZ oversight
      committee.
    </p>
  </div>
</PlaceholderPage>
