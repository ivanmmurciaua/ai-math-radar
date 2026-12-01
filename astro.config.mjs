import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  // On GitHub Pages deploy.yml passes SITE=https://<user>.github.io and BASE=/<repo>; locally, the root.
  site: process.env.SITE ?? 'http://localhost:4321',
  base: process.env.BASE ?? '/',
  integrations: [mdx(), react()],
  markdown: {
    // Astro 7 defaults to Sätteri; LaTeX ($…$) needs the unified pipeline with remark-math + KaTeX.
    processor: unified({ remarkPlugins: [remarkMath], rehypePlugins: [rehypeKatex] }),
  },
});
