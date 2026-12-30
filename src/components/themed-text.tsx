import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'h1' | 'h2' | 'h3' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

function getFontFamily(weight: number): string {
  if (weight >= 600) return 'Inter-SemiBold';
  if (weight >= 500) return 'Inter-Medium';
  return 'Inter-Regular';
}

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const weight = (() => {
    switch (type) {
      case 'title':
      case 'h1':
      case 'h2':
      case 'h3':
      case 'subtitle':
      case 'smallBold':
        return 600;
      case 'default':
      case 'small':
        return 500;
      default:
        return 400;
    }
  })();

  // A screen that sets its own fontSize but not a lineHeight kept the
  // type's line height (e.g. 24 for 'default'), so big text was clipped
  // top and bottom on iPhone ("Welcome to SEVA", the 🌱, the group size).
  // Give it a line height that fits its size instead.
  // Only where the text is too big for its line, so other spacing is unchanged.
  const flat = StyleSheet.flatten(style) as { fontSize?: number; lineHeight?: number } | undefined;
  const typeLineHeight = (styles as Record<string, { lineHeight?: number }>)[type]?.lineHeight;
  const fitLineHeight =
    flat?.fontSize && !flat.lineHeight && typeLineHeight && flat.fontSize * 1.2 > typeLineHeight
      ? { lineHeight: Math.ceil(flat.fontSize * 1.3) }
      : null;

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'], fontFamily: getFontFamily(weight) },
        type === 'default' && styles.default,
        type === 'title' && styles.title,
        type === 'h1' && styles.h1,
        type === 'h2' && styles.h2,
        type === 'h3' && styles.h3,
        type === 'small' && styles.small,
        type === 'smallBold' && styles.smallBold,
        type === 'subtitle' && styles.subtitle,
        type === 'link' && styles.link,
        type === 'linkPrimary' && styles.linkPrimary,
        type === 'code' && styles.code,
        style,
        fitLineHeight,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
  },
  title: {
    fontSize: 48,
    lineHeight: 52,
  },
  h1: {
    fontSize: 24,
    lineHeight: 30,
  },
  h2: {
    fontSize: 20,
    lineHeight: 26,
  },
  h3: {
    fontSize: 17,
    lineHeight: 22,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 44,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    color: '#0F6E56',
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
  },
});
