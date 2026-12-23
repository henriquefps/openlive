// SPDX-License-Identifier: AGPL-3.0-only
import { type Space, spaceAbilities } from '@openlive/client';
import type { RoomCapabilities, RoomVisibility } from '@openlive/protocol';
import { DoorOpen, Lightning } from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, Field } from '../../components/ui.tsx';
import { ChoiceRow, Group, ListRow, Sheet } from '../../components/ui/index.ts';
import { ceilingOf, firstTemplate, type Template, TEMPLATES } from '../../lib/capabilities.ts';
import { checkFixedRoom } from '../../lib/space-view.ts';
import { toast } from '../../notices/notify.ts';
import { useSpaceActions } from '../../space-queries.ts';
import { useTheme } from '../../theme.ts';
import { TemplatePicker } from './RoomsSection.tsx';
import { ErrorLine, Hint } from './shared.tsx';

const VISIBILITIES: readonly RoomVisibility[] = ['space', 'restricted'];

/** The plus of a space: a permanent room or a quick one, whichever the role allows. */
export function NewRoomSheets({
  open,
  onClose,
  origin,
  space,
  onOpenRoom,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  space: Space;
  onOpenRoom: (roomId: string, roomName: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const abilities = spaceAbilities(space);
  const { createQuickRoom: quick } = useSpaceActions(origin, space.id);
  const [creating, setCreating] = useState(false);

  const openQuick = () =>
    quick.mutate(undefined, {
      onSuccess: ({ room, code }) => {
        onClose();
        toast(t('space.rooms.quickCreated', { code }));
        onOpenRoom(room.id, room.name);
      },
    });

  return (
    <>
      <Sheet
        grouped
        open={open}
        onClose={() => {
          onClose();
          quick.reset();
        }}
        title={t('mobile.space.newRoom')}
      >
        <Group>
          {abilities.createFixedRoom ? (
            <ListRow
              icon={DoorOpen}
              title={t('mobile.space.permanentRoom')}
              description={t('mobile.space.permanentRoomHint')}
              onPress={() => {
                onClose();
                setCreating(true);
              }}
            />
          ) : null}
          {abilities.createQuickRoom ? (
            <ListRow
              icon={Lightning}
              title={t('space.rooms.quickAction')}
              description={t('mobile.space.quickRoomHint')}
              disabled={quick.isPending}
              trailing={
                quick.isPending ? <ActivityIndicator color={colors.mutedForeground} /> : undefined
              }
              onPress={openQuick}
            />
          ) : null}
        </Group>
        <ErrorLine error={quick.error} />
      </Sheet>
      <CreateRoomSheet
        open={creating}
        onClose={() => setCreating(false)}
        origin={origin}
        space={space}
        onCreated={(roomId, roomName) => {
          setCreating(false);
          onOpenRoom(roomId, roomName);
        }}
      />
    </>
  );
}

/** The web's CreateFixedRoomDialog: name, address, who sees it, what the room has. */
function CreateRoomSheet({
  open,
  onClose,
  origin,
  space,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  space: Space;
  onCreated: (roomId: string, roomName: string) => void;
}) {
  const { t } = useTranslation();
  const actions = useSpaceActions(origin, space.id);
  const create = actions.createFixedRoom;
  const ceiling = ceilingOf(space.effectiveSettings);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<RoomVisibility>('space');
  const [template, setTemplate] = useState<Template>(() => firstTemplate(ceiling));
  const [capabilities, setCapabilities] = useState<RoomCapabilities>(() => ({
    ...TEMPLATES[firstTemplate(ceiling)],
  }));
  const check = checkFixedRoom({ name, slug, capabilities }, ceiling);

  const reset = () => {
    setName('');
    setSlug(null);
    setVisibility('space');
    setTemplate(firstTemplate(ceiling));
    setCapabilities({ ...TEMPLATES[firstTemplate(ceiling)] });
    create.reset();
  };
  const close = () => {
    onClose();
    reset();
  };

  const submit = () =>
    create.mutate(
      { name: name.trim(), slug: check.slug, visibility, settings: { capabilities } },
      {
        onSuccess: (room) => {
          reset();
          onCreated(room.id, room.name);
        },
      },
    );

  const pick = (next: Template) => {
    setTemplate(next);
    if (next !== 'custom') setCapabilities({ ...TEMPLATES[next] });
  };

  return (
    <Sheet
      grouped
      open={open}
      onClose={close}
      title={t('space.rooms.create.title')}
      description={t('space.rooms.create.description')}
    >
      <Field
        label={t('space.rooms.create.name')}
        value={name}
        onChangeText={setName}
        maxLength={80}
        autoFocus
      />
      <View style={styles.address}>
        <Field
          label={t('space.rooms.create.slug')}
          value={check.slug}
          onChangeText={(v) => setSlug(v.toLowerCase())}
          maxLength={48}
          autoCapitalize="none"
          autoCorrect={false}
          invalid={check.slug !== '' && !check.slugValid}
        />
        <Hint>
          {t('spaces.create.slugHint', { path: `/s/${space.slug}/r/${check.slug || '…'}` })}
        </Hint>
      </View>
      <Group title={t('space.rooms.create.visibility')} accessibilityRole="radiogroup">
        {VISIBILITIES.map((value) => (
          <ChoiceRow
            key={value}
            title={t(`space.rooms.visibility.${value}`)}
            description={t(`space.rooms.visibility.${value}Hint`)}
            selected={value === visibility}
            onSelect={() => setVisibility(value)}
          />
        ))}
      </Group>
      <TemplatePicker
        template={template}
        capabilities={capabilities}
        ceiling={ceiling}
        onTemplate={pick}
        onCapabilities={setCapabilities}
      />
      <ErrorLine error={create.error} />
      <Button
        label={t('space.rooms.create.submit')}
        disabled={!check.valid}
        busy={create.isPending}
        onPress={submit}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({ address: { gap: 6 } });
