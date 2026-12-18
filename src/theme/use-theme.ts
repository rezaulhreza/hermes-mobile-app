import { useColorScheme, useWindowDimensions } from 'react-native'

import { dark, light, type Palette, TABLET_MIN_WIDTH } from './tokens'

export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? dark : light
}

/** The palette of a place that may keep one look in both modes (the terminal is always dark). */
export function usePalette(scheme?: 'light' | 'dark'): Palette {
  const system = useTheme()

  return scheme ? (scheme === 'dark' ? dark : light) : system
}

export function useIsTablet(): boolean {
  return useWindowDimensions().width >= TABLET_MIN_WIDTH
}
