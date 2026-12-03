/** One entry of the daily feed. Written by scripts/track.mjs, scripts/inbox.mjs and the Claude agent. */
export interface FeedItem {
  id: string;                 // stable hash of the url
  date: string;               // YYYY-MM-DD when it was detected
  problems: string[];         // slugs of affected problems ([] = general)
  source: 'arxiv' | 'eprint' | 'formal-conjectures' | 'google-blog' | 'industry' | 'github' | 'openai-math' | 'anthropic-formal-math' | 'lean-zulip' | 'web' | 'x' | 'inbox';
  url: string;
  title: string;
  summary: string;            // 1–3 sentences in English
  signal: 'breakthrough' | 'progress' | 'formalization' | 'retraction' | 'discussion' | 'noise';
  riskDelta?: number;         // how much it moves the gauge (+/-), proposed by the agent
  addedBy: 'action' | 'claude' | 'user';
}
