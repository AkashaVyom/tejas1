import type { Color, Theme } from './types';

const t = (id: string, name: string, dark: boolean, c: string, head = 'Space Grotesk', body = 'Inter'): Theme => {
  const [bg, surface, text, muted, heading, accent, accent2, accent3] = c.split(' ').map((x) => '#' + x);
  return { id, name, dark, bg, surface, text, muted, heading, accent, accent2, accent3, head, body };
};
/*                                     bg     surface text   muted  heading accent accent2 accent3 */
export const THEMES: Theme[] = [
  t('orbit', 'Orbit', true, '080B12 162033 E2E8F0 94A3B8 F8FAFC 38BDF8 2563EB A78BFA'),
  t('daylight', 'Daylight', false, 'FFFFFF EEF4FF 1E293B 5B6B82 080B12 2563EB 0284C7 7C3AED'),
  t('radiance', 'Radiance', false, 'FFFBF2 FFEFD0 3A2A14 7A6648 2A1B08 C2570C B45309 0F766E'),
  t('ink', 'Ink', false, 'FFFFFF F1F1EF 26262B 6B6B73 0B0B0E 18181B 52525B DC2626', 'Inter', 'Inter'),
  t('forest', 'Forest', true, '0C1C17 17322A DCEBE3 8FB3A3 F3FBF7 34D399 FBBF24 38BDF8'),
  t('lecture', 'Lecture', false, 'FBFCFE E6EEF8 22324A 5C6E87 12233D 1D4ED8 D97706 0F766E', 'Lora', 'Inter'),
  t('journal', 'Journal', false, 'FAF7F2 EFE7DA 33291F 7B6C5B 1F1710 9F1239 1E40AF 92600A', 'Playfair Display', 'Lora'),
  t('grape', 'Grape', true, '160F2B 271B49 E9E3FA A89BD0 FFFFFF C084FC F472B6 38BDF8', 'Poppins', 'Poppins'),
  t('coral', 'Coral', false, 'FFFFFF FFF0EE 33272A 7C6A6E 1F1215 E11D48 EA580C 0E7490', 'Poppins', 'Poppins'),
  t('terminal', 'Terminal', true, '0B0F14 161D27 D6E2EE 7F92A8 FFFFFF 4ADE80 22D3EE F59E0B', 'JetBrains Mono', 'Inter'),
];
export const themeById = (id: string) => THEMES.find((x) => x.id === id) ?? THEMES[0];

const TOKENS: Record<string, keyof Theme> = { bg: 'bg', surface: 'surface', text: 'text', muted: 'muted', heading: 'heading', accent: 'accent', accent2: 'accent2', accent3: 'accent3' };
/** A colour as something the browser can paint. */
export const paint = (c: Color | undefined, th: Theme): string => (!c || c === 'none' ? 'transparent' : c[0] === '@' ? (th[TOKENS[c.slice(1)] ?? 'text'] as string) : c);
export const fontName = (f: string | undefined, th: Theme) => (f === '@head' ? th.head : !f || f === '@body' ? th.body : f);

const lum = (hex: string) => { const f = (i: number) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Black or white, whichever reads better on this colour. */
export const onColor = (hex: string) => (hex[0] === '#' && contrast(hex, '#ffffff') < contrast(hex, '#080b12') ? '#080B12' : '#FFFFFF');
/** Colours for charts and diagrams, in order. */
export const series = ['@accent', '@accent2', '@accent3', '@muted', '#F59E0B', '#14B8A6', '#EC4899', '#84CC16'];
