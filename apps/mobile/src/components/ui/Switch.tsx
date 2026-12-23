// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import {
  SWITCH,
  SWITCH_BORDER,
  SWITCH_SMALL,
  thumbOffset,
  toggleColors,
} from '../../lib/toggle-colors.ts';
import { useTheme } from '../../theme.ts';

/**
 * A switch drawn in the theme colors. The platform one tints its thumb with the Android accent
 * (teal) whatever thumbColor is, so this is drawn by hand.
 */
export function Switch({
  value,
  onValueChange,
  label,
  disabled = false,
  small = false,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  /** 44 x 26, for a row that is the touch target itself (SwitchRow). */
  small?: boolean;
}) {
  const { colors } = useTheme();
  const c = toggleColors(colors, value);
  const size = small ? SWITCH_SMALL : SWITCH;
  const thumb = size.height - 2 * size.padding;
  const [x] = useState(() => new Animated.Value(thumbOffset(size, value)));

  useEffect(() => {
    Animated.timing(x, {
      toValue: thumbOffset(size, value),
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [size, value, x]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onValueChange(!value)}
      style={[
        styles.track,
        {
          width: size.width,
          height: size.height,
          borderRadius: size.height / 2,
          paddingLeft: size.padding - SWITCH_BORDER,
          backgroundColor: value ? c.trackOn : c.trackOff,
          borderColor: value ? c.trackOn : colors.border,
        },
        disabled && styles.disabled,
      ]}
    >
      <Animated.View
        style={{
          width: thumb,
          height: thumb,
          borderRadius: thumb / 2,
          backgroundColor: c.thumb,
          transform: [{ translateX: x }],
        }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { borderWidth: SWITCH_BORDER, justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
