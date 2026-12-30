/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
  // the default differs between dev and build, and the prerendered page must carry the same class names as the bundle
  compilerOptions: { cssHash: ({ hash, filename }) => `s-${hash(filename)}` },
}
