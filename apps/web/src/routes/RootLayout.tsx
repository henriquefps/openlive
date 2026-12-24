// SPDX-License-Identifier: AGPL-3.0-only
import {
  DownloadSimpleIcon,
  GearSixIcon,
  ShieldCheckIcon,
  UserListIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { type Me, meQuery } from '../api/auth.ts';
import { instanceIdentityQuery } from '../api/instance.ts';
import { QuotaBanner } from '../components/admin/QuotaBanner.tsx';
import { AppMark } from '../components/AppMark.tsx';
import { ShellBottomBars } from '../components/BottomBars.tsx';
import { unreadLabel, useTotalUnread } from '../chat/api.ts';
import { MentionNotices } from '../chat/MentionNotices.tsx';
import { LanguageSelect } from '../components/LanguageSelect.tsx';
import { SidebarRooms } from '../components/SidebarRooms.tsx';
import { ThemeMenu } from '../components/ThemeMenu.tsx';
import { UserMenu } from '../components/UserMenu.tsx';
import { useProfileLanguage } from '../i18n/use-profile-language.ts';
import { useTutorialScreen } from '../tutorial/context.ts';
import { TutorialProvider } from '../tutorial/TutorialProvider.tsx';
import { useKeyboard } from '../hooks/use-phone.ts';
import { useFullPage } from '../components/full-page.ts';
import { cn } from '@/lib/utils';
import { useAwayWatch } from '../player/watch-host.ts';
import { MiniPlayer, useMiniDocked, WatchHostProvider, WatchOutlet } from '../player/WatchHost.tsx';
import { VoiceConnected } from '../voice/VoiceConnected.tsx';
import { VoiceSessionProvider } from '../voice/VoiceSessionProvider.tsx';
import { VoiceGlobalShortcuts } from '../voice/VoiceGlobalShortcuts.tsx';
import { VoiceSinkRouting } from '../voice/VoiceSinkRouting.tsx';
import { HubNotices, NoticeProvider } from '../notices/AppNotices.tsx';
import { PushKeeper } from '../push/PushKeeper.tsx';

/** Where the toasts go in the phone's room. */
const UNDER_THE_VIDEO = {
  position: 'top-center',
  offset: { top: 56 },
  // Set by the room (RoomView.tsx): under the video, or under the header.
  mobileOffset: { top: 'var(--phone-toast-top, 4rem)' },
} as const;

/** Above the shell's bottom bar, so its buttons stay free. */
const OVER_THE_BARS = {
  offset: { bottom: 'calc(24px + var(--shell-bottom, 0px))' },
  mobileOffset: { bottom: 'calc(16px + var(--shell-bottom, 0px))' },
} as const;

// Inset layout (hfps-app-ui "Surfaces"): the top bar and the sidebar sit on --background, and all
// content is one raised --card surface (SidebarInset). Below 768 px the sidebar is a sheet. The
// voice session lives here, so the voice goes on while the user browses (voice/session.ts): its
// "Voice connected" panel sits at the bottom of the sidebar, in the top bar while the sidebar is
// folded, or above the bottom of the screen on
// phones. The stream being watched lives here too (player/watch-host.ts): outside its room it is a
// card over that panel, or a row at the bottom while the sidebar is folded. The sound notices (notices/) sit inside it, to watch the rooms the tab has open.
export function RootLayout() {
  const { t } = useTranslation();
  useProfileLanguage();
  // The room on a phone is the whole screen: no top bar, sidebar or card around it. Above an open
  // keyboard it takes what is left, which the iPhone does not do by itself.
  const fullPage = useFullPage();
  const keyboard = useKeyboard();
  return (
    <TooltipProvider delayDuration={300}>
      <VoiceSessionProvider>
        <WatchHostProvider>
          <NoticeProvider>
            <TutorialProvider>
              <SidebarProvider className="flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] max-md:pb-[env(safe-area-inset-bottom)]">
                <a
                  href="#content"
                  className="sr-only rounded-md bg-card px-3 py-2 text-sm focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {t('app.skipToContent')}
                </a>
                <WatchOutlet />
                <TopBar hidden={fullPage} />
                <div className={cn('flex flex-1', fullPage && '*:data-[slot=sidebar]:hidden')}>
                  <AppSidebar />
                  <SidebarInset
                    id="content"
                    tabIndex={-1}
                    className={
                      fullPage
                        ? 'fixed inset-x-0 top-0 z-30 m-0! h-dvh min-w-0 rounded-none! bg-background shadow-none! outline-none'
                        : 'm-2 mt-0 min-w-0 rounded-xl border bg-card shadow-xs outline-none md:peer-data-[variant=inset]:mt-0 md:peer-data-[variant=inset]:shadow-xs'
                    }
                    style={
                      fullPage && keyboard
                        ? { top: keyboard.top, height: keyboard.height }
                        : undefined
                    }
                  >
                    {!(fullPage && keyboard) && <QuotaBanner />}
                    <Outlet />
                    <ShellBottomBars show={!fullPage} />
                  </SidebarInset>
                </div>
              </SidebarProvider>
            </TutorialProvider>
          </NoticeProvider>
        </WatchHostProvider>
      </VoiceSessionProvider>
      {/* In the phone's room, under the video: the message field and the voice row stay free. */}
      <Toaster {...(fullPage ? UNDER_THE_VIDEO : OVER_THE_BARS)} />
    </TooltipProvider>
  );
}

function TopBar({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation();
  const me = useQuery(meQuery);
  const identity = useQuery(instanceIdentityQuery);
  // Signed out, the page itself says which server this is, with its address (ADR 0065).
  const instance = me.data === null ? null : identity.data;
  const name = instance?.name ?? t('app.name');
  const { state, isMobile } = useSidebar();
  const away = useAwayWatch();
  useTutorialScreen('topbar', Boolean(me.data));
  return (
    <header
      className={cn(
        'sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center gap-2 bg-background px-2 md:px-4',
        // Narrow, with the voice controls here: icons alone for the language and the person.
        'max-lg:has-[[role=toolbar]]:**:data-[slot=select-value]:hidden max-lg:has-[[role=toolbar]]:**:data-[slot=user-name]:hidden',
        // The notices below stay mounted.
        hidden && 'hidden',
      )}
    >
      <SidebarTrigger label={t('app.sidebar.toggle')} />
      <Link
        to="/"
        aria-label={t('app.home', { name })}
        title={instance?.name ?? undefined}
        className="flex min-w-0 items-center gap-2 rounded-md px-1 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {instance?.icon ? (
          <img src={instance.icon} alt="" className="size-7 shrink-0 rounded-md object-cover" />
        ) : (
          <AppMark />
        )}
        <span className="truncate">{name}</span>
      </Link>
      {/* The sidebar's panel, while the sidebar is folded. The phone's room has its own voice row. */}
      {!isMobile && !hidden && state === 'collapsed' && !away?.withVoice && (
        <div className="mx-auto min-w-0">
          <VoiceConnected variant="header" />
        </div>
      )}
      <div className="ml-auto flex items-center gap-1">
        <div className="flex items-center gap-1" data-tour="topbar-preferences">
          <LanguageSelect compact />
          <ThemeMenu />
        </div>
        <div className="flex" data-tour="topbar-user">
          <UserMenu />
        </div>
      </div>
      {/* Chat mentions from any room, wherever the user is (docs/PROTOCOL.md 7.6), and your
          own streams' notices from the hub. */}
      {me.data && <MentionNotices />}
      {me.data && <HubNotices />}
      {me.data && <PushKeeper userId={me.data.user.id} />}
      {me.data && <VoiceSinkRouting />}
      {me.data && <VoiceGlobalShortcuts />}
    </header>
  );
}

