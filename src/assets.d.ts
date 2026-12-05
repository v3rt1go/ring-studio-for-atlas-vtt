// Images esbuild bundles into main.js as data URLs (`esbuild.config.mjs`): a plugin ships no other files.
declare module '*.webp' {
  const url: string;
  export default url;
}

