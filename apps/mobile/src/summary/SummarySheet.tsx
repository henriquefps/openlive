// SPDX-License-Identifier: AGPL-3.0-only
import type { TFunction } from 'i18next';
import { At, Broadcast, ChatCircle } from 'phosphor-react-native';
import { useTranslation } from 'react-i18next';
import { Group, ListRow, Sheet } from '../components/ui/index.ts';
import { clock, type ServerSummary, type SummaryItem } from './model.ts';

const ICONS = { stream: Broadcast, mentions: At, unread: ChatCircle };

/** What happened while the app was away: a group per server, each line a room to open. */
export function SummarySheet({
  summary,
  onOpenRoom,
  onClose,
}: {
  summary: readonly ServerSummary[];
  onOpenRoom: (origin: string, item: SummaryItem) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Sheet grouped open={summary.length > 0} onClose={onClose} title={t('summary.title')}>
      {summary.map((server) => (
        <Group
          key={server.origin}
          title={server.serverName}
          footnote={server.more > 0 ? t('summary.more', { count: server.more }) : undefined}
        >
          {server.items.map((item) => (
            <ListRow
              key={`${item.kind}/${item.roomId}/${item.kind === 'stream' ? item.at : ''}`}
              icon={ICONS[item.kind]}
              title={itemText(item, t, i18n.language)}
              chevron
              onPress={() => onOpenRoom(server.origin, item)}
            />
          ))}
        </Group>
      ))}
    </Sheet>
  );
}

/** "Ana streamed at 20:15 in geral", "3 mentions in geral", "2 unread messages in geral". */
export function itemText(item: SummaryItem, t: TFunction, locale: string): string {
  switch (item.kind) {
    case 'stream':
      return t('summary.stream', {
        who: item.who,
        time: clock(item.at, locale),
        room: item.roomName,
      });
    case 'mentions':
      return t('summary.mentions', { count: item.count, room: item.roomName });
    case 'unread':
      return t('summary.unread', { count: item.count, room: item.roomName });
  }
}
