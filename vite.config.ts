import tailwindcss from "@tailwindcss/vite";
import adapter from "@sveltejs/adapter-auto";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));

  return {
    staged: {
      "*": "vp check --fix",
    },
    lint: {
      plugins: ["oxc", "typescript", "unicorn"],
      jsPlugins: [
        "eslint-plugin-svelte",
        {
          name: "vite-plus",
          specifier: "vite-plus/oxlint-plugin",
        },
      ],
      categories: {
        correctness: "warn",
      },
      env: {
        builtin: true,
        browser: true,
        node: true,
      },
      ignorePatterns: [
        "**/node_modules",
        "**/.output",
        "**/.vercel",
        "**/.netlify",
        "**/.wrangler",
        ".svelte-kit",
        "build",
        "**/.DS_Store",
        "**/Thumbs.db",
        "**/.env",
        "**/.env.*",
        "!**/.env.example",
        "!**/.env.test",
        "**/vite.config.js.timestamp-*",
        "**/vite.config.ts.timestamp-*",
      ],
      overrides: [
        {
          files: ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"],
          rules: {
            "constructor-super": "off",
            "getter-return": "off",
            "no-class-assign": "off",
            "no-const-assign": "off",
            "no-dupe-class-members": "off",
            "no-dupe-keys": "off",
            "no-func-assign": "off",
            "no-import-assign": "off",
            "no-new-native-nonconstructor": "off",
            "no-obj-calls": "off",
            "no-redeclare": "off",
            "no-setter-return": "off",
            "no-this-before-super": "off",
            "no-undef": "off",
            "no-unreachable": "off",
            "no-unsafe-negation": "off",
            "no-var": "error",
            "no-with": "off",
            "prefer-const": "error",
            "prefer-rest-params": "error",
            "prefer-spread": "error",
          },
        },
        {
          files: ["*.svelte", "**/*.svelte"],
          rules: {
            "no-inner-declarations": "off",
            "no-self-assign": "off",
          },
          jsPlugins: ["eslint-plugin-svelte"],
          globals: {
            $state: "readonly",
            $derived: "readonly",
            $effect: "readonly",
            $props: "readonly",
            $bindable: "readonly",
            $inspect: "readonly",
            $host: "readonly",
          },
        },
      ],
      options: {
        typeAware: true,
        typeCheck: true,
      },
    },
    fmt: {
      singleQuote: false,
      sortPackageJson: true,
      sortTailwindcss: {
        stylesheet: "./src/routes/layout.css",
      },
      svelte: {},
      associations: [
        {
          files: ["*.svelte"],
          language: "svelte",
        },
      ],
      ignorePatterns: [
        "package-lock.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lock",
        "bun.lockb",
        "/static/",
      ],
    },
    plugins: lazyPlugins(() => [
      tailwindcss(),
      sveltekit({
        compilerOptions: {
          // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
          runes: ({ filename }) =>
            filename.split(/[/\\]/).includes("node_modules") ? undefined : true,
        },

        // adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
        // If your environment is not supported, or you settled on a specific environment, switch out the adapter.
        // See https://svelte.dev/docs/kit/adapters for more information about adapters.
        adapter: adapter(),
      }),
    ]),

    test: {
      expect: { requireAssertions: true },
      projects: [
        {
          extends: "./vite.config.ts",
          test: {
            name: "server",
            environment: "node",
            include: ["tests/**/*.{test,spec}.{js,ts}"],
            exclude: ["tests/**/*.svelte.{test,spec}.{js,ts}"],
            globalSetup: ["tests/global-setup.ts"],
            setupFiles: ["tests/setup.ts"],
            // All integration files share ONE database and TRUNCATE it: files must not run in parallel.
            fileParallelism: false,
            testTimeout: 20_000,
            hookTimeout: 30_000,
            env: { DATABASE_URL: process.env.DATABASE_URL },
          },
        },
      ],
    },

    server: {
      allowedHosts: true,
    },
  };
});
