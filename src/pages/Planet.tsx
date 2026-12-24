import { ChartColumn, FileUp, Radio, Smartphone, Sparkle, Users, type LucideIcon } from 'lucide-react';
import { Logo } from '../ui/ui';

/** The planet from the AkashaVyom Labs home page. What Tejas does goes around it. */
const STARS = Array.from({ length: 90 }, (_, i) => ({ x: (i * 97.3 + 31) % 720, y: (i * 61.7 + 17) % 480, r: i % 7 === 0 ? 1.1 : 0.6, o: 0.25 + ((i * 37) % 60) / 100 }));
const DOTS = [[148, 330, 25], [585, 158, 20], [548, 336, 20], [292, 392, 15]] as const;
const SPOTS: [number, number, LucideIcon, string, string][] = [
  [36, 12, Users, 'Edit together', '#60a5fa'], [68, 12, Radio, 'Live', '#2dd4bf'], [88, 48, ChartColumn, 'Votes', '#a78bfa'],
  [68, 86, Smartphone, 'Remote', '#a3e635'], [36, 86, FileUp, 'PowerPoint', '#fb923c'], [16, 48, Sparkle, 'Motion', '#f472b6'],
];

export function Planet() {
  return <div role="img" aria-label="Editing together, live audience, votes, phone remote, PowerPoint files and motion around your slides" className="relative aspect-[3/2] w-full max-w-[640px]">
    <svg viewBox="0 0 720 480" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
      <defs>
        <radialGradient id="pl-halo"><stop offset=".62" stopColor="#1d4ed8" stopOpacity=".55" /><stop offset="1" stopColor="#1d4ed8" stopOpacity="0" /></radialGradient>
        <radialGradient id="pl-ball" cx=".66" cy=".68" r=".85"><stop offset=".35" stopColor="#030713" /><stop offset=".8" stopColor="#0a1c46" /><stop offset="1" stopColor="#2f6df0" /></radialGradient>
        <linearGradient id="pl-rim" x1="230" y1="110" x2="470" y2="360" gradientUnits="userSpaceOnUse"><stop stopColor="#e6f6ff" /><stop offset=".3" stopColor="#4d9bff" /><stop offset=".7" stopColor="#1d4ed8" stopOpacity=".35" /><stop offset="1" stopColor="#1d4ed8" stopOpacity=".15" /></linearGradient>
        <radialGradient id="pl-dot"><stop stopColor="#fff" /><stop offset=".18" stopColor="#7cc4ff" stopOpacity=".9" /><stop offset="1" stopColor="#2563eb" stopOpacity="0" /></radialGradient>
        <filter id="pl-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      {STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#dbeafe" opacity={s.o} />)}
      <circle cx="365" cy="238" r="222" fill="url(#pl-halo)" opacity=".7" />
      <circle cx="370" cy="243" r="142" fill="url(#pl-ball)" />
      <circle cx="370" cy="243" r="142" fill="none" stroke="url(#pl-rim)" strokeWidth="10" filter="url(#pl-blur)" />
      <circle cx="370" cy="243" r="142" fill="none" stroke="url(#pl-rim)" strokeWidth="2.5" />
      <g fill="none" stroke="#7cb5ff">
        <ellipse cx="370" cy="243" rx="255" ry="104" transform="rotate(-28 370 243)" strokeOpacity=".75" strokeWidth="1.2" />
        <ellipse cx="370" cy="243" rx="222" ry="136" transform="rotate(24 370 243)" strokeOpacity=".28" />
        <ellipse cx="370" cy="243" rx="300" ry="176" transform="rotate(-22 370 243)" strokeOpacity=".3" strokeDasharray="2 6" />
      </g>
      {DOTS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="url(#pl-dot)" className="animate-pulse motion-reduce:animate-none" style={{ animationDuration: '5s', animationDelay: `${i * -1.3}s` }} />)}
    </svg>
    <div className="absolute top-[50.6%] left-[51.4%] -translate-x-1/2 -translate-y-1/2 scale-70 sm:scale-100"><Logo size={92} /></div>
    {SPOTS.map(([x, y, Icon, name, color]) => <span key={name} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 whitespace-nowrap text-xs text-slate-200 sm:text-[13px]" style={{ left: `${x}%`, top: `${y}%` }}>
      <span className="grid size-10 place-items-center rounded-full border border-[#33466b] bg-[#0b1530]/90 sm:size-12"><Icon size={20} style={{ color }} /></span>{name}</span>)}
  </div>;
}
