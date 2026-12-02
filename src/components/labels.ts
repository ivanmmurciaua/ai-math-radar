export const STATUS = {
  solved:    { label: 'Solved',     color: 'var(--solved)' },
  open:      { label: 'Open',      color: 'var(--open)' },
  claimed:   { label: 'Claimed',    color: 'var(--claimed)' },
  partial:   { label: 'Partial progress', color: 'var(--partial)' },
  broken:    { label: 'Broken',       color: 'var(--disproved)' },
  disproved: { label: 'Disproved',     color: 'var(--disproved)' },
} as const;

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
