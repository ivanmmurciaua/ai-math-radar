import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * One page per problem or algorithm.
 * The MDX body holds the four levels inside <Level id="eli5|eli18|tech|lean">.
 */
const problems = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/problems' }),
  schema: z.object({
    title: z.string(),
    short: z.string(),                       // one line for the card
    kind: z.enum(['millennium', 'famous', 'algorithm', 'complexity']),
    area: z.string(),                        // topology, number theory…
    status: z.enum(['solved', 'open', 'claimed', 'disproved', 'partial', 'broken']), // broken: a cryptographic scheme or assumption that fell
    // Verification level of the strongest claim that exists today
    verification: z.enum(['peer-reviewed', 'lean-verified', 'lean-partial', 'manuscript', 'none']),
    breakRisk: z.number().min(0).max(100),   // 0 = nobody close, 100 = already broken
    riskNote: z.string(),                    // why that number
    year: z.object({ posed: z.number(), solved: z.number().optional() }),
    solvers: z.array(z.string()).default([]),
    leanGraph: z.string().optional(),        // name of src/data/lean/<x>.json
    sources: z.array(z.object({ label: z.string(), url: z.string().url() })).default([]),
    timeline: z.array(z.object({ date: z.string(), text: z.string() })).default([]),
    tags: z.array(z.string()).default([]),
  }),
});

export const collections = { problems };
