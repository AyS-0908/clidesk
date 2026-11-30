import type { EngineInterface } from 'claude-code'

import { BACKGROUNDS, HELP_GUIDE, LAUNCH_CHOICES } from '../lib'
import type { Settings } from '../lib'
import type { Ctx } from './shared'

// The settings page (⚙): it replaces the session list
// under the head. Each setting: its name underlined on its own line, its choices beneath (two columns
// for the launch places: they fit a 52-column pane). A press on a choice applies it at once
// and saves it (store « settings »); ◉ marks the current one. Then the user guide (HELP_GUIDE).
export function settingsView(c: Ctx, $: EngineInterface): unknown[] {
  const { ui: { Box, Button, Text }, st, saveSetting, pickBackground } = c
  const { INK, MUTE, ACCENT } = c.pal
  const cur = st.settings
  const choice = (field: keyof Settings, value: string, label: string, isOn: boolean, onPress: () => Promise<void>, width?: number) => (
    <Box key={`cell:${field}:${value}`} width={width} flexShrink={0}>
      <Button key={`set:${field}:${value}`} plain label={label} onPress={() => (isOn ? undefined : onPress())}>
        <Text color={INK}>{`${isOn ? '◉' : '○'} ${label}`}</Text>
      </Button>
    </Box>
  )
  // One setting: its name, underlined, then its lines of choices one step in.
  const setting = (key: string, name: string, lines: unknown[][]) => (
    <Box key={`setting:${key}`} flexDirection="column" paddingLeft={2} marginTop={1}>
      <Text color={INK} underline>{name}</Text>
      {lines.map((cells, i) => (
        <Box key={`line:${key}:${i}`} flexDirection="row" columnGap={4} paddingLeft={2}>{cells as never}</Box>
      ))}
    </Box>
  )
  const always = (label: string) => `Always ${label.toLowerCase()}`
  const launches = LAUNCH_CHOICES.map(x => choice('launch', x.value, always(x.label), cur.launch === x.value, () => saveSetting({ launch: x.value }), 20))
  const pairs: unknown[][] = []
  for (let i = 0; i < launches.length; i += 2) pairs.push(launches.slice(i, i + 2))
  // The guide: its title, then each section (heading underlined), each paragraph a bullet with a
  // hanging indent, one blank line between two paragraphs.
  const paragraph = (key: string, text: string, bullet: boolean) => (
    <Box key={key} flexDirection="row" paddingLeft={2} marginTop={1}>
      {bullet ? <Text color={MUTE}>{'• '}</Text> : null}
      <Box flexShrink={1}><Text color={MUTE} wrap="wrap">{text}</Text></Box>
    </Box>
  )
  const guide = HELP_GUIDE.flatMap((sec, si) => [
    ...(sec.heading ? [<Box key={`guide-h:${si}`} paddingLeft={2} marginTop={1}><Text color={INK} underline>{sec.heading}</Text></Box>] : []),
    ...sec.lines.map((line, li) => paragraph(`guide:${si}:${li}`, line, sec.heading !== undefined)),
  ])
  return [
    <Text key="settings-title" color={ACCENT} weight="bold">SETTINGS</Text>,
    setting('background', 'Background', [BACKGROUNDS.map(b => choice('background', b.value, b.label, cur.background === b.value, () => pickBackground(b.value)))]),
    setting('launch', '↗ and + open', [[choice('launch', 'ask', 'Always ask', cur.launch === 'ask', () => saveSetting({ launch: 'ask' }))], ...pairs]),
    setting('ram', 'RAM line', [[
      choice('ram', 'shown', 'Shown', cur.ram === 'shown', () => saveSetting({ ram: 'shown' })),
      choice('ram', 'hidden', 'Hidden', cur.ram === 'hidden', () => saveSetting({ ram: 'hidden' })),
    ]]),
    <Box key="help-head" marginTop={2}><Text color={ACCENT} weight="bold">USER GUIDE</Text></Box>,
    ...guide,
  ]
}
