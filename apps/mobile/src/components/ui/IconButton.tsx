// SPDX-License-Identifier: AGPL-3.0-only
import type { Icon, IconWeight } from 'phosphor-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { withAlpha } from '../../lib/color.ts';
import { useTheme } from '../../theme.ts';

/** An action that is only an icon: a 24 px glyph in a round 48 px target. */
export function IconButton({
  icon: Glyph,
  label,
  onPress,
  size = 48,
  weight = 'regular',
  color,
  disabled = false,
}: {
  icon: Icon;
  /** What a screen reader says. */
  label: string;
  onPress: () => void;
  /** 44 only where 48 does not fit (a row with several). */
  size?: 48 | 44;
  /** `fill` for something that is on, `bold` for the three dots. */
  weight?: IconWeight;
  /** Another color than the text's: muted, or the one that reads over video. */
  color?: string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const tint = color ?? colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { width: size, height: size },
        pressed && { backgroundColor: withAlpha(tint, 0.12) },
        disabled && styles.disabled,
      ]}
    >
      <Glyph size={24} weight={weight} color={tint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
});
