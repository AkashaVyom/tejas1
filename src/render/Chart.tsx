import { memo } from 'react';
import { paint, series as palette } from '../../shared/themes';
import type { ChartData, Theme } from '../../shared/types';
import { fontStack } from './Text';

const fmt = (v: number) => { const a = Math.abs(v); return a >= 1e9 ? `${+(v / 1e9).toFixed(1)}B` : a >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : a >= 1e4 ? `${+(v / 1e3).toFixed(1)}k` : `${+v.toFixed(2)}`; };
/** Round numbers for the axis. */
function ticks(lo: number, hi: number, n = 5): number[] {
  if (lo === hi) hi = lo + 1; const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw)!;
  const out: number[] = []; for (let v = Math.floor(lo / s) * s; v <= hi + s * 0.999; v += s) out.push(+v.toFixed(10)); return out;
}
export const Chart = memo(function Chart({ d, w, h, th }: { d: ChartData; w: number; h: number; th: Theme }) {
  const z = Math.max(11, Math.min(20, Math.min(w, h) / 22)), ink = th.text, soft = th.muted, line = th.dark ? 'rgba(255,255,255,.13)' : 'rgba(15,23,42,.12)', col = (c: string) => paint(c, th);
  const round = d.kind === 'pie' || d.kind === 'doughnut', top = d.title ? z * 2.4 : z * 0.8, keys = round ? d.cats.map((c, i) => ({ name: c, color: palette[i % palette.length] })) : d.series;
  const legend = d.legend && keys.length > 0; const bottom = (legend ? z * 2.2 : 0) + (round || d.kind === 'radar' ? z * 0.6 : z * 1.8), H = Math.max(20, h - top - bottom);
  const vals = d.series.flatMap((s) => s.vals), n = Math.max(1, d.cats.length);
  let body: React.ReactNode = null;
  const label = (x: number, y: number, t: string, a: 'middle' | 'start' | 'end' = 'middle', c = soft, bold = false) => <text x={x} y={y} textAnchor={a} fontSize={z * 0.82} fill={c} fontWeight={bold ? 600 : 400}>{t}</text>;
  const short = (t: string, room: number) => { const max = Math.max(3, Math.floor(room / (z * 0.46))); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
  if (round) {
    const v = d.series[0]?.vals ?? [], sum = v.reduce((a, b) => a + Math.max(0, b), 0), r = Math.min(w * 0.42, H / 2) * 0.96, cx = w / 2, cy = top + H / 2, ir = d.kind === 'doughnut' ? r * 0.58 : 0; let a = -Math.PI / 2;
    body = sum <= 0 ? <circle cx={cx} cy={cy} r={r} fill="none" stroke={line} strokeWidth={2} /> : v.map((x, i) => {
      const part = Math.max(0, x) / sum; if (!part) return null; const e = a + Math.min(part, 0.99999) * Math.PI * 2, big = part > 0.5 ? 1 : 0, P = (q: number, k: number) => `${cx + q * Math.cos(k)} ${cy + q * Math.sin(k)}`, mid = (a + e) / 2;
      const path = `M${P(r, a)}A${r} ${r} 0 ${big} 1 ${P(r, e)}L${ir ? P(ir, e) : `${cx} ${cy}`}${ir ? `A${ir} ${ir} 0 ${big} 0 ${P(ir, a)}` : ''}Z`; a += part * Math.PI * 2; const lr = ir ? (r + ir) / 2 : r * 0.68;
      return <g key={i}><path d={path} fill={col(palette[i % palette.length])} stroke={th.bg} strokeWidth={Math.max(1.5, r / 90)} />{d.values && part > 0.05 && <text x={cx + lr * Math.cos(mid)} y={cy + lr * Math.sin(mid) + z * 0.32} textAnchor="middle" fontSize={z * 0.9} fontWeight={600} fill="#fff" stroke="rgba(0,0,0,.35)" strokeWidth={z * 0.12} paintOrder="stroke">{Math.round(part * 100)}%</text>}</g>;
    });
  } else if (d.kind === 'radar') {
    const m = Math.max(3, n), r = Math.min(w * 0.36, H / 2 - z * 1.2), cx = w / 2, cy = top + H / 2, max = Math.max(1, ...vals), P = (k: number, i: number) => { const a = (Math.PI * 2 * i) / m - Math.PI / 2; return [cx + r * k * Math.cos(a), cy + r * k * Math.sin(a)]; };
    body = <>{[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={Array.from({ length: m }, (_, i) => P(k, i).join()).join(' ')} fill="none" stroke={line} />)}{d.cats.map((c, i) => { const [x, y] = P(1.13, i); return <g key={i}>{label(x, y + z * 0.3, short(c, w * 0.2), Math.abs(x - cx) < 4 ? 'middle' : x > cx ? 'start' : 'end')}</g>; })}
      {d.series.map((s, k) => <polygon key={k} points={Array.from({ length: m }, (_, i) => P(Math.max(0, s.vals[i] ?? 0) / max, i).join()).join(' ')} fill={col(s.color)} fillOpacity={0.22} stroke={col(s.color)} strokeWidth={2.5} strokeLinejoin="round" />)}</>;
  } else {
    const flat = d.kind === 'bar' || d.kind === 'stacked', sums = d.cats.map((_, i) => d.series.reduce((a, s) => a + Math.max(0, s.vals[i] ?? 0), 0));
    const t = ticks(Math.min(0, ...(d.kind === 'stacked' ? [0] : vals)), Math.max(0, ...(d.kind === 'stacked' ? sums : vals), 0) || 1), lo = t[0], hi = t[t.length - 1];
    const left = flat ? Math.min(w * 0.3, z * 0.55 * Math.max(3, ...d.cats.map((c) => c.length)) + z) : z * 0.55 * Math.max(...t.map((x) => fmt(x).length)) + z, W = Math.max(20, w - left - z);
    const X = (v: number) => left + ((v - lo) / (hi - lo)) * W, Y = (v: number) => top + H - ((v - lo) / (hi - lo)) * H, k = Math.max(1, d.series.length);
    const axis = d.grid && t.map((v) => flat ? <g key={v}><line x1={X(v)} x2={X(v)} y1={top} y2={top + H} stroke={line} />{label(X(v), top + H + z * 1.2, fmt(v))}</g> : <g key={v}><line x1={left} x2={left + W} y1={Y(v)} y2={Y(v)} stroke={line} />{label(left - z * 0.5, Y(v) + z * 0.28, fmt(v), 'end')}</g>);
    if (flat) {
      const row = H / n; body = <>{axis}{d.cats.map((c, i) => { let at = 0; const bh = d.kind === 'stacked' ? Math.min(row * 0.62, z * 4) : Math.min((row * 0.72) / k, z * 3), y0 = top + row * i + (row - bh * (d.kind === 'stacked' ? 1 : k)) / 2; return <g key={i}>{label(left - z * 0.5, top + row * i + row / 2 + z * 0.28, short(c, left - z), 'end')}
        {d.series.map((s, j) => { const v = s.vals[i] ?? 0; if (d.kind === 'stacked') { const x = X(at), ww = X(at + Math.max(0, v)) - x; at += Math.max(0, v); return <g key={j}><rect x={x} y={y0} width={Math.max(0, ww - 1.5)} height={bh} fill={col(s.color)} rx={2} />{d.values && ww > z * 2 && <text x={x + ww / 2} y={y0 + bh / 2 + z * 0.28} textAnchor="middle" fontSize={z * 0.8} fontWeight={600} fill="#fff" stroke="rgba(0,0,0,.35)" strokeWidth={z * 0.12} paintOrder="stroke">{fmt(v)}</text>}</g>; }
          return <g key={j}><rect x={Math.min(X(0), X(v))} y={y0 + bh * j} width={Math.abs(X(v) - X(0))} height={Math.max(2, bh - 2)} fill={col(s.color)} rx={Math.min(4, bh / 4)} />{d.values && label(X(v) + (v < 0 ? -z * 0.4 : z * 0.4), y0 + bh * j + bh / 2 + z * 0.25, fmt(v), v < 0 ? 'end' : 'start', ink, true)}</g>; })}</g>; })}</>;
    } else {
      const g = W / n, every = Math.ceil((Math.max(...d.cats.map((c) => Math.min(c.length, 12)), 1) * z * 0.5) / g);
      const names = d.cats.map((c, i) => (i % every ? null : <g key={i}>{label(left + g * (i + 0.5), top + H + z * 1.3, short(c, g * every))}</g>));
      if (d.kind === 'column') { const bw = Math.min((g * 0.72) / k, z * 5); body = <>{axis}{names}{d.cats.map((_, i) => d.series.map((s, j) => { const v = s.vals[i] ?? 0, x = left + g * (i + 0.5) - (bw * k) / 2 + bw * j; return <g key={`${i}-${j}`}><rect x={x + 1} y={Math.min(Y(0), Y(v))} width={Math.max(1.5, bw - 2)} height={Math.abs(Y(v) - Y(0))} fill={col(s.color)} rx={Math.min(5, bw / 5)} />{d.values && bw > z * 1.1 && label(x + bw / 2, Y(v) + (v < 0 ? z : -z * 0.4), fmt(v), 'middle', ink, true)}</g>; }))}<line x1={left} x2={left + W} y1={Y(0)} y2={Y(0)} stroke={soft} /></>; }
      else body = <>{axis}{names}{d.series.map((s, j) => { const pts = d.cats.map((_, i) => [left + g * (i + 0.5), Y(s.vals[i] ?? 0)]); const c = col(s.color); return <g key={j}>{d.kind === 'area' && pts.length > 0 && <path d={`M${pts[0][0]} ${Y(0)}L${pts.map((p) => p.join(' ')).join('L')}L${pts[pts.length - 1][0]} ${Y(0)}Z`} fill={c} fillOpacity={0.2} />}{d.kind !== 'scatter' && <polyline points={pts.map((p) => p.join()).join(' ')} fill="none" stroke={c} strokeWidth={Math.max(2.5, z / 5)} strokeLinejoin="round" strokeLinecap="round" />}{pts.map((p, i) => <g key={i}><circle cx={p[0]} cy={p[1]} r={d.kind === 'scatter' ? z * 0.42 : z * 0.26} fill={c} stroke={th.bg} strokeWidth={1.5} />{d.values && label(p[0], p[1] - z * 0.6, fmt(s.vals[i] ?? 0), 'middle', ink, true)}</g>)}</g>; })}</>;
    }
  }
  const keyW = keys.map((k) => Math.min(k.name.length, 18) * z * 0.5 + z * 2.2), total = keyW.reduce((a, b) => a + b, 0); let kx = Math.max(z, (w - total) / 2);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display: 'block', fontFamily: fontStack(th.body), overflow: 'hidden' }} role="img" aria-label={d.title || `${d.kind} chart`}>
      {d.title && <text x={w / 2} y={z * 1.4} textAnchor="middle" fontSize={z * 1.1} fontWeight={600} fill={th.heading}>{d.title}</text>}
      {body}
      {legend && keys.map((k, i) => { const x = kx; kx += keyW[i]; return x > w - z * 2 ? null : <g key={i}><rect x={x} y={h - z * 1.3} width={z * 0.8} height={z * 0.8} rx={z * 0.2} fill={col(k.color)} /><text x={x + z * 1.15} y={h - z * 0.6} fontSize={z * 0.85} fill={ink}>{k.name.length > 18 ? `${k.name.slice(0, 17)}…` : k.name}</text></g>; })}
    </svg>
  );
});
