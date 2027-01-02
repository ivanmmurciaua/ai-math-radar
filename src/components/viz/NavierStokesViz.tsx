import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactElement, type RefObject } from 'react';

import { Says, prefersReducedMotion, useVizShow } from './explain';

type Mode = 'fluid' | 'stretch' | 'computer' | 'proved';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const PINK = '#f472b6';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';

/** True while the element is on screen and the browser tab is visible. Animation loops stop otherwise. */
function useActive(ref: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    let io: IntersectionObserver | undefined;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        if (last) setInView(last.isIntersecting);
      });
      io.observe(el);
    }
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    onVis();
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ref]);
  return inView && visible;
}

/* ───────────── 2D pseudo-spectral vorticity solver (periodic box [0, 2π)²) ───────────── */
const N = 128;
const TWO_PI = Math.PI * 2;

const COS = new Float64Array(N / 2);
const SIN = new Float64Array(N / 2);
const REV = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) {
  COS[i] = Math.cos((TWO_PI * i) / N);
  SIN[i] = Math.sin((TWO_PI * i) / N);
}
for (let i = 0; i < N; i++) {
  let r = 0;
  for (let b = 0, x = i; b < 7; b++, x >>= 1) r = (r << 1) | (x & 1);
  REV[i] = r;
}

/** In-place radix-2 FFT of length N on views of re/im. sign = -1 forward, +1 inverse (unnormalised). */
function fft1(re: Float64Array, im: Float64Array, sign: number): void {
  for (let i = 0; i < N; i++) {
    const j = REV[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const step = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const wr = COS[w], wi = sign * SIN[w];
        const a = start + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

const colRe = new Float64Array(N);
const colIm = new Float64Array(N);
/** 2D FFT, array index = row * N + col. Inverse is normalised by 1/N². */
function fft2(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const sign = inverse ? 1 : -1;
  for (let r = 0; r < N; r++) fft1(re.subarray(r * N, r * N + N), im.subarray(r * N, r * N + N), sign);
  for (let c = 0; c < N; c++) {
    for (let r = 0; r < N; r++) { colRe[r] = re[r * N + c]; colIm[r] = im[r * N + c]; }
    fft1(colRe, colIm, sign);
    for (let r = 0; r < N; r++) { re[r * N + c] = colRe[r]; im[r * N + c] = colIm[r]; }
  }
  if (inverse) {
    const s = 1 / (N * N);
    for (let i = 0; i < N * N; i++) { re[i] *= s; im[i] *= s; }
  }
}

const KX = new Float64Array(N * N);
const KY = new Float64Array(N * N);
const K2 = new Float64Array(N * N);
const MASK = new Float64Array(N * N);
for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    const kx = c <= N / 2 ? c : c - N;
    const ky = r <= N / 2 ? r : r - N;
    const i = r * N + c;
    KX[i] = kx; KY[i] = ky; K2[i] = kx * kx + ky * ky;
    MASK[i] = Math.abs(kx) < N / 3 && Math.abs(ky) < N / 3 ? 1 : 0; // 2/3 de-aliasing
  }
}

const HYPER = 5e-13; // tiny k^8 damping so the grid scale stays clean at low viscosity

class Fluid2D {
  wr = new Float64Array(N * N); // Fourier coefficients of the vorticity
  wi = new Float64Array(N * N);
  private sr = new Float64Array(N * N); private si = new Float64Array(N * N);
  private ur = new Float64Array(N * N); private ui = new Float64Array(N * N);
  private vr = new Float64Array(N * N); private vi = new Float64Array(N * N);
  private xr = new Float64Array(N * N); private xi = new Float64Array(N * N);
  private yr = new Float64Array(N * N); private yi = new Float64Array(N * N);
  private k1r = new Float64Array(N * N); private k1i = new Float64Array(N * N);
  private k2r = new Float64Array(N * N); private k2i = new Float64Array(N * N);
  private tr = new Float64Array(N * N); private ti = new Float64Array(N * N);
  private E = new Float64Array(N * N);
  private E2 = new Float64Array(N * N);
  private k3r = new Float64Array(N * N); private k3i = new Float64Array(N * N);
  private k4r = new Float64Array(N * N); private k4i = new Float64Array(N * N);
  private nuCached = -1;
  private dtCached = -1;
  umax = 1; // largest speed seen in the last step
  phys = new Float64Array(N * N); // vorticity on the grid, refreshed by updatePhysical()

  /** Nonlinear term -(u . grad w), de-aliased, written to (outR, outI). */
  private nonlinear(wr: Float64Array, wi: Float64Array, outR: Float64Array, outI: Float64Array): void {
    const n2 = N * N;
    for (let i = 0; i < n2; i++) {
      const inv = K2[i] > 0 ? 1 / K2[i] : 0;
      const pr = wr[i] * inv, pi = wi[i] * inv; // stream function psi = w / k^2
      // u = d psi/dy = i ky psi ; v = -d psi/dx = -i kx psi
      this.ur[i] = -KY[i] * pi; this.ui[i] = KY[i] * pr;
      this.vr[i] = KX[i] * pi; this.vi[i] = -KX[i] * pr;
      // w_x = i kx w ; w_y = i ky w
      this.xr[i] = -KX[i] * wi[i]; this.xi[i] = KX[i] * wr[i];
      this.yr[i] = -KY[i] * wi[i]; this.yi[i] = KY[i] * wr[i];
    }
    fft2(this.ur, this.ui, true); fft2(this.vr, this.vi, true);
    fft2(this.xr, this.xi, true); fft2(this.yr, this.yi, true);
    for (let i = 0; i < n2; i++) { this.tr[i] = this.ur[i] * this.xr[i] + this.vr[i] * this.yr[i]; this.ti[i] = 0; }
    fft2(this.tr, this.ti, false);
    for (let i = 0; i < n2; i++) { outR[i] = -this.tr[i] * MASK[i]; outI[i] = -this.ti[i] * MASK[i]; }
  }

  /** One classical integrating-factor RK4 step (stable for advection at CFL < ~1). */
  step(nu: number, dt: number): void {
    const n2 = N * N;
    if (nu !== this.nuCached || dt !== this.dtCached) {
      for (let i = 0; i < n2; i++) {
        const l = (nu * K2[i] + HYPER * K2[i] ** 4) * dt;
        this.E[i] = Math.exp(-l);
        this.E2[i] = Math.exp(-l / 2);
      }
      this.nuCached = nu; this.dtCached = dt;
    }
    const { E, E2, wr, wi, sr, si, k1r, k1i, k2r, k2i, k3r, k3i, k4r, k4i } = this;
    this.nonlinear(wr, wi, k1r, k1i);
    let um = 0;
    for (let i = 0; i < n2; i++) { const sp = Math.hypot(this.ur[i], this.vr[i]); if (sp > um) um = sp; }
    this.umax = Number.isFinite(um) ? um : 0;
    for (let i = 0; i < n2; i++) {
      sr[i] = E2[i] * (wr[i] + 0.5 * dt * k1r[i]); si[i] = E2[i] * (wi[i] + 0.5 * dt * k1i[i]);
    }
    this.nonlinear(sr, si, k2r, k2i);
    for (let i = 0; i < n2; i++) {
      sr[i] = E2[i] * wr[i] + 0.5 * dt * k2r[i]; si[i] = E2[i] * wi[i] + 0.5 * dt * k2i[i];
    }
    this.nonlinear(sr, si, k3r, k3i);
    for (let i = 0; i < n2; i++) {
      sr[i] = E[i] * wr[i] + dt * E2[i] * k3r[i]; si[i] = E[i] * wi[i] + dt * E2[i] * k3i[i];
    }
    this.nonlinear(sr, si, k4r, k4i);
    for (let i = 0; i < n2; i++) {
      wr[i] = E[i] * wr[i] + (dt / 6) * (E[i] * k1r[i] + 2 * E2[i] * (k2r[i] + k3r[i]) + k4r[i]);
      wi[i] = E[i] * wi[i] + (dt / 6) * (E[i] * k1i[i] + 2 * E2[i] * (k2i[i] + k3i[i]) + k4i[i]);
    }
  }

  /** Time step that keeps the spectral CFL number (about u dt kmax) near 2. */
  safeDt(maxDt: number): number {
    return Math.min(maxDt, Math.max(0.004, 2 / (Math.max(this.umax, 0.5) * (N / 3))));
  }

  /** Refresh `phys` (vorticity on the grid). */
  updatePhysical(): void {
    this.tr.set(this.wr); this.ti.set(this.wi);
    fft2(this.tr, this.ti, true);
    this.phys.set(this.tr);
  }

  /** Add a physical-space vorticity field to the state. */
  addPhysical(field: Float64Array): void {
    this.tr.set(field); this.ti.fill(0);
    fft2(this.tr, this.ti, false);
    for (let i = 0; i < N * N; i++) { this.wr[i] += this.tr[i] * MASK[i]; this.wi[i] += this.ti[i] * MASK[i]; }
  }

  /** Push the fluid along (dx, dy) at (x0, y0), all in box units [0, 2π). The force is a Gaussian; we inject its curl. */
  push(x0: number, y0: number, dx: number, dy: number): void {
    const s = 0.32, G = 10;
    const f = this.xr; // scratch (safe: only used inside nonlinear)
    f.fill(0);
    const h = TWO_PI / N;
    for (let r = 0; r < N; r++) {
      let ey = r * h - y0; ey -= TWO_PI * Math.round(ey / TWO_PI);
      if (Math.abs(ey) > 4 * s) continue;
      for (let c = 0; c < N; c++) {
        let ex = c * h - x0; ex -= TWO_PI * Math.round(ex / TWO_PI);
        if (Math.abs(ex) > 4 * s) continue;
        const g = Math.exp(-(ex * ex + ey * ey) / (2 * s * s));
        f[r * N + c] = (G * g * (dx * ey - dy * ex)) / (s * s);
      }
    }
    const copy = Float64Array.from(f);
    this.addPhysical(copy);
  }

  /** A few random Gaussian vortices of both signs. */
  randomize(): void {
    const field = new Float64Array(N * N);
    const m = 5 + Math.floor(Math.random() * 3);
    const h = TWO_PI / N;
    for (let k = 0; k < m; k++) {
      const x0 = Math.random() * TWO_PI, y0 = Math.random() * TWO_PI;
      const a = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 4);
      const s = 0.3 + Math.random() * 0.25;
      for (let r = 0; r < N; r++) {
        let ey = r * h - y0; ey -= TWO_PI * Math.round(ey / TWO_PI);
        for (let c = 0; c < N; c++) {
          let ex = c * h - x0; ex -= TWO_PI * Math.round(ex / TWO_PI);
          field[r * N + c] += a * Math.exp(-(ex * ex + ey * ey) / (2 * s * s));
        }
      }
    }
    this.wr.fill(0); this.wi.fill(0);
    this.addPhysical(field);
    // remove the mean so the box has zero net circulation
    this.wr[0] = 0; this.wi[0] = 0;
  }
}