const NAV = [
  { to: '/spaces', key: 'spaces', icon: UsersThreeIcon, prefixes: ['/spaces', '/s/'] },
  { to: '/settings', key: 'settings', icon: GearSixIcon, prefixes: ['/settings'] },
  { to: '/download', key: 'download', icon: DownloadSimpleIcon, prefixes: ['/download'] },
] as const;

/** The platform admin's entry, or the claim page while the instance has no admin (PLANO 15.1). */
function adminNav(me: Me | null | undefined) {
  if (me?.user.isPlatformAdmin) {
    return [
      {
        to: '/admin',
        label: 'admin.nav.platform',
        icon: ShieldCheckIcon,
        prefix: '/admin',
        exclude: '/admin/users',
      },
      { to: '/admin/users', label: 'admin.nav.users', icon: UserListIcon, prefix: '/admin/users' },
    ] as const;
  }
  if (me?.adminClaimable) {
    return [
      { to: '/admin/claim', label: 'admin.nav.claim', icon: ShieldCheckIcon, prefix: '/admin' },
    ] as const;
  }
  return [];
}

function AppSidebar() {
  const { t } = useTranslation();
  const { setOpenMobile, isMobile, state } = useSidebar();
  const fullPage = useFullPage();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const me = useQuery(meQuery);
  const unread = useTotalUnread();
  const away = useAwayWatch();
  const docked = useMiniDocked();
  return (
    <Sidebar
      variant="inset"
      mobileTitle={t('app.sidebar.title')}
      className="top-(--header-height) h-[calc(100svh-var(--header-height))]! pt-0"
    >
      <SidebarContent>
        <SidebarGroup className="pt-0">
          <nav aria-label={t('app.nav.label')}>
            <SidebarMenu>
              {NAV.map(({ to, key, icon: Icon, prefixes }) => (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton
                    asChild
                    isActive={prefixes.some((prefix) => pathname.startsWith(prefix))}
                  >
                    <Link to={to} onClick={() => setOpenMobile(false)}>
                      <Icon />
                      <span>{t(`app.nav.${key}`)}</span>
                    </Link>
                  </SidebarMenuButton>
                  {key === 'spaces' && unread > 0 && (
                    <SidebarMenuBadge
                      aria-label={t('chat.unread', { count: unread })}
                      data-testid="nav-unread"
                    >
                      {unreadLabel(unread)}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
              {adminNav(me.data).map((item) => {
                const { to, label, icon: Icon, prefix } = item;
                const exclude = 'exclude' in item ? item.exclude : null;
                const active =
                  pathname.startsWith(prefix) && !(exclude && pathname.startsWith(exclude));
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={active}>
                      <Link to={to} onClick={() => setOpenMobile(false)}>
                        <Icon />
                        <span>{t(label)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
        <SidebarRooms pathname={pathname} onNavigate={() => setOpenMobile(false)} />
      </SidebarContent>
      {/* The phone's room has its own voice row; folded, the top bar has the panel. */}
      {!isMobile && !fullPage && state === 'expanded' && (
        <SidebarFooter className="has-[>div:empty]:hidden">
          {/* The stream and the voice of one room are one card. */}
          <div
            className={
              away?.withVoice && !docked
                ? 'flex flex-col overflow-hidden rounded-lg border bg-card shadow-xs *:data-[slot=voice-panel]:rounded-none *:data-[slot=voice-panel]:border-0 *:data-[slot=voice-panel]:border-t *:data-[slot=voice-panel]:shadow-none'
                : 'flex flex-col gap-2'
            }
          >
            <MiniPlayer card />
            <VoiceConnected variant="sidebar" />
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
