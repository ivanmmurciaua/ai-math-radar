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
    // why that number: a TL;DR of one or two sentences, shown under the gauge and in tooltips
    riskNote: z.string().max(240),
    riskDetail: z.string().optional(),       // the full reasoning, shown folded under "Why this number"
    // Inferences we are waiting to confirm (owner's framing): from evidence X, Y, Z we infer something,
    // so we wait for W; if W happens, the gauge moves as `then` says. Nothing moves before W.
    watchFor: z.array(z.object({
      inference: z.string().max(200),        // what we infer today, e.g. "the weakness hits curves of 256 bits or less"
      label: z.string().max(40),             // short scenario name, e.g. "P-256 / secp256k1 named"
      waitShort: z.string().max(32),         // what we wait for, a few words, e.g. "a named curve"
      to: z.number().min(0).max(100),        // the page gauge if the scenario happens (the current value if it does not move)
      because: z.array(z.object({
        text: z.string().max(200),
        url: z.string().url().optional(),
        stance: z.enum(['for', 'against']).default('for'), // argues for or against the inference
        level: z.enum(['A', 'B', 'C', 'D', 'E']),          // source quality: A primary result (3), B official statement (2), C expert opinion (1), D press/anonymous (0.5), E rumour (0)
        indirect: z.boolean().default(false),              // solid source that does not directly support this inference: weight halved
      })).min(1),
      awaiting: z.string().max(200),         // W: what would confirm it
      then: z.string().max(160),             // the move if W happens, e.g. "P-256 and secp256k1 to 85"
      variants: z.array(z.string()).default([]), // variant names it would move (marked in the table)
      variantTo: z.record(z.string(), z.number()).optional(), // variant name -> its risk if the scenario happens
    })).default([]),
    // Concrete variants of the problem (curves, key sizes, parameter sets) whose risk differs
    variants: z.array(z.object({
      name: z.string(),                      // e.g. "P-256 (secp256r1)"
      usedIn: z.string(),                    // where it is deployed, short
      security: z.string().optional(),       // e.g. "128-bit classical"
      status: z.enum(['solved', 'open', 'claimed', 'disproved', 'partial', 'broken']).default('open'),
      risk: z.number().min(0).max(100),
      note: z.string().max(200),             // one line, why this variant differs
      source: z.string().url().optional(),
    })).default([]),
    year: z.object({ posed: z.number(), solved: z.number().optional() }),
    solvers: z.array(z.string()).default([]),
    leanGraph: z.string().optional(),        // name of src/data/lean/<x>.json
    sources: z.array(z.object({ label: z.string(), url: z.string().url() })).default([]),
    timeline: z.array(z.object({ date: z.string(), text: z.string() })).default([]),
    tags: z.array(z.string()).default([]),
  }),
});

export const collections = { problems };
