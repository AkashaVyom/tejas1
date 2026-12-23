/** Everything a deck is made of. Used by the editor, the exports and the Worker. */

/** '#rrggbb', '#rrggbbaa', 'none', or a theme colour such as '@accent' that follows the theme. */
export type Color = string;
export type Align = 'left' | 'center' | 'right' | 'justify';
export type VAlign = 'top' | 'middle' | 'bottom';

export interface Run {
  t: string;
  b?: boolean; i?: boolean; u?: boolean; s?: boolean;
  /** colour, size, font, sub/superscript, link */
  c?: Color; z?: number; f?: string; v?: 'sub' | 'sup'; a?: string;
}
export interface Para { r: Run[]; l?: 'b' | 'n'; d?: number; al?: Align }
export interface TextBox {
  ps: Para[];
  font: string; size: number; color: Color;
  b?: boolean; i?: boolean; u?: boolean; s?: boolean;
  al?: Align; va?: VAlign; lh?: number; ls?: number; pad?: number; rtl?: boolean;
}

export const SHAPES = ['rect', 'round', 'ellipse', 'triangle', 'diamond', 'pill', 'hexagon', 'pentagon', 'star', 'callout', 'arrow-right', 'arrow-left', 'arrow-up', 'arrow-down', 'line', 'line-arrow', 'line-both', 'elbow'] as const;
export type ShapeKind = (typeof SHAPES)[number];
export const CHARTS = ['column', 'bar', 'stacked', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar'] as const;
export type ChartKind = (typeof CHARTS)[number];
export const DIAGRAMS = ['process', 'timeline', 'cycle', 'pyramid', 'funnel', 'venn', 'org', 'mindmap', 'matrix'] as const;
export type DiagramKind = (typeof DIAGRAMS)[number];
export const ITEM_TYPES = ['text', 'shape', 'image', 'icon', 'table', 'chart', 'diagram', 'math', 'media', 'embed', 'poll'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export type Role2 = 'title' | 'subtitle' | 'body' | 'body2' | 'picture';

export interface Cell { t: string; b?: boolean; al?: Align; bg?: Color; c?: Color }
export interface TableData { head: boolean; band: boolean; size: number; rows: Cell[][]; cols?: number[] }
export interface ChartData { kind: ChartKind; title?: string; legend: boolean; grid: boolean; values: boolean; cats: string[]; series: { name: string; color: Color; vals: number[] }[] }
export interface DiagramData { kind: DiagramKind; nodes: { t: string; d?: number; c?: Color }[] }

export interface Item {
  id: string;
  /** stays the same on copies of a slide, so the Morph transition can match things up */
  mid?: string;
  type: ItemType;
  x: number; y: number; w: number; h: number;
  rot?: number; op?: number; flipX?: boolean; flipY?: boolean;
  lock?: boolean; hide?: boolean; group?: string; name?: string; alt?: string; link?: string;
  shadow?: boolean;
  role?: Role2;
  /** true while a placeholder still shows its hint text */
  hint?: boolean;
  text?: TextBox;
  shape?: { kind: ShapeKind; fill: Color; stroke: Color; sw: number; dash?: boolean; r?: number };
  image?: { src: string; fit: 'cover' | 'contain'; r?: number; bright?: number; contrast?: number; px?: number; py?: number };
  icon?: { name: string; color: Color; sw: number };
  table?: TableData;
  chart?: ChartData;
  diagram?: DiagramData;
  math?: { tex: string; size: number; color: Color };
  media?: { kind: 'video' | 'audio'; src: string; auto?: boolean; loop?: boolean };
  embed?: { src: string };
  poll?: { q: string; opts: string[] };
}

export const EFFECTS = {
  in: ['fade', 'rise', 'fly', 'zoom', 'wipe'],
  emphasis: ['pulse', 'spin', 'grow', 'shake'],
  out: ['fade', 'fly', 'zoom'],
} as const;
export type AnimKind = keyof typeof EFFECTS;
export interface Anim { id: string; item: string; kind: AnimKind; fx: string; on: 'click' | 'with' | 'after'; ms: number; delay: number; dir?: 'left' | 'right' | 'up' | 'down' }

export const TRANSITIONS = ['none', 'fade', 'morph', 'push', 'wipe', 'cover', 'uncover', 'zoom', 'flip', 'dissolve'] as const;
export type TransitionKind = (typeof TRANSITIONS)[number];
export interface Transition { fx: TransitionKind; ms: number; auto?: number }

export type Bg = { type: 'color'; color: Color } | { type: 'gradient'; from: Color; to: Color; angle: number } | { type: 'image'; src: string; dim?: number };

export interface Slide {
  id: string;
  /** a section starts at this slide */
  section?: string;
  layout?: string;
  bg?: Bg;
  notes?: string;
  hidden?: boolean;
  tr?: Transition;
  items: Item[];
  anims: Anim[];
  /** rehearsed time in seconds */
  secs?: number;
}

export interface Theme {
  id: string; name: string; dark: boolean;
  bg: string; surface: string; text: string; muted: string; heading: string; accent: string; accent2: string; accent3: string;
  head: string; body: string;
}
export interface Footer { text?: string; number?: boolean; logo?: string; date?: boolean }

export interface Deck {
  v: 2;
  title: string;
  w: number; h: number;
  theme: Theme;
  footer: Footer;
  slides: Slide[];
}
export type DeckProps = Omit<Deck, 'v' | 'slides'>;
export type SlideProps = Omit<Slide, 'id' | 'items'>;

/* ---- who can do what ---- */
export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';
export const canEdit = (r?: Role) => r === 'owner' || r === 'editor';
export const canComment = (r?: Role) => canEdit(r) || r === 'commenter';

export interface User { id: string; name: string; email: string }
export interface DeckRow {
  id: string; title: string; role: Role; owner: string; updated: number; created: number; count: number;
  star: boolean; folder: string; trashed: number | null; cover: Cover | null; shared: boolean;
}
/** The first slide with what is needed to draw it, for the dashboard. */
export interface Cover { w: number; h: number; theme: Theme; footer: Footer; slide: Slide }

export interface Comment { id: string; slide: string; item?: string; by: string; name: string; text: string; at: number; done: boolean; replies: { id: string; by: string; name: string; text: string; at: number }[] }
export interface VersionRow { id: string; label: string; name: string; at: number; auto: boolean; count: number }
export interface Person { cid: string; name: string; color: string; role: Role; slide?: string; sel?: string[] }

/* ---- presenting live ---- */
export interface Question { id: string; name: string; text: string; votes: number; done: boolean; at: number }
export interface LiveState { code: string; slide: string; step: number; mask: '' | 'black' | 'white'; since: number; watching: number; allowQ: boolean }
export type Votes = Record<string, number[]>;
