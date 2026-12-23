// SPDX-License-Identifier: AGPL-3.0-only
import { spaceAbilities } from '@openlive/client';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChartBar,
  EnvelopeSimple,
  GearSix,
  type Icon,
  Plus,
  UserPlus,
  Users,
} from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AvatarSourceProvider } from '../components/ui.tsx';
import { Group, GroupedPage, IconButton, ListRow, Skeleton } from '../components/ui/index.ts';
import { useApi, useAuthHeaders } from '../hooks.ts';
import {
  currentSection,
  isSpaceQuery,
  type SpaceSection,
  visibleSections,
} from '../lib/space-view.ts';
import { useScope } from '../queries.ts';
import { useInvites, useJoinRequests, useMembers, useSpace } from '../space-queries.ts';
import { InvitesSection } from './space/InvitesSection.tsx';
import { MembersSection } from './space/MembersSection.tsx';
import { NewRoomSheets } from './space/NewRoomSheets.tsx';
import { RequestsSection } from './space/RequestsSection.tsx';
import { RoomsSection } from './space/RoomsSection.tsx';
import { SettingsSection } from './space/SettingsSection.tsx';
import { QueryFailure } from './space/shared.tsx';
import { StatusSection } from './space/StatusSection.tsx';

const ICONS: Record<Exclude<SpaceSection, 'rooms'>, Icon> = {
  members: Users,
  invites: EnvelopeSimple,
  requests: UserPlus,
  status: ChartBar,
  settings: GearSix,
};

/**
 * A space: its rooms, then a row for each other section the role may open (Members, Invites,
 * Requests, Status, Settings), each a page of its own over the space. The section on screen is
 * kept in the route. Pull down to read the space's data again.
 */
export function SpaceScreen({
  origin,
  spaceId,
  spaceName,
  section,
  refreshKey,
  onSection,
  onBack,
  onLeft,
  onOpenRoom,
}: {
  origin: string;
  spaceId: string;
  spaceName: string;
  /** The section the route asks for (absent: the space itself). */
  section: SpaceSection | undefined;
  /** Changes when a room was closed, so the unread counts are fetched again. */
  refreshKey: number;
  onSection: (section: SpaceSection) => void;
  /** From a section to the space, from the space to its server. */
  onBack: () => void;
  /** The space is gone for this person: out of it, whatever is on screen. */
  onLeft: () => void;
  onOpenRoom: (roomId: string, roomName: string) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const scope = useScope(origin);
  const headers = useAuthHeaders(useApi(origin));
  const space = useSpace(origin, spaceId);
  const data = space.data;
  const abilities = data ? spaceAbilities(data) : null;
  // The counts of the rows; without one (offline, not allowed) the row has no value.
  const members = useMembers(origin, spaceId);
  const invites = useInvites(origin, spaceId, abilities?.viewInvites === true);
  const requests = useJoinRequests(origin, spaceId, abilities?.decideJoinRequests === true);
  const [adding, setAdding] = useState(false);

  // Pull to refresh: the spinner is the pull's own, not the background revalidation's.
  const [pulling, setPulling] = useState(false);
  const reload = () => {
    if (!scope) return;
    setPulling(true);
    void queryClient
      .refetchQueries({ predicate: (q) => isSpaceQuery(q.queryKey, scope, spaceId) })
      .finally(() => setPulling(false));
  };

  const sections = abilities ? visibleSections(abilities) : [];
  const current = currentSection(sections, section);
  const title = data?.name ?? spaceName;
  const shell = { onBack, refreshing: pulling, onRefresh: reload };

  if (!data || !scope || !abilities) {
    return (
      <GroupedPage {...shell} title={title} backTo={t('app.nav.spaces')}>
        {space.isError ? (
          <QueryFailure error={space.error} onRetry={() => void space.refetch()} />
        ) : (
          <Skeleton height={160} />
        )}
      </GroupedPage>
    );
  }

  const active = members.data?.filter((m) => m.bannedAt === null).length;
  const values: Partial<Record<SpaceSection, string | undefined>> = {
    members: active === undefined ? undefined : String(active),
    invites: invites.data?.length
      ? t('mobile.space.invitesValue', { count: invites.data.length })
      : undefined,
    requests: requests.data?.length
      ? t('mobile.space.requestsValue', { count: requests.data.length })
      : undefined,
  };
  const props = {
    origin,
    space: data,
    selfId: scope.userId,
    page: {
      ...shell,
      title: t(`space.tabs.${current}`),
      subtitle: title,
      backTo: title,
    },
  };
  return (
    <AvatarSourceProvider origin={origin} headers={headers}>
      {/* Stays mounted under a section, so back finds it where it was scrolled. */}
      <View style={current === 'rooms' ? styles.fill : styles.hidden}>
        <GroupedPage
          {...shell}
          title={title}
          intro={t('space.intro')}
          backTo={t('app.nav.spaces')}
          actions={
            abilities.createFixedRoom || abilities.createQuickRoom ? (
              <IconButton
                icon={Plus}
                label={t('mobile.space.newRoom')}
                onPress={() => setAdding(true)}
              />
            ) : undefined
          }
        >
          <RoomsSection
            origin={origin}
            space={data}
            refreshKey={refreshKey}
            onOpenRoom={onOpenRoom}
          />
          <Group title={t('mobile.space.group')}>
            {sections.flatMap((name) =>
              name === 'rooms' ? (
                []
              ) : (
                <ListRow
                  key={name}
                  icon={ICONS[name]}
                  title={name === 'settings' ? t('space.settings.title') : t(`space.tabs.${name}`)}
                  value={values[name]}
                  chevron
                  onPress={() => onSection(name)}
                />
              ),
            )}
          </Group>
        </GroupedPage>
        <NewRoomSheets
          open={adding}
          onClose={() => setAdding(false)}
          origin={origin}
          space={data}
          onOpenRoom={onOpenRoom}
        />
      </View>
      {current === 'members' ? <MembersSection {...props} /> : null}
      {current === 'invites' ? <InvitesSection {...props} /> : null}
      {current === 'requests' ? <RequestsSection {...props} /> : null}
      {current === 'status' ? <StatusSection {...props} /> : null}
      {current === 'settings' ? <SettingsSection {...props} onLeft={onLeft} /> : null}
    </AvatarSourceProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
});
