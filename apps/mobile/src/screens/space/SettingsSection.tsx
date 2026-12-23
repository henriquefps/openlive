// SPDX-License-Identifier: AGPL-3.0-only
import { type Space, spaceAbilities } from '@openlive/client';
import type { RoomCapabilities } from '@openlive/protocol';
import { SignOut, Trash } from 'phosphor-react-native';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, Field } from '../../components/ui.tsx';
import {
  type Confirmation,
  ConfirmSheet,
  Eyebrow,
  Group,
  GroupedPage,
  ListRow,
  SwitchRow,
} from '../../components/ui/index.ts';
import {
  aboveCeiling,
  ALL_CAPABILITIES,
  CAPABILITIES,
  ceilingOf,
  isValidCapabilities,
  sameCapabilities,
  toggle,
} from '../../lib/capabilities.ts';
import {
  currentLimits,
  invalidLimits,
  type LimitKey,
  LIMITS,
  settingsPatch,
  toField,
} from '../../lib/space-view.ts';
import { toast } from '../../notices/notify.ts';
import { useSpaceActions } from '../../space-queries.ts';
import { useTheme } from '../../theme.ts';
import { ErrorLine, Hint, type SectionProps, useErrorToast } from './shared.tsx';

/**
 * Space settings: the name, the limits (each only lowering the platform's), whether members
 * invite guests and the room features; then delete (owner) or leave (anyone else), as the web.
 */
export function SettingsSection({
  origin,
  space,
  selfId,
  page,
  onLeft,
}: SectionProps & {
  /** The space is gone for this person (deleted, or left): back to the list of spaces. */
  onLeft: () => void;
}) {
  return (
    <SettingsForm
      // Saved values that changed (here or elsewhere) start the form over.
      key={JSON.stringify(space.settings) + space.name}
      origin={origin}
      space={space}
      page={page}
    >
      {spaceAbilities(space).deleteSpace || space.role !== null ? (
        <LeaveGroup origin={origin} space={space} selfId={selfId} onLeft={onLeft} />
      ) : null}
    </SettingsForm>
  );
}

