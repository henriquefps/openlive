// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings pages as a short list of rows, each opening its own screen (/settings,
 * /admin/settings). Shared by the personal settings and the platform admin pages.
 *
 * The list (SettingsList.tsx)
 *   <SettingsList label={t('…')} header={optional}>
 *     <SettingsGroup label={t('…')}>                     // eyebrow heading, one card of rows
 *       <SettingsRow icon={<PaletteIcon />} link={{ to: '/settings/$screen', params: { screen: 'appearance' } }}
 *                    current={current === 'appearance'} value={t('theme.dark')}>Appearance</SettingsRow>
 *       <SettingsRow icon={…} href="https://…" newTab>Docs</SettingsRow>      // arrow up-right
 *       <SettingsRow icon={…} onClick={replay}>Replay tutorial</SettingsRow>  // an action, no mark
 *       {isAdmin && <SettingsRow … badge={<SettingsBadge tone="warning">…</SettingsBadge>} />}
 *     </SettingsGroup>
 *     <SettingsGroup><SettingsRow tone="destructive" onClick={signOut} …/></SettingsGroup>  // last, alone
 *   </SettingsList>
 *   - `link` (chevron) is a screen or page of the app, `href` (arrow up-right) a page outside it,
 *     `onClick` (no mark) an action. `current` marks the screen shown next to the list (selected
 *     background, aria-current="page"). `value` is the current value, `hint` a second line, `badge`
 *     a status (SettingsBadge: neutral, ok, warning, danger). Admin-only rows are conditional
 *     children; a group with no rows left is not drawn.
 *
 * The page (SettingsLayout.tsx)
 *   <SettingsLayout title listLink={{ to: '/settings' }} screen={idFromUrl | null} defaultScreen
 *                   screens={{ [id]: { title, description, render: () => <…/> } }}
 *                   list={(current) => <MyList current={current} />} />
 *   - `trail` (optional): the levels above the list when it sits below another page (Platform ›
 *     Platform settings): the list's page gets that breadcrumb and back arrow, and each screen's
 *     trail starts there.
 *   - Below 1024 px: the list is a page; each screen is a page with its title and a back arrow to
 *     the list (the breadcrumb). A screen opens at the top; back on the list it is where it was.
 *   - From 1024 px: master-detail. The list on the left, the screen on the right (`defaultScreen`
 *     when the URL names none), each column scrolling on its own.
 *   - On each navigation inside the page, focus moves to the opened screen's title (a heading with
 *     tabIndex -1), so screen readers announce it.
 *   - A screen that saves on request (cost-affecting admin settings) puts its buttons in
 *     <SettingsScreenFooter>: pinned to the bottom of its column, or of the screen below 1024 px.
 *     Screens that save on change need nothing; keep their own saving as it is. To warn before
 *     leaving with unsaved changes, use the router's useBlocker in the screen.
 *   - useSettingsMode(): 'split' (master-detail) or 'page', for a screen that lays out differently.
 *
 * The URLs (screens.ts)
 *   Routes: a parent route at the list's path (beforeLoad guard + component) with two children:
 *   '/' (beforeLoad: an old link → redirect) and '/$screen' (beforeLoad: an unknown screen →
 *   redirect to the list). The parent stays mounted between screens, so the list keeps its scroll.
 *   - screenOf(ids, segment) / isScreen: the screen a URL segment names.
 *   - legacyScreen(ids, legacyMap, location): where an old one-page link (#anchor, ?section=,
 *     ?tab=, ?screen=) goes now; null keeps the list. See router.tsx for /settings.
 */
export { legacyScreen, isScreen, screenOf } from './screens.ts';
export {
  SettingsLayout,
  SettingsScreenFooter,
  useSettingsMode,
  type SettingsScreen,
} from './SettingsLayout.tsx';
export {
  SettingsBadge,
  SettingsGroup,
  SettingsList,
  SettingsRow,
  type SettingsRowProps,
  type SettingsRowTarget,
} from './SettingsList.tsx';