/* ───────────── Mode 1: 2D fluid ───────────── */
function FluidView({ active, preset }: { active: boolean; preset: Preset }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fluidRef = useRef<Fluid2D | null>(null);
  const scaleRef = useRef(4);
  const nuRef = useRef(Math.pow(10, -2.5));
  const pendRef = useRef({ x: 0, y: 0, dx: 0, dy: 0, on: false });
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [logNu, setLogNu] = useState(-2.5);
  const [running, setRunning] = useState(() => !prefersReducedMotion());
  const [maxW, setMaxW] = useState(0);

  const draw = useCallback(() => {
    const f = fluidRef.current;
    const cv = canvasRef.current;
    if (!f || !cv) return 0;
    const ctx = cv.getContext('2d');
    if (!ctx) return 0;
    f.updatePhysical();
    let m = 0;
    for (let i = 0; i < N * N; i++) { const a = Math.abs(f.phys[i]); if (a > m) m = a; }
    scaleRef.current += (Math.max(m, 1) - scaleRef.current) * 0.08;
    const sc = scaleRef.current;
    const img = ctx.createImageData(N, N);
    const d = img.data;
    for (let i = 0; i < N * N; i++) {
      const v = Math.max(-1, Math.min(1, f.phys[i] / sc));
      const a = Math.pow(Math.abs(v), 0.75);
      // background #0e1116, positive vorticity pink, negative blue
      const tr = v >= 0 ? 244 : 124, tg = v >= 0 ? 114 : 196, tb = v >= 0 ? 182 : 255;
      d[4 * i] = 14 + (tr - 14) * a;
      d[4 * i + 1] = 17 + (tg - 17) * a;
      d[4 * i + 2] = 22 + (tb - 22) * a;
      d[4 * i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return m;
  }, []);

  // create the solver once
  useEffect(() => {
    const f = new Fluid2D();
    f.randomize();
    fluidRef.current = f;
    setMaxW(draw());
    return () => { fluidRef.current = null; };
  }, [draw]);

  // preset from a "see it" link: low viscosity, fresh whirls, one stir
  useEffect(() => {
    if (!preset || preset.tab !== 'fluid' || preset.name !== 'low-viscosity') return;
    const f = fluidRef.current;
    if (!f) return;
    setLogNu(-3.5); nuRef.current = Math.pow(10, -3.5);
    f.randomize();
    scaleRef.current = 4;
    const x = Math.random() * TWO_PI, y = Math.random() * TWO_PI, a = Math.random() * TWO_PI;
    f.push(x, y, 0.45 * Math.cos(a), 0.45 * Math.sin(a));
    setMaxW(draw());
    setRunning(true);
  }, [preset, draw]);

  // animation loop: only while visible, on screen and running
  useEffect(() => {
    if (!active || !running) return;
    let raf = 0;
    let frame = 0;
    let stepsPer = 2;
    const tick = () => {
      const f = fluidRef.current;
      if (f) {
        const t0 = performance.now();
        const p = pendRef.current;
        if (p.on) {
          const lim = 0.5;
          const mag = Math.hypot(p.dx, p.dy);
          const k = mag > lim ? lim / mag : 1;
          f.push(p.x, p.y, p.dx * k, p.dy * k);
          p.on = false; p.dx = 0; p.dy = 0;
        }
        for (let i = 0; i < stepsPer; i++) f.step(nuRef.current, f.safeDt(0.03));
        const m = draw();
        if (++frame % 8 === 0) setMaxW(m);
        const ms = performance.now() - t0;
        if (ms > 24 && stepsPer > 1) stepsPer--;
        else if (ms < 13 && stepsPer < 3) stepsPer++;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, running, draw]);

  const toBox = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * TWO_PI, y: ((e.clientY - r.top) / r.height) * TWO_PI };
  };
  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    lastRef.current = toBox(e);
  };
  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const last = lastRef.current;
    if (!last) return;
    const now = toBox(e);
    const p = pendRef.current;
    p.dx += now.x - last.x; p.dy += now.y - last.y;
    p.x = now.x; p.y = now.y; p.on = true;
    lastRef.current = now;
  };
  const onUp = () => { lastRef.current = null; };

  const stir = () => {
    const x = Math.random() * TWO_PI, y = Math.random() * TWO_PI, a = Math.random() * TWO_PI;
    pendRef.current = { x, y, dx: 0.45 * Math.cos(a), dy: 0.45 * Math.sin(a), on: true };
    if (!running) { fluidRef.current?.push(x, y, 0.45 * Math.cos(a), 0.45 * Math.sin(a)); pendRef.current.on = false; setMaxW(draw()); }
  };
  const reset = () => {
    const f = fluidRef.current;
    if (!f) return;
    f.randomize();
    scaleRef.current = 4;
    setMaxW(draw());
  };

  const nu = Math.pow(10, logNu);
  return (
    <div>
      <Says
        see="Water in a box, seen from above. Each colour patch is water spinning: pink one way, blue the other."
        tryThis="Lower the viscosity: the whirls get thinner and sharper. The big question is whether, in 3D, they can sharpen without limit."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Viscosity ν = <span style={S.num}>{nu < 0.001 ? nu.toExponential(1) : nu.toFixed(4)}</span>
          <input
            type="range" min={-3.5} max={-1.5} step={0.05} value={logNu}
            aria-label="Viscosity, logarithmic scale"
            onChange={(e) => { const v = Number(e.target.value); setLogNu(v); nuRef.current = Math.pow(10, v); }}
          />
        </label>
        <button style={S.btn} onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Play'}</button>
        <button style={S.btn} onClick={stir}>Stir somewhere</button>
        <button style={S.btn} onClick={reset}>Reset</button>
      </div>
      <canvas
        ref={canvasRef} width={N} height={N}
        role="img"
        aria-label="Vorticity of a two dimensional fluid in a periodic box: pink regions spin one way, blue regions the other. Drag with the mouse or a finger to stir it."
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        style={{ width: '100%', maxWidth: 520, aspectRatio: '1 / 1', display: 'block', margin: '0 auto', borderRadius: 8, border: '1px solid var(--line)', touchAction: 'none', cursor: 'crosshair', background: 'var(--bg)' }}
      />
      <div style={S.stats}>
        <span>max |ω| = <b style={S.num}>{maxW.toFixed(2)}</b></span>
        <span style={{ color: PINK }}>pink: spins one way</span>
        <span style={{ color: BLUE }}>blue: spins the other way</span>
      </div>
      <p style={S.cap}>
        Drag on the picture to stir. This is a real solver of the 2D Navier–Stokes equations (a pseudo-spectral vorticity method on a 128×128 periodic grid), colored by vorticity. In 2D, vorticity is only carried along by the flow and smoothed by viscosity, so when you are not stirring, its maximum can never grow. That is why smooth solutions are proven to stay smooth forever in 2D (Ladyzhenskaya). This is the easy case. In 3D the stretching term described in the next tab breaks this argument.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: vortex stretching cartoon ───────────── */
const T_MAX = 10;
const W_CAP = 1000;
const S0 = 1; // initial core area scale: a^2 = s, peak vorticity = 1 / s

/** Core size s = a^2 at time t for the cartoon. */
function coreAt(t: number, sigma: number, nu: number, self: boolean): number {
  if (self) {
    // strain proportional to the peak vorticity: sigma(t) = sigma0 / s, so ds/dt = 4 nu - sigma0 (constant)
    return Math.max(1 / W_CAP, S0 + (4 * nu - sigma) * t);
  }
  if (sigma < 1e-9) return S0 + 4 * nu * t;
  const eq = (4 * nu) / sigma;
  return Math.max(1 / W_CAP, eq + (S0 - eq) * Math.exp(-sigma * t));
}

function StretchView({ active, preset }: { active: boolean; preset: Preset }) {
  const [sigma, setSigma] = useState(0.6);
  const [nu, setNu] = useState(0.05);
  const [self, setSelf] = useState(true);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const tRef = useRef(0);

  // preset from a "see it" link: strong stretching, self-stretching on, replay from the start
  useEffect(() => {
    if (!preset || preset.tab !== 'stretch' || preset.name !== 'fast') return;
    setSigma(1.8); setNu(0.05); setSelf(true);
    tRef.current = 0; setT(0); setPlaying(true);
  }, [preset]);

  useEffect(() => {
    if (!active || !playing) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      tRef.current += dt * 1.1;
      if (tRef.current > T_MAX + 1) tRef.current = 0;
      setT(Math.min(tRef.current, T_MAX));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, playing]);

  const curve = useMemo(() => {
    const pts: { t: number; w: number }[] = [];
    for (let i = 0; i <= 200; i++) {
      const tt = (i / 200) * T_MAX;
      pts.push({ t: tt, w: 1 / coreAt(tt, sigma, nu, self) });
    }
    return pts;
  }, [sigma, nu, self]);

  const collapseAt = useMemo(() => {
    const hit = curve.find((p) => p.w >= W_CAP * 0.999);
    return hit ? hit.t : null;
  }, [curve]);

  const s = coreAt(t, sigma, nu, self);
  const w = 1 / s;
  const stretch = S0 / s;
  const radius = Math.sqrt(s);

  const frac = Math.max(0, Math.min(1, Math.log10(Math.max(w, 0.1) / 0.1) / 4));
  const color = `hsl(${200 + 130 * frac} 85% ${62 - 6 * frac}%)`;

  // geometry
  const tubeLen = Math.min(430, 130 * stretch);
  const tubeThick = Math.max(2, 2 * radius * 34);
  const cx = 30, cy = 110;

  // chart
  const CW = 720, CH = 230, pl = 52, pr = 16, pt = 14, pb = 32;
  const x = (tt: number) => pl + (tt / T_MAX) * (CW - pl - pr);
  const yv = (ww: number) => {
    const lo = Math.log10(0.1), hi = Math.log10(W_CAP);
    const f = (Math.log10(Math.max(0.1, Math.min(W_CAP, ww))) - lo) / (hi - lo);
    return CH - pb - f * (CH - pt - pb);
  };
  const path = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${yv(p.w).toFixed(1)}`).join(' ');

  const threshold = sigma / 4;
  const verdict = self
    ? (nu < threshold
        ? `Stretching wins (ν < σ/4 = ${threshold.toFixed(3)}): the core keeps shrinking and ω reaches the cap${collapseAt !== null ? ` near t ≈ ${collapseAt.toFixed(1)}` : ''}. In this cartoon that is a blow-up.`
        : `Viscosity wins (ν ≥ σ/4 = ${threshold.toFixed(3)}): the core stops shrinking and ω stays bounded.`)
    : (sigma < 1e-9
        ? 'No strain: the core only spreads by diffusion and ω decays.'
        : nu === 0
          ? 'No viscosity: ω grows exponentially, ω = e^(σt), but never becomes infinite at a finite time.'
          : `Fixed strain: ω levels off at σ/(4ν) = ${(sigma / (4 * nu)).toFixed(1)} (a Burgers vortex).`);

  return (
    <div>
      <Says
        see="One tube of spinning water being pulled longer. As it gets thinner it spins faster, like a skater pulling in their arms."
        tryThis="Turn self-stretching on and raise the strain. If stretching beats viscosity, the spin keeps growing. The question is whether real fluids can lose that race."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Strain σ = <span style={S.num}>{sigma.toFixed(2)}</span>
          <input type="range" min={0} max={2} step={0.05} value={sigma} aria-label="Strain rate" onChange={(e) => setSigma(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          Viscosity ν = <span style={S.num}>{nu.toFixed(3)}</span>
          <input type="range" min={0} max={0.5} step={0.005} value={nu} aria-label="Viscosity" onChange={(e) => setNu(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} /> Self-stretching: strain grows with ω
        </label>
      </div>
      <div style={S.row}>
        <button style={S.btn} onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
        <label style={S.lbl}>
          Time <span style={S.num}>{t.toFixed(1)}</span>
          <input
            type="range" min={0} max={T_MAX} step={0.1} value={t} aria-label="Time"
            onChange={(e) => { const v = Number(e.target.value); tRef.current = v; setT(v); }}
          />
        </label>
      </div>
      <svg
        viewBox="0 0 720 220" role="img"
        aria-label={`A vortex tube being stretched. Length is ${stretch.toFixed(1)} times the original, the core radius is ${radius.toFixed(2)} of the original and the peak vorticity is ${w.toFixed(1)} times the original.`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        <defs>
          <marker id="ns-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
        </defs>
        <text x={cx} y={24} fontSize="12" fill="var(--muted)" fontFamily={MONO}>side view: the tube is pulled along its axis</text>
        <rect x={cx} y={cy - tubeThick / 2} width={tubeLen} height={tubeThick} rx={Math.min(tubeThick / 2, 14)} fill={color} opacity="0.92" />
        <line x1={cx + tubeLen + 6} x2={cx + tubeLen + 44} y1={cy} y2={cy} stroke="var(--muted)" strokeWidth="2" markerEnd="url(#ns-arr)" />
        <line x1={cx - 4} x2={cx - 4} y1={cy - 14} y2={cy + 14} stroke="var(--line)" strokeWidth="2" />
        <text x={cx} y={190} fontSize="12" fill="var(--muted)" fontFamily={MONO}>length x{stretch.toFixed(1)}{130 * stretch > 430 ? ' (drawn cut off)' : ''}</text>
        {/* cross-section */}
        <text x={610} y={24} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily={MONO}>cross-section</text>
        <circle cx={610} cy={cy} r={34} fill="none" stroke="var(--line)" strokeDasharray="4 4" />
        <circle cx={610} cy={cy} r={Math.max(1.5, radius * 34)} fill={color} />
        <text x={610} y={190} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily={MONO}>radius x{radius.toFixed(2)}</text>
        <text x={610} y={206} textAnchor="middle" fontSize="12" fill={color} fontFamily={MONO}>|ω| = {w >= W_CAP * 0.999 ? '≥ ' : ''}{w.toFixed(1)}</text>
      </svg>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Chart of the peak vorticity against time on a logarithmic scale. It grows, then either levels off or reaches the cap, depending on the sliders."
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, marginTop: 10 }}
      >
        {[0.1, 1, 10, 100, 1000].map((v) => (
          <g key={v}>
            <line x1={pl} x2={CW - pr} y1={yv(v)} y2={yv(v)} stroke="var(--line)" />
            <text x={pl - 8} y={yv(v) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily={MONO}>{v}</text>
          </g>
        ))}
        {[0, 2, 4, 6, 8, 10].map((v) => (
          <text key={v} x={x(v)} y={CH - 10} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily={MONO}>{v}</text>
        ))}
        <text x={pl} y={10} fontSize="12" fill="var(--muted)" fontFamily={MONO}>max |ω|</text>
        <text x={CW - pr} y={CH - 10} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily={MONO}>time</text>
        <line x1={pl} x2={CW - pr} y1={yv(W_CAP)} y2={yv(W_CAP)} stroke={PINK} strokeDasharray="5 4" />
        <text x={CW - pr - 4} y={yv(W_CAP) + 14} textAnchor="end" fontSize="12" fill={PINK} fontFamily={MONO}>cap {W_CAP} (stand-in for infinity)</text>
        <path d={path} fill="none" stroke={AMBER} strokeWidth="2.5" />
        <line x1={x(t)} x2={x(t)} y1={pt} y2={CH - pb} stroke="var(--accent-2)" strokeDasharray="3 3" />
        <circle cx={x(t)} cy={yv(w)} r="5" fill="var(--accent)" stroke="var(--bg)" strokeWidth="1.5" />
      </svg>
      <div style={S.stats} aria-live="polite">{verdict}</div>
      <p style={S.cap}>
        A cartoon of the 3D mechanism, not a solution of Navier–Stokes. A thin tube of rotating fluid is pulled along its axis. The fluid cannot be compressed, so the tube gets thinner as it gets longer, and the circulation around it is conserved, so the spin per unit area (the vorticity ω) grows like the stretching factor. Viscosity ν spreads the core out again: with a fixed strain, the two balance at ω = σ/(4ν). The checkbox makes the strain proportional to ω itself, as vortex stretching does in a real 3D flow, and then the outcome depends on a race between ν and σ/4. The real question is whether the true equations can lose that race. With a smooth external force they can: OpenAI’s 2026 Lean-formalized construction (see the “What was proved” tab) makes a stretched, spiralling vortex break down in finite time. Whether they can lose it with no force at all is claimed settled twice, by Alpöge and Buckmaster (November 2026) and by OpenAI (December 2026, with a Lean proof), but not yet independently confirmed. In 2D there is no stretching, which is why the problem is solved there.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: fluid computer (cartoon) ───────────── */
type Cell = { col: number; row: number };
const STATES = ['q0', 'q1', 'q2'];
const HALT_COL = 3;

/** Toy machine: three states cycle; passing q2 decrements a counter; at counter 0 it halts (or resets, if looping). */
function nextCell(c: Cell, n: number, halts: boolean): Cell {
  if (c.col < 2) return { col: c.col + 1, row: c.row };
  if (c.row > 0) return { col: 0, row: c.row - 1 };
  return halts ? { col: HALT_COL, row: 0 } : { col: 0, row: n };
}

const easeIO = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

function ComputerView({ active, preset }: { active: boolean; preset: Preset }) {
  const [n, setN] = useState(2);
  const [halts, setHalts] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [cell, setCell] = useState<Cell>({ col: 0, row: 2 });
  const [steps, setSteps] = useState(0);
  const [trail, setTrail] = useState<Cell[]>([]);
  const [prog, setProg] = useState(0);
  const [mode, setMode] = useState<'idle' | 'run' | 'once'>('idle');
  const progRef = useRef(0);
  const cellRef = useRef(cell);
  cellRef.current = cell;

  const halted = cell.col === HALT_COL;
  const target = halted ? cell : nextCell(cell, n, halts);

  const reset = useCallback((nn: number) => {
    setMode('idle'); progRef.current = 0; setProg(0);
    setCell({ col: 0, row: nn }); setSteps(0); setTrail([]);
  }, []);

  // preset from a "see it" link: restart the machine and let it run
  useEffect(() => {
    if (!preset || preset.tab !== 'computer' || preset.name !== 'run') return;
    setHalts(true); setN(2);
    progRef.current = 0; setProg(0);
    setCell({ col: 0, row: 2 }); setSteps(0); setTrail([]);
    setMode('run');
  }, [preset]);

  useEffect(() => {
    if (!active || mode === 'idle' || halted) return;
    let raf = 0;
    let start = performance.now() - (progRef.current + 0.25) * (950 / speed);
    const tick = (now: number) => {
      const p = (now - start) / (950 / speed) - 0.25;
      if (p >= 1) {
        const from = cellRef.current;
        const to = nextCell(from, n, halts);
        progRef.current = 0;
        setProg(0);
        setTrail((tr) => [...tr.slice(-14), from]);
        setCell(to);
        setSteps((k) => k + 1);
        if (mode === 'once' || to.col === HALT_COL) setMode('idle');
        else start = now - 0.25 * (950 / speed);
      } else {
        progRef.current = p;
        setProg(Math.max(0, p));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, mode, halted, speed, n, halts]);

  // geometry
  const CWD = 104, CHT = 62, ox = 70, oy = 36;
  const maxRow = 4;
  const px = (col: number) => ox + col * CWD + CWD / 2;
  const py = (row: number) => oy + (maxRow - row) * CHT + CHT / 2;

  // particle position and active shear band
  const dh = target.col - cell.col, dv = target.row - cell.row;
  let fx = cell.col, fy = cell.row;
  let band: { kind: 'row' | 'col'; idx: number } | null = null;
  if (prog > 0 && !halted) {
    const hasH = dh !== 0, hasV = dv !== 0;
    const hEnd = hasH && hasV ? 0.5 : 1;
    if (hasH && prog < hEnd) {
      fx = cell.col + dh * easeIO(prog / hEnd); band = { kind: 'row', idx: cell.row };
    } else {
      fx = target.col;
      if (hasV) {
        const vs = hasH ? 0.5 : 0;
        fy = cell.row + dv * easeIO(Math.min(1, (prog - vs) / (1 - vs))); band = { kind: 'col', idx: target.col };
      }
    }
  }

  const stateName = halted ? 'halted' : STATES[cell.col];
  const status = halted
    ? `Step ${steps}: the machine halted and the particle is inside the halting region.`
    : `Step ${steps}: state ${stateName}, counter ${cell.row}. The particle is outside the halting region.`;

  return (
    <div>
      <Says
        see="A tiny computer's steps drawn as one drop of water hopping between boxes. Reaching the green box means the program stopped."
        tryThis="Press Play and watch the drop follow the program. Then pick the machine that never halts: the drop never reaches green. A flow can compute."
      />
      <div style={S.row} role="group" aria-label="Machine settings">
        <label style={S.lbl}>
          <input type="radio" name="ns-machine" checked={halts} onChange={() => { setHalts(true); reset(n); }} /> Counts down, then halts
        </label>
        <label style={S.lbl}>
          <input type="radio" name="ns-machine" checked={!halts} onChange={() => { setHalts(false); reset(n); }} /> Resets the counter, never halts
        </label>
        <label style={S.lbl}>
          Start counter n = <span style={S.num}>{n}</span>
          <input type="range" min={1} max={4} step={1} value={n} aria-label="Starting value of the counter" onChange={(e) => { const v = Number(e.target.value); setN(v); reset(v); }} />
        </label>
      </div>
      <div style={S.row}>
        <button style={S.btn} onClick={() => setMode((m) => (m === 'run' ? 'idle' : 'run'))} disabled={halted}>{mode === 'run' ? 'Pause' : 'Play'}</button>
        <button style={S.btn} onClick={() => setMode('once')} disabled={halted || mode === 'run'}>Step</button>
        <button style={S.btn} onClick={() => reset(n)}>Reset</button>
        <label style={S.lbl}>
          Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Animation speed" style={S.sel}>
            <option value={0.5}>0.5x</option><option value={1}>1x</option><option value={2}>2x</option><option value={4}>4x</option>
          </select>
        </label>
      </div>
      <svg
        viewBox="0 0 560 380" role="img"
        aria-label="A grid of boxes. Columns are the machine states q0, q1, q2 and the halting region. Rows are the counter value. A fluid particle moves from box to box by area-preserving shear moves."
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        {[0, 1, 2, 3].map((c) => (
          <text key={c} x={px(c)} y={24} textAnchor="middle" fontSize="13" fill={c === HALT_COL ? GREEN : 'var(--muted)'} fontFamily={MONO}>
            {c === HALT_COL ? 'halting region' : STATES[c]}
          </text>
        ))}
        {[0, 1, 2, 3, 4].map((r) => (
          <text key={r} x={ox - 10} y={py(r) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily={MONO}>c={r}</text>
        ))}
        {[0, 1, 2, 3].map((c) => [0, 1, 2, 3, 4].map((r) => {
          if (c === HALT_COL && r !== 0) return null;
          const isHalt = c === HALT_COL;
          return (
            <rect
              key={`${c}-${r}`} x={ox + c * CWD + 6} y={oy + (maxRow - r) * CHT + 6} width={CWD - 12} height={CHT - 12} rx={8}
              fill={isHalt ? 'rgba(74,222,128,0.12)' : 'var(--bg-3)'}
              stroke={isHalt ? GREEN : 'var(--line)'} strokeDasharray={isHalt ? '5 4' : undefined} strokeWidth={isHalt ? 2 : 1}
            />
          );
        }))}
        {/* shear band */}
        {band && band.kind === 'row' && (
          <rect x={ox} y={oy + (maxRow - band.idx) * CHT + 2} width={4 * CWD} height={CHT - 4} rx={6} fill={AMBER} opacity="0.16" />
        )}
        {band && band.kind === 'col' && (
          <rect x={ox + band.idx * CWD + 2} y={oy} width={CWD - 4} height={5 * CHT} rx={6} fill={AMBER} opacity="0.16" />
        )}
        {/* trail */}
        {trail.map((tc, i) => (
          <circle key={i} cx={px(tc.col)} cy={py(tc.row)} r={4} fill={BLUE} opacity={0.12 + (0.5 * (i + 1)) / trail.length} />
        ))}
        {/* particle */}
        <circle cx={px(fx)} cy={py(fy)} r={9} fill={halted ? GREEN : 'var(--accent)'} stroke="var(--bg)" strokeWidth="2" />
        <text x={ox} y={370} fontSize="12" fill="var(--muted)" fontFamily={MONO}>
          {band ? (band.kind === 'row' ? 'shear: a horizontal strip slides sideways' : 'shear: a vertical strip slides up or down') : 'each step is a pair of shears; areas never change'}
        </text>
      </svg>
      <div style={S.stats} aria-live="polite" role="status">{status}</div>
      <p style={S.cap}>
        Illustrative cartoon of OpenAI’s 2026 universal-computation result (family 376 of openai/math; Lean statement, not yet community-reviewed). This is a different, secondary result from OpenAI’s breakdown proof described in the “What was proved” tab. The state and the counter of a tiny machine are encoded as the position of one fluid particle. Each step of the machine is a smooth, area-preserving shear, which an incompressible flow can do, so the particle walks through the grid following the program, and it enters the green region exactly when the machine halts. In the real result the flows are smooth forced Navier–Stokes solutions on a 3-torus (or in R³), with a force chosen to make the planned flow an exact solution, and the machine can be any Turing machine. This shows that these flows can compute, and so some questions about them are undecidable. It does not produce blow-up: every flow involved stays smooth. The breakdown result is a separate construction.
      </p>
    </div>
  );
}

/* ───────────── Mode 4: what was proved ───────────── */
function ProvedView({ preset }: { preset: Preset }): ReactElement {
  const hl = preset && preset.tab === 'proved' ? preset.name : undefined;
  const cell = (tone: 'open' | 'done' | 'claimed', row: 'forced' | 'unforced'): CSSProperties => ({
    outline: hl === row ? '2px solid var(--accent)' : undefined, outlineOffset: 2,
    border: '1px solid var(--line)', borderRadius: 8, padding: '10px 12px', fontSize: 14, lineHeight: 1.45,
    background: tone === 'done' ? 'rgba(80,200,120,0.14)' : tone === 'claimed' ? 'rgba(245,158,11,0.14)' : 'var(--bg-3)',
    borderColor: tone === 'claimed' ? 'var(--claimed)' : undefined,
  });
  const head: CSSProperties = { fontSize: 13, color: 'var(--muted)', padding: '6px 4px', alignSelf: 'end' };
  return (
    <div>
      <Says
        see="A scoreboard of four ways to answer the prize question. Green cells are proved, amber cells are claimed but not yet confirmed."
        tryThis="Compare the rows: with an outside push (bottom) breakdown is proved. Without any push (top) it is only claimed. Only the top row is the famous question."
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(90px,0.7fr) 1fr 1fr', gap: 8 }}>
        <div />
        <div style={head}>Whole space R³</div>
        <div style={head}>Torus R³/Z³</div>
        <div style={head}>No force (f = 0)</div>
        <div style={cell('claimed', 'unforced')}>(A) Smooth solutions always exist. Claimed disproved twice: OpenAI (Dec 2026, Lean proof, not yet replayed) and Alpöge–Buckmaster (Nov 2026, certificate released, check outside Lean).</div>
        <div style={cell('claimed', 'unforced')}>(B) Smooth solutions always exist. Claimed disproved twice: OpenAI (Dec 2026, Lean proof, not yet replayed) and Alpöge–Buckmaster (Nov 2026, certificate released, check outside Lean).</div>
        <div style={head}>Smooth force allowed</div>
        <div style={cell('done', 'forced')}>(C) Breakdown exists. Proved by OpenAI, Lean-formalized (Sept 2026).</div>
        <div style={cell('done', 'forced')}>(D) Breakdown exists. Proved by OpenAI, Lean-formalized (Sept 2026).</div>
      </div>
      <p style={S.cap}>
        The four alternatives of the official Clay statement. Proving any one of them answers the Clay problem. OpenAI’s manuscript and Lean files establish (C) and (D) for every positive viscosity: smooth data and a smooth force for which no global smooth solution exists. DeepMind’s formal-conjectures project marks (C) and (D) as solved and still lists (A) and (B), the unforced versions most people have in mind, as open. In the amber cells, two claims disprove (A) and (B) by blow-up without force. OpenAI’s family 388 (31 December 2026) comes with Lean proofs of both negations, which nobody outside has replayed yet. Alpöge and Buckmaster (November 2026) prove in Lean that a certificate gives a profile and a profile gives blow-up; the check that the actual certificate qualifies is a numerical computation outside Lean, public since the end of December and not yet rerun by others. A preprint (arXiv:2610.08144) argues that OpenAI’s September Lean proof does not correspond to the natural-language proof, and no Clay decision is known.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function NavierStokesViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('fluid');
  const boxRef = useRef<HTMLElement>(null);
  const active = useActive(boxRef);
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['fluid', 'stretch', 'computer', 'proved'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['fluid', '2D fluid'], ['stretch', 'Vortex stretching'], ['computer', 'Fluid computer'], ['proved', 'What was proved']];
  return (
    <section ref={boxRef} style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Navier–Stokes problem">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'fluid' && <FluidView active={active} preset={preset} />}
        {mode === 'stretch' && <StretchView active={active} preset={preset} />}
        {mode === 'computer' && <ComputerView active={active} preset={preset} />}
        {mode === 'proved' && <ProvedView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  sel: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 6px', fontSize: 14 },
};
