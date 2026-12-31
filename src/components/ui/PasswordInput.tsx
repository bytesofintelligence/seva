import { useState } from 'react';
import { TouchableOpacity } from 'react-native';
import { Input } from './Input';
import { ThemedText } from '../themed-text';
import { Colors } from '@/constants/design-tokens';
import type { TextInputProps } from 'react-native';

interface PasswordInputProps extends Omit<TextInputProps, 'secureTextEntry'> {
  label?: string;
  placeholder?: string;
  error?: string;
  helperText?: string;
  size?: 'sm' | 'md' | 'lg';
  testID?: string;
}

export function PasswordInput({
  label,
  placeholder = '••••••••',
  error,
  helperText,
  size = 'md',
  testID,
  ...rest
}: PasswordInputProps) {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  return (
    <Input
      label={label}
      placeholder={placeholder}
      error={error}
      helperText={helperText}
      testID={testID}
      secureTextEntry={!isPasswordVisible}
      icon={
        <TouchableOpacity
          onPress={() => setIsPasswordVisible(!isPasswordVisible)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel={isPasswordVisible ? 'Hide password' : 'Show password'}
        >
          <ThemedText
            style={{
              fontSize: 13,
              lineHeight: 18,
              fontWeight: '600',
              color: Colors.primary,
            }}
          >
            {isPasswordVisible ? 'Hide' : 'Show'}
          </ThemedText>
        </TouchableOpacity>
      }
      {...rest}
    />
  );
}
