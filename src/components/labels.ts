export const STATUS = {
  solved:    { label: 'Solved',     color: 'var(--solved)',
    help: 'The statement was proved true. The verification level says how far that proof has been checked.' },
  disproved: { label: 'Disproved',  color: 'var(--disproved)',
    help: 'The statement was proved false: what people expected turned out not to hold (for example the Exponential Time Hypothesis).' },
  broken:    { label: 'Broken',     color: 'var(--disproved)',
    help: 'Cryptography only: a scheme or security assumption fell to an attack and should not be used (for example HAWK).' },
  claimed:   { label: 'Claimed',    color: 'var(--claimed)',
    help: 'Someone says it is solved, but the proof has not been fully checked or accepted yet.' },
  partial:   { label: 'Partial progress', color: 'var(--partial)',
    help: 'Real progress on part of the problem; the full question is still open.' },
  open:      { label: 'Open',       color: 'var(--open)',
    help: 'Unsolved, with no serious candidate proof.' },
} as const;

/** The break-risk gauge (0–100): how close a problem is to being settled, one way or the other. */
export const RISK_BANDS = [
  { min: 100, word: 'settled', color: 'var(--solved)',
    help: 'It has fallen: solved, disproved or broken, with a proof that is accepted or verified in Lean.' },
  { min: 70, word: 'hot', color: 'var(--claimed)',
    help: 'A serious claimed proof or attack exists, or the frontier moved a lot recently.' },
  { min: 35, word: 'warm', color: 'var(--partial)',
    help: 'Steady partial progress, but nobody is close to the full answer.' },
  { min: 0, word: 'cold', color: 'var(--open)',
    help: 'Nobody seems close.' },
] as const;
export const riskBand = (value: number) => RISK_BANDS.find((b) => value >= b.min)!;

export const VERIFICATION = {
  'peer-reviewed': { label: 'Peer reviewed', color: 'var(--v-peer)',
    help: 'Published and accepted by the community after review.' },
  'lean-verified': { label: 'Lean verified', color: 'var(--v-lean)',
    help: 'A computer has checked the whole proof against the statement. What remains is checking that the statement says what we think it says.' },
  'lean-partial':  { label: 'Partly in Lean', color: 'var(--v-lean-partial)',
    help: 'Part of the proof is formalized; the rest relies on the manuscript.' },
  manuscript:      { label: 'Manuscript only', color: 'var(--v-manuscript)',
    help: 'A written proof exists, but nobody has verified it yet. It may contain errors.' },
  none:            { label: 'No proof', color: 'var(--v-none)',
    help: 'There is no serious candidate proof.' },
} as const;

export type Status = keyof typeof STATUS;
export type Verification = keyof typeof VERIFICATION;

/** Words used by independent replays (cert-machine) and what they mean here. */
export const REPLAY = {
  CERTIFIED: { color: 'var(--solved)', help: 'The replay rebuilt the published Lean proof and both kernels accepted it against the stated theorem.' },
  REFUSED:   { color: 'var(--open)', help: 'The replay could not confirm the claim: a job failed or was stopped (memory, time, cost). Not a refutation.' },
  REFUTED:   { color: 'var(--disproved)', help: 'The replay found the claim false, with the object that breaks it.' },
  PARTIAL:   { color: 'var(--partial)', help: 'Part of the claim was confirmed.' },
  MIXED:     { color: 'var(--claimed)', help: 'Some parts confirmed, others not.' },
  OTHER:     { color: 'var(--muted)', help: 'See the record for what this verdict means.' },
} as const;

/** One-line summary of the replay of a problem's headline result, for the tier list. */
export const REPLAY_HEADLINE = {
  certified: { text: 'replayed ✓', color: 'var(--solved)', help: 'An independent replay rebuilt the headline Lean proof and both kernels accepted it.' },
  partial: { text: 'replayed (partly)', color: 'var(--partial)', help: 'An independent replay confirmed part of the headline result; other checks were not run or not confirmed.' },
  'not-confirmed': { text: 'replay not confirmed', color: 'var(--muted)', help: 'An independent replay was attempted but could not confirm the headline result (job failed or stopped).' },
  refuted: { text: 'replay refuted', color: 'var(--disproved)', help: 'An independent replay found the headline claim false.' },
} as const;
