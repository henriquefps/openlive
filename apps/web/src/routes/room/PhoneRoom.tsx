// SPDX-License-Identifier: AGPL-3.0-only
import {
  ArrowLeftIcon,
  CaretUpIcon,
  DotsThreeVerticalIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { type ChatState } from '@openlive/client';
import type { Member } from '@openlive/protocol';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { unreadLabel } from '../../chat/api.ts';
import type { Crumb } from '../../components/breadcrumbs.ts';
import { useWho, type VoicePeopleProps } from '../../voice/VoicePeople.tsx';
import { MemberAvatar } from '../space/MembersTab.tsx';

// The parts of the room around the stage on a phone: the 56 px header, the row at the bottom while
// out of voice, and the chat as one line.

/** Back, the room's name, how many are here and the menu. */
export function PhoneHeader({
  title,
  subtitle,
  parent,
  here = null,
  actions,
  onPeople,
  onMenu,
}: {
  title: string;
  subtitle?: ReactNode;
  /** Where the arrow goes: the level above the room. */
  parent: Crumb | undefined;
  /** People in the room; null while it loads. */
  here?: number | null;
  /** Before the count (the chat, sideways). */
  actions?: ReactNode;
  onPeople?: () => void;
  onMenu?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <header className="flex min-h-14 shrink-0 items-center px-1 pt-[env(safe-area-inset-top)]">
      {parent?.link && (
        <Button
          variant="ghost"
          size="icon"
          className="size-[48px] rounded-full [&_svg]:size-[24px]!"
          asChild
        >
          <Link
            {...parent.link}
            aria-label={
              parent.label === undefined
                ? t('app.breadcrumb.back')
                : t('app.breadcrumb.backTo', { name: parent.label })
            }
          >
            <ArrowLeftIcon />
          </Link>
        </Button>
      )}
      <div className="flex min-w-0 flex-1 flex-col first:pl-3">
        <h1 className="truncate text-lg leading-snug font-semibold">{title}</h1>
        {subtitle && (
          <p className="truncate text-[0.8125rem] leading-snug text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {actions}
      {here !== null && (
        <Button
          variant="ghost"
          className="h-11 min-w-11 rounded-full px-2.5 tabular-nums [&_svg]:size-5!"
          onClick={onPeople}
          aria-haspopup="dialog"
          data-tour="room-presence"
        >
          <UsersIcon aria-hidden />
          <span aria-hidden>{here}</span>
          <span className="sr-only">{t('room.present.title', { count: here })}</span>
        </Button>
      )}
      {onMenu && <MenuButton onClick={onMenu} />}
    </header>
  );
}

export function MenuButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-[48px] rounded-full [&_svg]:size-[24px]!"
      onClick={onClick}
      aria-label={t('room.phone.menu')}
      aria-haspopup="dialog"
      data-tour="room-menu"
      data-testid="room-menu"
    >
      <DotsThreeVerticalIcon weight="bold" />
    </Button>
  );
}

/** Out of the room's voice: who is in it, and the way in. */
export function JoinDock({
  people,
  onPeople,
  children,
}: {
  people: VoicePeopleProps;
  onPeople: () => void;
  /** Join voice; nothing for someone who may not. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const who = useWho(people.members);
  const { participants } = people;
  return (
    <div className="flex min-h-16 items-center gap-2 px-3.5" data-testid="join-dock">
      <button
        type="button"
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left text-[0.8125rem] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onPeople}
        disabled={participants.length === 0}
      >
        {participants.length > 0 && (
          <span aria-hidden className="flex shrink-0 -space-x-2">
            {participants.slice(0, 3).map((p) => {
              const person = who(p.userId);
              return (
                <span key={p.userId} className="rounded-full ring-2 ring-background">
                  <MemberAvatar name={person.name} avatarUrl={person.avatarUrl} />
                </span>
              );
            })}
          </span>
        )}
        <span>
          {participants.length > 0
            ? t('room.phone.inVoice', { count: participants.length })
            : t('room.stage.emptyVoice')}
        </span>
      </button>
      {children}
    </div>
  );
}

/** The chat as one line: the last message and what is unread. */
export function ChatLine({
  state,
  members,
  onOpen,
}: {
  state: ChatState;
  members: readonly Member[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const last = state.messages.at(-1);
  const name = last?.authorName || t('chat.accountRemoved');
  return (
    <button
      type="button"
      className="mx-2 mt-2 flex min-h-14 shrink-0 items-center gap-2.5 rounded-lg border bg-card py-1.5 pr-3 pl-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      onClick={onOpen}
      aria-label={
        state.unread > 0
          ? `${t('chat.open')} (${t('chat.unread', { count: state.unread })})`
          : t('chat.open')
      }
      data-testid="chat-toggle"
      data-tour="room-chat-toggle"
    >
      {last && (
        <MemberAvatar
          name={name}
          avatarUrl={members.find((m) => m.userId === last.userId)?.avatarUrl}
        />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">
          {last ? (
            <>
              <span className="font-semibold">{name}</span> {last.text}
            </>
          ) : (
            t('chat.empty')
          )}
        </span>
        <span className="text-[0.8125rem] text-muted-foreground">{t('chat.title')}</span>
      </span>
      {state.unread > 0 && (
        <Badge variant="secondary" className="h-6 min-w-6 px-2" data-testid="chat-unread">
          {unreadLabel(state.unread)}
        </Badge>
      )}
      <CaretUpIcon aria-hidden className="size-4.5 shrink-0" />
    </button>
  );
}
