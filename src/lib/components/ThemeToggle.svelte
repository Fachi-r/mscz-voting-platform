<script>
  import { Moon, Sun } from "@lucide/svelte";
  const darkTheme = "corporate";
</script>

<!-- Theme Toggle -->
<div class="flex px-4">
  <label for="theme-controller">
    <label class="swap swap-rotate">
      <!-- this hidden checkbox controls the state -->
      <input id="theme-controller" name="theme-controller" type="checkbox" class="theme-controller" value={darkTheme} />

      <!-- Swap icons -->
      <Sun class="swap-on size-6" />
      <Moon class="swap-off size-6" />
    </label>
  </label>
</div>
