/** Anchor slug of a variant: lowercase, every run outside [a-z0-9] becomes "-", ends trimmed. */
export const variantSlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** DOM id of a variant row, and the fragment that links to it. */
export const variantId = (name: string) => `v-${variantSlug(name)}`;

/** Absolute URL for a site path (adds the base), for og:image and share links. */
export const absUrl = (path: string, site: URL | string | undefined) =>
  new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`, site ?? 'http://localhost:4321').href;
