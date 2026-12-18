import { memo } from 'react'
import Svg, { Line } from 'react-native-svg'

/**
 * The view options icon: three centred lines that get shorter from top to
 * bottom, as the SF Symbol `line.3.horizontal.decrease`. Drawn here, so it
 * is the same in a glass button and in the search pill.
 */
export const FilterIcon = memo(function FilterIcon({ colour, size = 22 }: { colour: string; size?: number }) {
  return (
    <Svg accessibilityElementsHidden height={size} viewBox="0 0 24 24" width={size}>
      <Line stroke={colour} strokeLinecap="round" strokeWidth={2} x1={4} x2={20} y1={7} y2={7} />
      <Line stroke={colour} strokeLinecap="round" strokeWidth={2} x1={7} x2={17} y1={12} y2={12} />
      <Line stroke={colour} strokeLinecap="round" strokeWidth={2} x1={10} x2={14} y1={17} y2={17} />
    </Svg>
  )
})
