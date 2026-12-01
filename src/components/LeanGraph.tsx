import { useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';

/**
 * Dependency graph of a Lean formalization.
 * An edge A → B means "B is proved using A".
 */
export type LeanNodeKind = 'axiom' | 'def' | 'lemma' | 'theorem' | 'main' | 'gap' | 'mathlib';

export interface LeanNode {
  id: string;
  label: string;        // short name drawn on the node
  kind: LeanNodeKind;
  plain: string;        // what it says, in plain English
  lean?: string;        // Lean 4 snippet
  ref?: string;         // real name in Mathlib/project, e.g. `Nat.Prime.two_le`
}
export interface LeanGraphData {
  title: string;
  note?: string;        // caveat: "teaching sketch" vs "extracted from the real project"
  nodes: LeanNode[];
  edges: { from: string; to: string }[];
}

const KIND: Record<LeanNodeKind, { label: string; color: string; shape: cytoscape.Css.NodeShape }> = {
  mathlib: { label: 'Already in Mathlib', color: '#64748b', shape: 'round-rectangle' },
  axiom:   { label: 'Axiom / base', color: '#a78bfa', shape: 'diamond' },
  def:     { label: 'Definition',    color: '#7cc4ff', shape: 'round-rectangle' },
  lemma:   { label: 'Lemma',          color: '#94a3b8', shape: 'ellipse' },
  theorem: { label: 'Theorem',       color: '#4ade80', shape: 'ellipse' },
  main:    { label: 'Main result', color: '#f5c451', shape: 'star' },
  gap:     { label: 'Gap (sorry / open)', color: '#f472b6', shape: 'octagon' },
};

/**
 * Layered layout: layer = longest path from a source (basics on top, result at the bottom).
 * Within a layer, nodes are sorted by the barycenter of their parents to reduce edge crossings.
 */
function layered(data: LeanGraphData, width: number) {
  const parents = new Map<string, string[]>(data.nodes.map((n) => [n.id, []]));
  for (const e of data.edges) parents.get(e.to)?.push(e.from);
  const level = new Map<string, number>();
  const depth = (id: string, seen = new Set<string>()): number => {
    if (level.has(id)) return level.get(id)!;
    if (seen.has(id)) return 0; // cycle: should not happen, but never hang the browser
    seen.add(id);
    const ps = parents.get(id) ?? [];
    const d = ps.length ? 1 + Math.max(...ps.map((p) => depth(p, seen))) : 0;
    level.set(id, d);
    return d;
  };
  data.nodes.forEach((n) => depth(n.id));
  const rows: string[][] = [];
  data.nodes.forEach((n) => (rows[level.get(n.id)!] ??= []).push(n.id));
  // tighter rows for deep graphs so the canvas stays under ~950 px tall
  const ROW = Math.max(58, Math.min(86, 870 / Math.max(rows.length - 1, 1)));
  const x = new Map<string, number>();
  const pos: Record<string, { x: number; y: number }> = {};
  rows.forEach((row, r) => {
    if (r > 0) {
      const bary = (id: string) => {
        const ps = (parents.get(id) ?? []).map((p) => x.get(p)!).filter((v) => v !== undefined);
        return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : width / 2;
      };
      row.sort((a, b) => bary(a) - bary(b));
    }
    const gap = width / (row.length + 1);
    row.forEach((id, i) => {
      x.set(id, gap * (i + 1));
      pos[id] = { x: gap * (i + 1), y: 40 + r * ROW };
    });
  });
  return { pos, height: 80 + (rows.length - 1) * ROW };
}

export default function LeanGraph({ data }: { data: LeanGraphData }) {
  const box = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<LeanNode | null>(data.nodes.find((n) => n.kind === 'main') ?? null);

  useEffect(() => {
    if (!box.current) return;
    const { pos, height } = layered(data, Math.max(box.current.clientWidth, 320));
    box.current.style.height = `${Math.max(height, 360)}px`;
    const cy = cytoscape({
      container: box.current,
      elements: [
        ...data.nodes.map((n) => ({ data: { ...n, color: KIND[n.kind].color, shape: KIND[n.kind].shape } })),
        ...data.edges.map((e, i) => ({ data: { id: `e${i}`, source: e.from, target: e.to } })),
      ],
      layout: { name: 'preset', positions: (n: any) => pos[n.id()], padding: 24 },
      userZoomingEnabled: false, // the wheel should scroll the page, not zoom
      wheelSensitivity: 0.2,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'background-color': 'data(color)',
            shape: 'data(shape)' as any,
            width: 26, height: 26,
            color: '#e6e9ef',
            'font-size': 11,
            'font-family': 'ui-monospace, monospace',
            'text-valign': 'bottom', 'text-margin-y': 6,
            'text-wrap': 'wrap', 'text-max-width': '130px',
            'text-outline-color': '#0e1116', 'text-outline-width': 3,
          },
        },
        { selector: 'node[kind = "main"]', style: { width: 40, height: 40, 'font-size': 13, 'font-weight': 'bold' } },
        { selector: 'node:selected', style: { 'border-width': 3, 'border-color': '#ffffff' } },
        {
          selector: 'edge',
          style: {
            width: 1.5, 'line-color': '#3b4658', 'target-arrow-color': '#3b4658',
            'target-arrow-shape': 'triangle', 'curve-style': 'bezier', 'arrow-scale': .9,
          },
        },
        { selector: '.dim', style: { opacity: .18 } },
        { selector: 'edge.hl', style: { 'line-color': '#f5c451', 'target-arrow-color': '#f5c451', width: 2.5 } },
      ],
    });

    const focus = (id: string) => {
      const node = cy.getElementById(id);
      // highlight what this node needs (ancestors) and what depends on it (successors)
      const related = node.predecessors().union(node.successors()).union(node);
      cy.elements().addClass('dim').removeClass('hl');
      related.removeClass('dim');
      related.edges().addClass('hl');
    };
    cy.on('tap', 'node', (ev) => {
      const id = ev.target.id();
      setSel(data.nodes.find((n) => n.id === id) ?? null);
      focus(id);
    });
    cy.on('tap', (ev) => { if (ev.target === cy) cy.elements().removeClass('dim hl'); });

    let lastW = 0;
    const onResize = () => {
      const w = box.current?.clientWidth ?? 0;
      if (!w || w === lastW) return; // hidden (closed tab) or unchanged
      lastW = w;
      const l = layered(data, w);
      box.current!.style.height = `${Math.max(l.height, 360)}px`;
      cy.resize();
      cy.layout({ name: 'preset', positions: (n: any) => l.pos[n.id()], padding: 24 } as any).run();
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); cy.destroy(); };
  }, [data]);

  const used = [...new Set(data.nodes.map((n) => n.kind))];

  return (
    <div className="lg">
      <div className="lg-head">
        <strong>{data.title}</strong>
        {data.note && <span className="muted"> · {data.note}</span>}
      </div>
      <div className="lg-body">
        <div ref={box} className="lg-canvas" aria-label={`Dependency graph: ${data.title}`} />
        <aside className="lg-side">
          {sel ? (
            <>
              <span className="pill" style={{ color: KIND[sel.kind].color }}>{KIND[sel.kind].label}</span>
              <h4>{sel.label}</h4>
              {sel.ref && <code className="ref">{sel.ref}</code>}
              <p>{sel.plain}</p>
              {sel.lean && <pre><code>{sel.lean}</code></pre>}
            </>
          ) : <p className="muted">Click a node to see what it says and how it is written in Lean.</p>}
        </aside>
      </div>
      <div className="lg-legend">
        {used.map((k) => (
          <span key={k}><i style={{ background: KIND[k].color }} />{KIND[k].label}</span>
        ))}
        <span className="muted">· arrow A → B: B uses A</span>
      </div>
      <style>{`
        .lg { border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg-2); margin: 1.5rem 0; overflow: hidden; }
        .lg-head { padding: .7rem 1rem; border-bottom: 1px solid var(--line); font-size: .9rem; }
        .lg-body { display: grid; grid-template-columns: minmax(0, 1fr) 340px; }
        .lg-canvas { min-height: 360px; }
        .lg-side { border-left: 1px solid var(--line); padding: 1rem; font-size: .9rem; position: sticky; top: 130px; align-self: start; max-height: 80vh; overflow-y: auto; }
        .lg-side h4 { margin: .6rem 0 .2rem; font-family: var(--mono); font-size: 1rem; }
        .lg-side .ref { font-size: .75rem; color: var(--muted); }
        .lg-side pre { font-size: .75rem; white-space: pre-wrap; }
        .lg-legend { display: flex; flex-wrap: wrap; gap: .4rem 1rem; padding: .6rem 1rem; border-top: 1px solid var(--line); font-size: .75rem; }
        .lg-legend i { display: inline-block; width: .7em; height: .7em; border-radius: 2px; margin-right: .35em; vertical-align: -1px; }
        @media (max-width: 800px) {
          .lg-body { grid-template-columns: 1fr; }
          .lg-side { border-left: 0; border-top: 1px solid var(--line); max-height: none; }
        }
      `}</style>
    </div>
  );
}
