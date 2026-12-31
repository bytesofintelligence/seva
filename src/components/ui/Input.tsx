import React, { ReactNode } from 'react';
import { TextInput, View, Text, ViewStyle, TextStyle, TextInputProps } from 'react-native';
import { Search } from 'lucide-react-native';
import { Colors, BorderRadius, Spacing } from '@/constants/design-tokens';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: boolean | ReactNode; // true for search icon, or custom element
  isSearchBar?: boolean; // If true, render as search bar style (for browse page)
  size?: 'sm' | 'md' | 'lg';
  testID?: string;
}

const inputFontSizes: Record<'sm' | 'md' | 'lg', number> = {
  sm: 13,
  md: 14,
  lg: 16,
};

/**
 * Input: Supports both search bars and form inputs
 * - Form inputs: have labels, error states, gaps
 * - Search bars: surfaceMuted fill, 12px radius, no border
 */
export function Input({
  label,
  placeholder = 'Search',
  error,
  helperText,
  icon = false,
  isSearchBar = false,
  size = 'md',
  testID,
  ...rest
}: InputProps) {
  // Multi-line boxes start at least 3 lines tall and grow as you type
  // (up to about 12 lines, then scroll inside).
  const isMultiline = !!rest.multiline;
  const lineHeight = Math.round(inputFontSizes[size] * 1.45);
  const minLines = Math.max(3, rest.numberOfLines ?? 3);
  // Search bar mode: minimal, integrated icon
  if (isSearchBar) {
    const containerStyle: ViewStyle = {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: Colors.surfaceMuted,
      borderRadius: BorderRadius.md, // 12px
      paddingHorizontal: 12,
      // A fixed, compact height (Android adds its own padding inside text
      // boxes otherwise, which made the bar tall).
      height: 38,
    };

    const inputStyle: TextStyle = {
      flex: 1,
      color: Colors.textPrimary,
      fontSize: inputFontSizes[size],
      marginLeft: 8,
      paddingVertical: 0,
    };

    return (
      <View style={containerStyle}>
        {icon === true && (
          <Search size={18} color={Colors.textTertiary} strokeWidth={1.5} />
        )}
        <TextInput
          style={inputStyle}
          placeholder={placeholder}
          placeholderTextColor={Colors.textTertiary}
          testID={testID}
          {...rest}
        />
      </View>
    );
  }

  // Form input mode: label, error handling, gaps
  const containerStyle: ViewStyle = {
    marginBottom: Spacing.lg,
  };

  const labelStyle = {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '500' as const,
    marginBottom: Spacing.sm,
  };

  const inputContainerStyle: ViewStyle = {
    flexDirection: 'row',
    alignItems: isMultiline ? 'flex-start' : 'center',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: error ? 1 : 0,
    borderColor: error ? Colors.category.coral.text : 'transparent',
  };

  const inputStyle: TextStyle = {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: inputFontSizes[size],
    paddingVertical: Spacing.sm,
    ...(isMultiline
      ? {
          lineHeight,
          minHeight: minLines * lineHeight + Spacing.sm * 2,
          maxHeight: 12 * lineHeight + Spacing.sm * 2,
          textAlignVertical: 'top' as const,
        }
      : null),
  };

  const errorStyle = {
    color: Colors.category.coral.text,
    fontSize: 12,
    marginTop: Spacing.xs,
  };

  const helperStyle = {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: Spacing.xs,
  };

  return (
    <View style={containerStyle}>
      {label && <Text style={labelStyle}>{label}</Text>}

      <View style={inputContainerStyle}>
        <TextInput
          style={inputStyle}
          placeholder={placeholder}
          placeholderTextColor={Colors.textTertiary}
          testID={testID}
          {...rest}
        />
        {icon && icon !== true && (
          <View style={{ marginLeft: Spacing.sm }}>{icon}</View>
        )}
      </View>

      {error && <Text style={errorStyle}>{error}</Text>}
      {helperText && !error && <Text style={helperStyle}>{helperText}</Text>}
    </View>
  );
}
