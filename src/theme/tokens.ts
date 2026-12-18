import { Platform } from 'react-native'

/**
 * Colour and shape tokens: monochrome, in the manner of ChatGPT. Near black
 * (dark) or near white (light) ground, grey surfaces, and one strong primary:
 * a white fill with a dark icon in dark mode, a black fill with a white icon
 * in light mode. Colour carries a state only:
 *
 * - `unread` (blue): a chat with words you have not read.
 * - `needsYou` (orange): a request that waits for you.
 * - `readFill` (green): the fill of "Mark as read" (a swipe, a button).
 *
 * The older role names stay so that every screen compiles. `accent`,
 * `accentFill` and `inverse` are now the primary (ink), not a lime.
 */
export interface Palette {
  bg: string
  paper: string
  ink: string
  muted: string
  line: string
  soft: string
  /** Text, an icon or a line that must stand out: the strongest ink. */
  accent: string
  /** A quiet fill behind a chosen row or chip. */
  accentBg: string
  /** The primary action: a button, a badge, a mark. Always with `onAccent` on it. */
  accentFill: string
  onAccent: string
  /** A small strong mark (a count, a short label): same as the primary. */
  inverse: string
  onInverse: string
  unread: string
  needsYou: string
  /** Text or an icon on `needsYou` or `unread`. */
  onState: string
  readFill: string
  green: string
  greenBg: string
  red: string
  redBg: string
  /** The solid red of the button that ends a call, always with white on it. */
  endFill: string
  /** The tint of a glass surface where the system glass is not available (a blur shows through it). */
  glass: string
  /** The hairline edge of a glass surface. */
  glassEdge: string
}

export const light: Palette = {
  bg: '#f5f5f7',
  paper: '#ffffff',
  ink: '#0d0d0d',
  muted: '#6e6e73',
  line: '#e5e5ea',
  soft: '#ececef',
  accent: '#000000',
  accentBg: '#e9e9ec',
  accentFill: '#0d0d0d',
  onAccent: '#ffffff',
  inverse: '#0d0d0d',
  onInverse: '#ffffff',
  unread: '#0a6cff',
  needsYou: '#f28c00',
  onState: '#ffffff',
  readFill: '#2f9e68',
  green: '#1d7a50',
  greenBg: '#e3f2e9',
  red: '#c4271f',
  redBg: '#fbe7e6',
  endFill: '#d93a3f',
  glass: 'rgba(255, 255, 255, 0.72)',
  glassEdge: 'rgba(0, 0, 0, 0.08)'
}

export const dark: Palette = {
  bg: '#0b0b0c',
  paper: '#1c1c1e',
  ink: '#ececec',
  muted: '#98989f',
  line: '#2c2c2e',
  soft: '#232325',
  accent: '#ffffff',
  accentBg: '#2c2c2e',
  accentFill: '#ffffff',
  onAccent: '#0b0b0c',
  inverse: '#ffffff',
  onInverse: '#0b0b0c',
  unread: '#3b8cff',
  needsYou: '#ff9f0a',
  onState: '#0b0b0c',
  readFill: '#2f9e68',
  green: '#4cc38a',
  greenBg: '#12291e',
  red: '#ff6b6b',
  redBg: '#3a1d1f',
  endFill: '#e5484d',
  glass: 'rgba(44, 44, 46, 0.6)',
  glassEdge: 'rgba(255, 255, 255, 0.14)'
}

/** A colour of the palette, part of the way to clear: for a fill or a line that must work on any ground. */
export function fade(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16)

  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export const radius = { sm: 10, md: 14, lg: 22, pill: 999 } as const


/**
 * The height of a line of text, a hair under the whole number. iOS draws a
 * text in a box of the height that the layout gave it. In a tall list that
 * height comes out a fraction short (68.9998 for three lines of 23), and iOS
 * then leaves the last line out and lets the line before it run off the
 * edge. A line height that is not a whole number of pixels makes the layout
 * round the box up, so the box always has a little room. The 0.07 is small
 * enough not to be seen and does not add up to a whole pixel under a hundred
 * lines.
 */
export const lineOf = (height: number) => height - 0.07

export const type = {
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: lineOf(23) },
  label: { fontSize: 15, fontWeight: '600' },
  small: { fontSize: 13 }
} as const

/** `Menlo` exists on iOS only. Android names its fixed-width font `monospace`. */
export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' })

/** Minimum touch target, in points. */
export const TOUCH = 44

/** At this width and above, the app shows a list and a detail pane side by side. */
export { TABLET_MIN_WIDTH } from '@/core/layout'
