<script lang="ts">
  import Navbar from "#lib/components/Navbar.svelte";
  import type { User } from "better-auth/types";
  import type { LayoutProps } from "./$types";
  import "./layout.css";
  import { onMount } from "svelte";
  import { mountVercelToolbar } from "@vercel/toolbar/vite";
  import { dev } from "$app/env";

  let { data, children }: LayoutProps = $props();

  if (dev) {
    onMount(() => mountVercelToolbar());
  }

  const pageTitle = "MSCZ Voting Portal | 2026 NGB Elections";
  const url = "https://mscz-voting-platform.vercel.app";
  const ogImage = "/og-twitter-v2.png";
</script>

<Navbar user={data.user as User} />

<main>
  {@render children()}
</main>