function SettingsForm({
  origin,
  space,
  page,
  children,
}: Omit<SectionProps, 'selfId'> & {
  /** Under the form: what ends the space for this person. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const editable = spaceAbilities(space).updateSettings;
  const { updateSpace } = useSpaceActions(origin, space.id);
  const saved: Record<LimitKey, string> = {
    maxStreams: toField(space.settings.maxStreams),
    maxViewersPerStream: toField(space.settings.maxViewersPerStream),
    maxBitrateKbps: toField(space.settings.maxBitrateKbps),
    quickRoomHours: toField(space.settings.quickRoomHours),
  };
  const savedInvite = space.settings.membersCanInviteGuests !== false;
  const [name, setName] = useState(space.name);
  const [limits, setLimits] = useState(saved);
  const [membersInvite, setMembersInvite] = useState(savedInvite);
  // What the space's rooms may have, within what the platform allows.
  const allowedNow = ceilingOf(space.effectiveSettings);
  const platform = space.platformCapabilities ?? ALL_CAPABILITIES;
  const [allowed, setAllowed] = useState<RoomCapabilities>(allowedNow);
  const allowedValid = isValidCapabilities(allowed) && aboveCeiling(allowed, platform).length === 0;
  const invalid = invalidLimits(limits);
  const current = currentLimits(space);
  const changed =
    name.trim() !== space.name ||
    LIMITS.some((key) => limits[key] !== saved[key]) ||
    membersInvite !== savedInvite ||
    !sameCapabilities(allowed, allowedNow);

  const discard = () => {
    setName(space.name);
    setLimits(saved);
    setMembersInvite(savedInvite);
    setAllowed(allowedNow);
    updateSpace.reset();
  };

  const submit = () => {
    const capabilities = sameCapabilities(allowed, allowedNow) ? null : allowed;
    updateSpace.mutate(
      {
        ...(name.trim() !== space.name ? { name: name.trim() } : {}),
        settings: settingsPatch(limits, membersInvite, capabilities),
      },
      { onSuccess: () => toast(t('space.settings.saved')) },
    );
  };

  return (
    <GroupedPage
      {...page}
      title={t('space.settings.title')}
      intro={editable ? t('space.settings.description') : t('space.settings.readOnly')}
      footer={
        editable && changed ? (
          <>
            <Button label={t('mobile.discard')} variant="outline" onPress={discard} />
            <Button
              label={t('common.save')}
              disabled={!name.trim() || invalid.length > 0 || !allowedValid}
              busy={updateSpace.isPending}
              onPress={submit}
            />
          </>
        ) : undefined
      }
    >
      <ErrorLine error={updateSpace.error} />
      <Field
        label={t('space.settings.name')}
        value={name}
        onChangeText={setName}
        maxLength={80}
        editable={editable}
        invalid={!name.trim()}
      />
      <View style={styles.limits}>
        <View style={styles.limitsTitle}>
          <Eyebrow>{t('mobile.space.limits')}</Eyebrow>
        </View>
        {LIMITS.map((key) => (
          <View key={key} style={styles.limit}>
            <Field
              label={t(`space.settings.limits.${key}`)}
              value={limits[key]}
              onChangeText={(v) => setLimits({ ...limits, [key]: v })}
              placeholder={String(current[key])}
              keyboardType="number-pad"
              editable={editable}
              invalid={invalid.includes(key)}
            />
            <Hint>{t('space.settings.limits.current', { value: current[key] })}</Hint>
          </View>
        ))}
        {editable ? <Hint>{t('space.settings.limits.hint')}</Hint> : null}
      </View>
      <Group title={t('space.tabs.invites')}>
        <SwitchRow
          title={t('space.settings.membersCanInviteGuests')}
          description={t('space.settings.membersCanInviteGuestsHint')}
          disabled={!editable}
          value={membersInvite}
          onValueChange={setMembersInvite}
        />
      </Group>
      <Group
        title={t('space.settings.capabilities.title')}
        footnote={
          isValidCapabilities(allowed)
            ? t('space.settings.capabilities.description')
            : t('capabilities.atLeastOne')
        }
      >
        {CAPABILITIES.map((key) => (
          <SwitchRow
            key={key}
            title={t(`capabilities.${key}.label`)}
            description={
              platform[key]
                ? t(`capabilities.${key}.description`)
                : t('capabilities.notAllowedPlatform')
            }
            disabled={!editable || !platform[key]}
            value={allowed[key]}
            onValueChange={(on) => setAllowed(toggle(allowed, key, on))}
          />
        ))}
      </Group>
      {children}
    </GroupedPage>
  );
}

/** Delete the space (its owner) or leave it (anyone else), alone at the end. */
function LeaveGroup({
  origin,
  space,
  selfId,
  onLeft,
}: {
  origin: string;
  space: Space;
  selfId: string;
  onLeft: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { deleteSpace, leaveSpace } = useSpaceActions(origin, space.id);
  const onError = useErrorToast();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const kind = spaceAbilities(space).deleteSpace ? 'delete' : 'leave';
  const pending = deleteSpace.isPending || leaveSpace.isPending;
  const run = () =>
    kind === 'delete'
      ? deleteSpace.mutate(undefined, { onSuccess: onLeft, onError })
      : leaveSpace.mutate(selfId, { onSuccess: onLeft, onError });
  return (
    <>
      <Group
        title={t(`space.settings.${kind}.title`)}
        footnote={t(`space.settings.${kind}.description`)}
      >
        <ListRow
          icon={kind === 'delete' ? Trash : SignOut}
          title={t(`space.settings.${kind}.action`)}
          tone="destructive"
          disabled={pending}
          trailing={pending ? <ActivityIndicator color={colors.mutedForeground} /> : undefined}
          onPress={() =>
            setConfirmation({
              title: t(`space.settings.${kind}.confirmTitle`, { name: space.name }),
              message: t(`space.settings.${kind}.confirm`),
              action: t(`space.settings.${kind}.action`),
              onConfirm: run,
            })
          }
        />
      </Group>
      <ConfirmSheet confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  limits: { gap: 12 },
  // As the titles of the groups.
  limitsTitle: { paddingHorizontal: 14 },
  limit: { gap: 4 },
});
