// A progress ring with a big number in the middle: how many people are
// coming. The ring fills toward the charity's target, but the target itself
// is never printed (volunteers see "12 signed up", not "12 of 35").

import { Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { Colors } from '@/constants/design-tokens';

interface SignupRingProps {
  count: number;
  /** What the ring fills toward. Not shown as a number. */
  target?: number | null;
  size?: number;
  caption?: string;
}

export function SignupRing({ count, target, size = 72, caption = 'signed up' }: SignupRingProps) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = target && target > 0 ? Math.min(count / target, 1) : count > 0 ? 1 : 0;
  // Keep a visible sliver once anyone has signed up.
  const shown = count > 0 ? Math.max(progress, 0.04) : 0;

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityLabel={`${count} ${count === 1 ? 'person' : 'people'} ${caption}`}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={Colors.ringTrack} strokeWidth={strokeWidth} fill="none" />
        <G origin={`${size / 2},${size / 2}`} rotation={-90}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={Colors.primary}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${circumference}`}
            strokeDashoffset={`${circumference * (1 - shown)}`}
            strokeLinecap="round"
          />
        </G>
      </Svg>
      <View
        style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text
          style={{ fontSize: count > 99 ? 18 : 22, lineHeight: count > 99 ? 22 : 26, fontWeight: '700', color: Colors.textPrimary }}
          allowFontScaling={false}
        >
          {count}
        </Text>
        <Text style={{ fontSize: 10, lineHeight: 12, color: Colors.textSecondary }} allowFontScaling={false}>
          {caption}
        </Text>
      </View>
    </View>
  );
}
