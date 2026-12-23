// SPDX-License-Identifier: AGPL-3.0-only
import { CaretRight, Check, type Icon } from 'phosphor-react-native';
import { type ReactNode, useContext } from 'react';
import {
  type AccessibilityProps,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { font, useTheme } from '../../theme.ts';
import { LeadingSizeContext, ROW_PADDING } from './Group.tsx';
import { Switch } from './Switch.tsx';

const GAP = 12;
/** Above this text size (the phone's setting) a value beside the title would break it in mid-word. */
const LARGE_TEXT = 1.15;
const NO_TOUCH = 'none';
const HIDE = 'no-hide-descendants';

/**
 * `action`: the one accent of the view (Add a server); `strong`: a neutral action beside it;
 * `destructive`: alone in the last group.
 */
export type RowTone = 'default' | 'strong' | 'action' | 'destructive';

interface RowText {
  title: string;
  /** Under the title: what the row does or its state. A line break starts another line. */
  description?: string | undefined;
  disabled?: boolean;
  /**
   * Names people typed end in "…" instead of wrapping: the title alone, or each line of the
   * description too.
   */
  truncate?: 'title' | 'all' | undefined;
}

function RowFrame({
  title,
  description,
  disabled = false,
  truncate,
  start,
  tone = 'default',
  onPress,
  children,
  ...a11y
}: RowText & {
  start?: ReactNode;
  tone?: RowTone;
  onPress?: (() => void) | undefined;
  /** What sits at the right end. */
  children?: ReactNode;
} & Pick<AccessibilityProps, 'accessibilityRole' | 'accessibilityState' | 'accessibilityLabel'>) {
  const { colors } = useTheme();
  const leadingSize = useContext(LeadingSizeContext);
  const color =
    tone === 'action'
      ? colors.primary
      : tone === 'destructive'
        ? colors.destructive
        : colors.foreground;
  const strong = tone === 'action' || tone === 'strong';
  const content = (
    <>
      <View
        style={[
          styles.hairline,
          {
            left: ROW_PADDING + (start ? leadingSize + GAP : 0),
            backgroundColor: colors.border,
          },
        ]}
      />
      {start ? <View style={[styles.start, { width: leadingSize }]}>{start}</View> : null}
      <View style={styles.text}>
        <Text
          style={[styles.title, strong && styles.strong, { color }]}
          numberOfLines={truncate ? 1 : undefined}
        >
          {title}
        </Text>
        {description?.split('\n').map((line, index) => (
          <Text
            key={index}
            style={[styles.description, { color: colors.mutedForeground }]}
            numberOfLines={truncate === 'all' ? 1 : undefined}
          >
            {line}
          </Text>
        ))}
      </View>
      {children}
    </>
  );
  const style = [
    styles.row,
    start && description ? styles.tall : undefined,
    disabled && styles.disabled,
  ];
  // Not one accessible element: a button in `trailing` would be out of a screen reader's reach.
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      {...a11y}
      accessibilityState={{ ...a11y.accessibilityState, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { backgroundColor: colors.muted }]}
    >
      {content}
    </Pressable>
  );
}

/**
 * A row of a Group: opens a screen (`chevron`), does something right here (no chevron), or only
 * informs (no `onPress`). The whole row is the target.
 */
export function ListRow({
  icon: RowIcon,
  leading,
  value,
  trailing,
  chevron = false,
  tone = 'default',
  description,
  ...row
}: RowText & {
  /** A Phosphor icon, drawn in the row's tone. */
  icon?: Icon | undefined;
  /** In place of the icon: a 36 px picture (Avatar, InstanceIcon), in a Group with `leadingSize={36}`. */
  leading?: ReactNode;
  /** The current value, muted, at the end (under the title when the phone's text is large). */
  value?: string | undefined;
  /** After the value: a Badge, small avatars, a spinner. */
  trailing?: ReactNode;
  /** The row opens a screen. */
  chevron?: boolean;
  tone?: RowTone;
  /** Absent: the row only informs. */
  onPress?: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const valueBelow = useWindowDimensions().fontScale > LARGE_TEXT;
  const iconColor =
    tone === 'action'
      ? colors.primary
      : tone === 'destructive'
        ? colors.destructive
        : colors.mutedForeground;
  return (
    <RowFrame
      {...row}
      description={
        valueBelow ? [description, value].filter(Boolean).join('\n') || undefined : description
      }
      tone={tone}
      start={leading ?? (RowIcon ? <RowIcon size={20} color={iconColor} /> : null)}
    >
      {value && !valueBelow ? (
        <Text style={[styles.value, { color: colors.mutedForeground }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {chevron ? <CaretRight size={16} color={colors.mutedForeground} /> : null}
    </RowFrame>
  );
}

/** One option of a single choice, in a Group with `accessibilityRole="radiogroup"`: a check at the end of the chosen one. */
export function ChoiceRow({
  selected,
  onSelect,
  leading,
  ...row
}: RowText & {
  selected: boolean;
  onSelect: () => void;
  /** What the option looks like: the swatch of a palette. */
  leading?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <RowFrame
      {...row}
      start={leading}
      onPress={onSelect}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      {selected ? <Check size={20} weight="bold" color={colors.primary} /> : null}
    </RowFrame>
  );
}

/** On or off: the whole row toggles the switch at its end. */
export function SwitchRow({
  value,
  onValueChange,
  accessibilityLabel,
  inset = false,
  ...row
}: RowText & {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** Whose switch it is, when the title alone does not say. */
  accessibilityLabel?: string;
  /** Belongs to the row above: starts where that row's text does. */
  inset?: boolean;
}) {
  return (
    <RowFrame
      {...row}
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      start={inset ? <View /> : null}
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <View pointerEvents={NO_TOUCH} importantForAccessibility={HIDE} accessibilityElementsHidden>
        <Switch small label={row.title} value={value} onValueChange={onValueChange} />
      </View>
    </RowFrame>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    paddingHorizontal: ROW_PADDING,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
  },
  tall: { minHeight: 60 },
  disabled: { opacity: 0.5 },
  // Just above the row, so the group's border clips the first one, whatever the rows are wrapped in.
  hairline: { position: 'absolute', top: -1, right: 0, height: 1 },
  start: { alignItems: 'center' },
  text: { flex: 1 },
  title: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
  strong: { fontFamily: font.medium },
  description: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  value: { fontFamily: font.regular, fontSize: 14, maxWidth: '50%', flexShrink: 1 },
});
