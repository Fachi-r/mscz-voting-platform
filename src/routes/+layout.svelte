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

  const title = "MSCZ Voting Portal | 2026 NGB Elections";
  const ogImage = "/og-twitter-v2.png";
  const baseUrl = "https://mscz-voting-platform.vercel.app";
</script>

<svelte:head>
  <!-- Icons and Manifest -->
  <link rel="icon" href="/favicon.ico" sizes="48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />

  <!-- Primary SEO Meta Tags -->
  <link rel="canonical" href={baseUrl} />
  <meta name="description" content="Official voting portal for the 2026 Media Self-Regulation Council of Zambia (MSCZ) National Governing Council Elections, administered by FODEP." />

  <!-- Open Graph (Facebook, LinkedIn, Discord, Slack) -->
  <meta property="og:image" content={`${baseUrl}${ogImage}`} />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content={baseUrl} />
  <meta property="og:title" content={title} />
  <meta property="og:site_name" content="MSCZ Voting Portal" />
  <meta property="og:description" content="Cast your ballot in the 2026 Media Self-Regulation Council of Zambia (MSCZ) National Governing Council Elections. Administered by FODEP." />

  <!-- Twitter / X Cards -->
  <meta name="twitter:image" content={`${baseUrl}${ogImage}`} />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:url" content={baseUrl} />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content="Secure online voting portal for the 2026 MSCZ National Governing Council (NGB) Elections, administered by FODEP." />
</svelte:head>

<Navbar user={data.user as User} />

<main>
  {@render children()}
</main>
