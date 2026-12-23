// SPDX-License-Identifier: AGPL-3.0-only
/* eslint-disable i18next/no-literal-string -- sample data, on a screen only development builds open */
import {
  Bell,
  Broadcast,
  ChatCircle,
  CornersOut,
  DeviceMobile,
  DotsThreeVertical,
  GearSix,
  Hash,
  Info,
  Microphone,
  MicrophoneSlash,
  Palette as PaletteIcon,
  Plus,
  QrCode,
  SignOut,
  Translate,
  UserMinus,
  Users,
  VideoCameraSlash,
} from 'phosphor-react-native';
import { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { Avatar, InstanceIcon } from '../components/ui.tsx';
import {
  Badge,
  ChoiceRow,
  ConfirmSheet,
  Group,
  GroupedPage,
  IconButton,
  ListRow,
  Sheet,
  SwitchRow,
} from '../components/ui/index.ts';
import { PALETTES, THEMES } from '../lib/settings.ts';
import { useTheme } from '../theme.ts';

const PAGES = ['Servers', 'Friends', 'Settings', 'Voice'] as const;
type Page = (typeof PAGES)[number];
const SERVERS = [
  ['Openlive demo', 'openlive.example.com\nSigned in as Carla'],
  ['Book club', 'books.example.com\nSigned in as Carla'],
  ['Game nights', 'games.example.com\nNot signed in'],
] as const;
const QUALITIES = ['1080p60', '720p60', '480p30'];
const noop = () => {};

/**
 * The kit's pieces, composed as the screens of the redesign, to look at them on a phone in every
 * theme. Development builds only: `adb shell am start -a android.intent.action.VIEW -d openlive://debug/kit`.
 */
export function KitGalleryScreen({ onBack }: { onBack: () => void }) {
  const { modeChoice, palette, setMode, setPalette, colors } = useTheme();
  const [page, setPage] = useState<Page | null>(null);
  const [sheet, setSheet] = useState<'person' | 'quality' | 'confirm' | null>(null);
  const [quality, setQuality] = useState('Automatic');
  const [on, setOn] = useState({ speaking: true, joins: false });
  const back = { onBack: () => setPage(null), backTo: 'Kit gallery' };

  // Before the app's own handler, which would leave the gallery.
  useEffect(() => {
    if (!page) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(null);
      return true;
    });
    return () => subscription.remove();
  }, [page]);

  if (page === 'Servers') {
    return (
      <GroupedPage
        title="Servers"
        intro="The Openlive servers on this phone."
        actions={<IconButton icon={GearSix} label="Settings" onPress={() => setPage('Settings')} />}
      >
        <Group leadingSize={36}>
          {SERVERS.map(([name, description]) => (
            <ListRow
              key={name}
              leading={<InstanceIcon inRow name={name} />}
              title={name}
              description={description}
              chevron
              onPress={noop}
            />
          ))}
        </Group>
        <Group footnote="A quick room's code looks like OL-4821-0937.">
          <ListRow icon={Plus} title="Add a server" tone="action" onPress={noop} />
          <ListRow icon={Hash} title="Join a room with a code" tone="strong" onPress={noop} />
          <ListRow icon={QrCode} title="Scan a QR code" tone="strong" onPress={noop} />
        </Group>
      </GroupedPage>
    );
  }
  if (page === 'Friends') {
    return (
      <GroupedPage
        {...back}
        title="Friends"
        subtitle="Openlive demo"
        intro="Rooms, members and invites of this space."
        onRefresh={noop}
        actions={
          <>
            <IconButton icon={Plus} label="Create a room" onPress={noop} />
            <IconButton icon={DotsThreeVertical} weight="bold" label="Room menu" onPress={noop} />
          </>
        }
      >
        <Group title="Rooms">
          <ListRow
            icon={Broadcast}
            title="Movie night"
            description="Bruno is streaming"
            trailing={<Badge tone="live" label="Live" />}
            chevron
            onPress={noop}
          />
          <ListRow
            icon={ChatCircle}
            title="A room with a long name, to see where it wraps on a narrow phone"
            description="Nobody here"
            trailing={<Badge tone="secondary" label="3" />}
            chevron
            onPress={noop}
          />
        </Group>
        <Group title="Space">
          <ListRow icon={Users} title="Members" value="6" chevron onPress={noop} />
          <ListRow
            icon={Bell}
            title="Requests"
            value="A value too long for its half of the row"
            chevron
            onPress={noop}
          />
          <ListRow icon={GearSix} title="Space settings" disabled chevron onPress={noop} />
        </Group>
      </GroupedPage>
    );
  }
  if (page === 'Settings') {
    return (
      <GroupedPage {...back} title="Settings" intro="Your account and this phone's preferences.">
        <Group title="Account" leadingSize={36}>
          <ListRow
            leading={<Avatar name="Carla" size={36} />}
            title="Carla"
            description="Name and photo on this server"
            chevron
            onPress={noop}
          />
          <ListRow
            icon={DeviceMobile}
            title="Sessions"
            value="2 signed in"
            chevron
            onPress={noop}
          />
        </Group>
        <Group title="Preferences">
          <ListRow icon={Translate} title="Language" value="English" chevron onPress={noop} />
          <ListRow
            icon={PaletteIcon}
            title="Appearance"
            value="System, olive"
            chevron
            onPress={noop}
          />
          <ListRow icon={Microphone} title="Voice" value="Open mic" chevron onPress={noop} />
          <ListRow icon={Bell} title="Notifications" value="7 on" chevron onPress={noop} />
        </Group>
        <Group>
          <ListRow icon={Info} title="About" value="0.1.9" chevron onPress={noop} />
        </Group>
        <Group footnote="Signs this phone out of Openlive demo. Your other servers stay.">
          <ListRow icon={SignOut} title="Sign out" tone="destructive" onPress={noop} />
        </Group>
      </GroupedPage>
    );
  }
  if (page === 'Voice') {
    return (
      <GroupedPage {...back} title="Voice" intro="How you speak and what you hear in rooms.">
        <Group title="Sounds">
          <SwitchRow
            title="Someone starts speaking"
            description="A ring around their photo"
            value={on.speaking}
            onValueChange={(speaking) => setOn({ ...on, speaking })}
          />
          <SwitchRow
            title="Someone joins"
            value={on.joins}
            onValueChange={(joins) => setOn({ ...on, joins })}
          />
          <SwitchRow title="Not available here" disabled value onValueChange={noop} />
        </Group>
        <Group title="Version">
          <ListRow title="This app" value="0.1.9" />
        </Group>
      </GroupedPage>
    );
  }
  return (
    <GroupedPage
      title="Kit gallery"
      onBack={onBack}
      intro="The pieces the screens are made of, in the theme chosen here."
    >
      <Group title="Pages and sheets">
        {PAGES.map((name) => (
          <ListRow key={name} title={name} chevron onPress={() => setPage(name)} />
        ))}
        <ListRow title="Sheet with actions" onPress={() => setSheet('person')} />
        <ListRow title="Sheet with a choice" onPress={() => setSheet('quality')} />
        <ListRow title="Confirmation" onPress={() => setSheet('confirm')} />
      </Group>
      <Group title="Theme" accessibilityRole="radiogroup">
        {THEMES.map((mode) => (
          <ChoiceRow
            key={mode}
            title={mode}
            selected={mode === modeChoice}
            onSelect={() => setMode(mode)}
          />
        ))}
      </Group>
      <Group title="Palette" accessibilityRole="radiogroup">
        {PALETTES.map((id) => (
          <ChoiceRow
            key={id}
            title={id}
            selected={id === palette}
            onSelect={() => setPalette(id)}
          />
        ))}
      </Group>
      <Group title="Icon buttons">
        <ListRow
          title="48 and 44 px"
          trailing={
            <>
              <IconButton icon={GearSix} label="Settings" onPress={noop} />
              <IconButton
                icon={GearSix}
                size={44}
                weight="fill"
                color={colors.primary}
                label="On"
                onPress={noop}
              />
              <IconButton icon={GearSix} size={44} disabled label="Disabled" onPress={noop} />
            </>
          }
        />
      </Group>
      <Sheet
        grouped
        open={sheet === 'person'}
        onClose={() => setSheet(null)}
        leading={<Avatar name="Diego" size={40} />}
        title="Diego"
        description="In voice, camera on"
      >
        <Group>
          <ListRow icon={CornersOut} title="Show camera large" onPress={noop} />
          <ListRow icon={MicrophoneSlash} title="Mute for everyone" onPress={noop} />
          <ListRow icon={VideoCameraSlash} title="Turn camera off" onPress={noop} />
        </Group>
        <Group>
          <ListRow icon={UserMinus} title="Remove from voice" tone="destructive" onPress={noop} />
        </Group>
      </Sheet>
      <Sheet
        grouped
        open={sheet === 'quality'}
        onClose={() => setSheet(null)}
        title="Quality"
        description="Bruno's stream"
      >
        <Group
          accessibilityRole="radiogroup"
          footnote="On mobile data, Automatic starts on the middle quality to save data."
        >
          <ChoiceRow
            title="Automatic"
            description="Now 1080p60. Follows your connection."
            selected={quality === 'Automatic'}
            onSelect={() => setQuality('Automatic')}
          />
          {QUALITIES.map((q) => (
            <ChoiceRow key={q} title={q} selected={quality === q} onSelect={() => setQuality(q)} />
          ))}
        </Group>
      </Sheet>
      <ConfirmSheet
        confirmation={
          sheet === 'confirm'
            ? {
                title: 'Remove Openlive demo?',
                message: 'Takes it off this phone. Your account on the server stays.',
                action: 'Remove',
                onConfirm: noop,
              }
            : null
        }
        onClose={() => setSheet(null)}
      />
    </GroupedPage>
  );
}
