/** Internal link that respects `base` (on GitHub Pages the site lives under /<repo>/). */
export const url = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
