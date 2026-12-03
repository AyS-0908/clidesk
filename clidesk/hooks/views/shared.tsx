import type { EngineInterface, Timer } from 'claude-code'

import { addGroup, baseName, bytesText, cacheLast, cacheLeftText, canClose, clip, DEFAULT_SETTINGS, foldDefault, gitFolders, isCacheLow, isListed, isOpenSession, LAUNCH_CHOICES, LETTER_TEXT, linkKey, linkName, moveTo, nameOf, NO_GROUP, untitledLabel, whenText } from '../lib'
import type { Background, CliGroups, GitLetter, GitRow, LaunchChoice, Liveness, MemRow, Names, Notes, Palette, PidFile, Row, Settings } from '../lib'

// What the Sessions view draws with: the colours, the pane state, the folds and the pieces (fold,
// block, row, a session's links and files, the launch menu). A view imports this file and lib.ts,
// never register.tsx.

// The pane's palettes (White, Cream, Green, Dark, picked on the settings page): the engine paints the body PAPER, so every text in it names a colour of its palette (the
// terminal's own text colour would vanish on a light body), each at least 4.5:1 on PAPER, the heading
// blue ACCENT 3:1 (read as bold or as a heading); TITLE the orange title (its version is not bold:
// 4.5:1); MUTE replaces dimColor; TIP = the label card shown
// above an action symbol while the pointer is on it, INK on it (paletteIssues, lib.ts, checks them
// all). The only colour literals of the plugin. White = the first palette's colours, plus TITLE. Input and the
// pick strips (« Move to… », the launch menu) take no colour: they sit on a FIELD strip, the theme's
// inverse text colour (a theme name, not part of a palette), which always stands out from the
// terminal's own text colour (a palette colour may not: INK vanishes on a dark theme's black strip).
export const PALETTES: Record<Background, Palette> = {
  white: { PAPER: '#ffffff', INK: '#1f2328', MUTE: '#59636e', ACCENT: '#4792e6', TITLE: '#c2410c', OK: '#1a7f37', WARN: '#9a6700', LINK: '#0969da', RED: '#cf222e', TIP: '#eaeef2' },
  // Cream and Green need their own blue: #4792e6 falls under 3:1 on them.
  cream: { PAPER: '#f6ebcf', INK: '#1f2328', MUTE: '#545b65', ACCENT: '#2a6fc2', TITLE: '#a8390a', OK: '#17702f', WARN: '#7a5200', LINK: '#0759b8', RED: '#b31d28', TIP: '#e6d6ad' },
  green: { PAPER: '#e3f1e0', INK: '#1f2328', MUTE: '#525c66', ACCENT: '#2a6fc2', TITLE: '#a8390a', OK: '#146a2c', WARN: '#7a5200', LINK: '#0759b8', RED: '#b31d28', TIP: '#c9e2c3' },
  dark: { PAPER: '#16191d', INK: '#e6edf3', MUTE: '#9da5ae', ACCENT: '#58a6ff', TITLE: '#ffa657', OK: '#3fb950', WARN: '#d29922', LINK: '#6cb6ff', RED: '#ff7b72', TIP: '#30363d' },
}
export const FIELD = 'inverseText'
// « Open » drawn as a monochrome arrow (no open-door emoji exists, 🚪 is coloured and wide).
export const OPEN = '↗'
// « Move to a group » drawn as a monochrome folder (black and white like the other
// symbols; 📁 is a yellow emoji).
export const FILE = '🗀'
// « Notes » drawn as a monochrome note page (💡 stays a yellow emoji in Windows Terminal, even with the
// text presentation selector U+FE0E).
export const NOTE = '🗉'

// A session's links (by row key) and a folder's files (by folder, shared by its sessions), as read.
export type LinksState = { state: 'loading' | 'ok' | 'missing' | 'error'; answers: string[][]; isCut: boolean; busy: boolean }
export type GitState = { at: number; state: 'loading' | 'ok' | 'nogit' | 'nogitexe' | 'nofolder' | 'error'; rows: GitRow[]; more: number; busy: boolean }

// What the pane shows, one per registration (a reload or a test starts afresh); refresh() fills it.
export const newState = () => ({
  view: {
    kill: undefined as string | undefined,
    // The one session whose links and files are unfolded (its row key; never saved), and whether its
    // earlier answers' links are shown.
    details: undefined as string | undefined,
    older: false,
    // Its « ▾ Links » and « ▾ Files » folded by a press (open again on the next session unfolded).
    linksFolded: false,
    filesFolded: false,
    // Sections the user folded or unfolded (id → open), kept in the store « view » for every session;
    // an id not in it takes foldDefault. Read once, at the first refresh.
    open: new Map<string, boolean>(),
    isViewRead: false,
    // The session whose « Move to… » strip (🗀) is open, one at a time (its row key), and the key of its
    // « New group » name field while it shows (« + New group… » pressed).
    moving: undefined as string | undefined,
    groupKey: undefined as string | undefined,
    // The launch menu open, one at a time: a row's key (« ↗ », a copy: `menuFork`) or `group:<name>`
    // (a group's « + », a new session).
    menu: undefined as string | undefined,
    menuFork: false,
    // The session whose name field (✎) is open, one at a time, its key and the text typed in it so far
    // (undefined while the store is read at the press: the field is drawn once it answers).
    naming: undefined as string | undefined,
    nameKey: undefined as string | undefined,
    draft: undefined as string | undefined,
    // The session whose note field (🗉) is open, one at a time (never with the name field), its key and
    // the text typed in it so far: what the field draws, whatever a refresh reads (undefined while the
    // store is read at the press).
    noting: undefined as string | undefined,
    noteKey: undefined as string | undefined,
    noteDraft: undefined as string | undefined,
    // Raised at every press opening ✎'s, 🗉's or « + New group… »'s field: the field's key carries it, so
    // each opening is a new field to the engine, which draws the text it is given (`value`), never the
    // text typed into an earlier opening.
    fields: 0,
    // Each row's and group's symbols as drawn when a field opened (`symbols`' copy): while a field is
    // open they are drawn so (a symbol appearing or going above the field moved the keyboard out of
    // the pane). A row or group drawn since draws as it is.
    frozen: undefined as Map<string, Symbols> | undefined,
    // The field the keyboard was last asked for, and whether the pane does not hold it: the line
    // under that field says where typing goes.
    asked: undefined as string | undefined,
    away: false,
    // The settings page shows instead of the list (⚙; never saved: a new pane opens on the list).
    settings: false,
  },
  isPaneOpen: false,
  // Each group's session order while the pane is open (row keys, by list: `c:<group>` its sessions,
  // `b:<group>` those with no history yet), held from the first drawing once the live sessions are
  // known and a memory read answered after the pane opened (`mem.answers` past `orderFrom`); cleared
  // when the pane opens from closed.
  order: new Map<string, string[]>(),
  orderFrom: 0,
  // What the last drawing of the list drew that a refresh can change: `r:<row key>` → its ✕ (the session
  // it ends; none: no ✕), `g:<group>` → its « + » (the folder it opens in) or its ✕ (`del`), or neither.
  symbols: new Map<string, Symbols>(),
  // Store « settings » (shared by every session), read once before the pane's first opening; this
  // pane's copy (a failed save keeps the choice here).
  settings: { ...DEFAULT_SETTINGS } as Settings,
  isSettingsRead: false,
  // The live sessions of the PC: the button's count, the pane's open sessions, « this session ».
  // Two readings know them: `tasklist` with the pid files (`list`) and the memory probe with the pid
  // files (`probe`), each as it last answered; `isCut`: the pid files last read (by either) held a live
  // one that does not parse. `isKnown` (set by `setKnown`, register.tsx) = no such file and at least one
  // reading answered.
  live: {
    selfId: undefined as string | undefined,
    files: [] as PidFile[],
    isKnown: false,
    list: 'loading' as 'loading' | 'ok' | 'error',
    probe: 'loading' as 'loading' | 'ok' | 'error',
    isCut: false,
    at: -Infinity,
  },
  links: new Map<string, LinksState>(),
  git: new Map<string, GitState>(),
  mem: { at: -Infinity, state: 'loading' as 'loading' | 'ok' | 'error', rows: [] as MemRow[], desktop: 0, terminal: 0, free: undefined as number | undefined, busy: false, closing: false, cache: new Map<string, number>(), answers: 0 },
  session: undefined as Timer | undefined,
  data: {
    loaded: false,
    cli: [] as Row[],
    // The projects folder was listed at the last refresh: only then may a user group show ✕.
    cliListed: false,
    running: new Set<string>(),
    runningAt: -Infinity,
    groups: { names: [], assign: {} } as CliGroups,
    // Names given in CliDesk (✎), store « names »: read once, at the first refresh.
    names: {} as Names,
    // Notes (🗉), store « notes »: read at every refresh; this pane's copy.
    notes: {} as Notes,
  },
  // This pane's note saves, run one after the other (an older text never lands after a newer one), and
  // whether the last one failed (its toast is said once until a save succeeds).
  noteSaves: Promise.resolve() as Promise<void>,
  noteFailed: false,
  // This pane's name saves, one after the other (a field opened meanwhile reads the store after them).
  nameSaves: Promise.resolve() as Promise<void>,
  // Parsed files, keyed by path, kept while their size and time are unchanged.
  cache: new Map<string, { stamp: string; value: unknown }>(),
  timer: undefined as Timer | undefined,
  busy: false,
})
export type State = ReturnType<typeof newState>
export type Symbols = { kill?: MemRow; folder?: string; del?: boolean }

// A section's fold: the user's last choice, else its default (foldDefault). A change is saved for
// every session (store « view »); a failed save keeps the change for this pane only.
export function isUnfolded(st: State, id: string) {
  return st.view.open.get(id) ?? foldDefault(id)
}

export function setUnfolded(st: State, $: EngineInterface, id: string, isOpen: boolean) {
  st.view.open.set(id, isOpen)
  void $.store.set('view', { open: Object.fromEntries(st.view.open) }).catch(() => undefined)
}

export function redraw($: EngineInterface) {
  $.ui.invalidate('ui.render')
}

// What the view draws with, in one argument: the components of `$.ui.resolve(e)`, the pane state, the
// pane width, the time and the palette of this drawing (`pal`: the one source of every colour); the actions stay in register.tsx and come in here as
// closures over `$`. `$` comes beside it, never inside (the engine refuses `$` put in an object or
// handed to a function not declared in a file of the module).
export type Ui = ReturnType<EngineInterface['ui']['resolve']>
export type Ctx = {
  ui: Ui
  st: State
  cols: number
  now: number
  pal: Palette
  closeSession: (row: MemRow, title: string) => Promise<void>
  openResume: (r: Row, fork: boolean, choice: LaunchChoice) => Promise<void>
  openNew: (cwd: string, choice: LaunchChoice) => Promise<void>
  openLink: (link: string) => Promise<void>
  saveGroups: (change: (groups: CliGroups) => CliGroups) => Promise<void>
  saveName: (id: string, text: string) => Promise<void>
  saveNote: (id: string, text: string) => Promise<void>
  // The name and the note a field opens with: the store's, read after this pane's own saves.
  storedName: (id: string) => Promise<string>
  storedNote: (id: string) => Promise<string>
  toggleDetails: (r: Row) => void
  saveSetting: (patch: Partial<Settings>) => Promise<void>
  pickBackground: (bg: Background) => Promise<void>
  // The keyboard to an element just drawn on a press (its key); `button`: a button's label, said in a
  // toast when refused (a field gets the line under it instead).
  focus: (key: string, button?: string) => Promise<void>
}

// ---- Shared pieces ----
export function pieces(c: Ctx, $: EngineInterface) {
  const { ui: { Box, Button, Input, Text }, st, cols, now, closeSession, openLink, openResume, saveGroups, saveName, saveNote, storedName, storedNote, toggleDetails, focus } = c
  const { INK, MUTE, ACCENT, OK, WARN, LINK, RED, TIP } = c.pal
  const LETTER_COLOR: Record<GitLetter, string> = { M: WARN, A: OK, D: RED, R: INK, U: RED }

  // Every section folds: « ▾ NAME » on the left (upper case; stored as typed), a press folds or unfolds it, remembered (store
  // « view »); its count « (n) » at the right end, just left of the section's own actions (`right`,
  // `rightCols` cells wide). Level 0 = a section, with a blank line above.
  type FoldOpts = { level?: number; right?: unknown; rightCols?: number; gap?: boolean }
  const fold = (id: string, name: string, count: string, { level = 0, right, rightCols = 0, gap = level === 0 }: FoldOpts = {}) => {
    const isOpen = isUnfolded(st, id)
    const room = cols - level * 2 - 2 - (count ? count.length + 2 : 0) - (right ? rightCols + 2 : 0)
    return (
      <Box key={`fh:${id}`} flexDirection="row" justifyContent="space-between" width={cols} paddingLeft={level * 2} marginTop={gap ? 1 : 0}>
        <Button key={`fold:${id}`} plain onPress={() => { setUnfolded(st, $, id, !isUnfolded(st, id)); redraw($) }}>
          <Text color={ACCENT} weight={level === 0 ? 'bold' : undefined}>{`${isOpen ? '▾' : '▸'} ${clip(name.toUpperCase(), Math.max(6, room))}`}</Text>
        </Button>
        <Box key={`fr:${id}`} flexDirection="row" columnGap={2} flexShrink={0}>
          {count ? <Text color={MUTE}>{count}</Text> : null}
          {right ? (right as never) : null}
        </Box>
      </Box>
    )
  }

  // The dot of an open session: ● working, ○ resting (or state unknown).
  const dot = (m: MemRow) => {
    const working = m.state === 'active'
    return <Text color={working ? OK : MUTE}>{working ? '●' : '○'}</Text>
  }

  // The name the user gave a session in CliDesk (✎, store « names »), else the title CliDesk read.
  const titleOf = (id: string | undefined, title: string) => nameOf(st.data.names, id) ?? title
  const cacheOf = (m: MemRow) => cacheLast(m, st.mem.cache, now)

  // The in-pane confirmation of ✕ on an open session, once ✕ is pressed; `title` = the title its row
  // shows, in the question and the toast.
  const memBlock = (m: MemRow, indent: number, title: string) => {
    if (st.view.kill !== m.key) return []
    return [
      <Box key={`kd:${m.key}`} flexDirection="column" borderStyle="round" borderColor={RED} paddingX={1} marginLeft={indent}>
        <Text color={RED}>{`⚠ Close “${title}”? Work in progress would be lost; the history stays on disk.`}</Text>
        <Box flexDirection="row" columnGap={1}>
          <Button key={`killyes:${m.key}`} onPress={() => (st.mem.closing ? undefined : closeSession(m, title))}>
            <Text color={RED} weight="bold">{st.mem.closing ? 'Closing…' : 'Yes, close'}</Text>
          </Button>
          <Button key={`killno:${m.key}`} label="Cancel" autoFocus onPress={() => { st.view.kill = undefined; redraw($) }}><Text color={INK}>Cancel</Text></Button>
        </Box>
      </Box>,
    ]
  }

  // An action symbol's Button holds its glyph and one space: the engine counts each of ✎ ↗ ≡ 🗀 ✕ + ⚙
  // one cell, Windows Terminal draws several two cells wide, so with the glyph alone only its left half
  // took the press. The gap after it is one column less (ACTION_COLS unchanged).
  const glyph = (g: string, color = INK) => [<Text key="g" color={color}>{g}</Text>, ' ']

  // An action symbol with its label: a keyed Box around the button is its hover
  // scope; the label, drawn hidden and placed on the row above the symbol (absolute: nothing moves;
  // a card paints over what was drawn before it only, so below it line 2 would cover it),
  // shows while the pointer is on it. `beside` (⚙, the pane's first
  // row: no row above it inside the pane): on the symbol's own row, to its left, over the title drawn
  // before it. No hook runs on a hover.
  const tip = (key: string, label: string, button: unknown, beside = false) => (
    <Box key={`tip:${key}`} flexShrink={0}>
      {button as never}
      <Box position="absolute" top={beside ? 0 : -1} right={beside ? 3 : 0} display="none" hover={{ display: 'flex' }} backgroundColor={TIP} paddingX={1}>
        <Text color={INK}>{label}</Text>
      </Box>
    </Box>
  )

  // A field open: ✎'s, 🗉's (from its press, its store read included) or « New group ».
  const isField = () => st.view.naming !== undefined || st.view.noting !== undefined || st.view.groupKey !== undefined
  // A row's or a group's symbols that a refresh can change (`id`: `r:<row key>`, `g:<group>`): as they
  // are now (`now`), or, while a field is open, as drawn when it opened, so no focusable symbol appears or
  // goes above the field (that moved the keyboard out of the pane); one not drawn then draws as it is.
  // Each drawing records what it drew, for the next opening.
  const held = (id: string, now: Symbols): Symbols => {
    const s = (isField() ? st.view.frozen?.get(id) : undefined) ?? now
    st.symbols.set(id, s)
    return s
  }
  // A press opening a field: its key `<start>:<n>`, never drawn before; the symbols as last drawn, held
  // while a field is open; the line reset (said again if the keyboard is refused).
  const opening = (start: string) => {
    st.view.frozen = new Map(st.symbols)
    st.view.away = false
    st.view.asked = `${start}:${++st.view.fields}`
    return st.view.asked
  }
  // A change typed in a field: the pane holds the keyboard, the line goes.
  const typed = () => {
    if (!st.view.away) return
    st.view.away = false
    redraw($)
  }
  // Under an open field (`key`) while the pane does not hold the keyboard: where typing goes, in the
  // warning colour, at `indent` (a row's: one line in a 52-column pane).
  const awayLine = (key: string, id: string, indent: number) => (st.view.away && st.view.asked === key
    ? [<Box key={`away-box:${id}`} marginLeft={indent} width={Math.max(8, cols - indent)}><Text color={WARN} wrap="wrap">Typing goes to Claude: click this field first.</Text></Box>]
    : [])
  const closeName = () => {
    st.view.naming = undefined
    st.view.nameKey = undefined
    st.view.draft = undefined
  }
  const closeNote = () => {
    st.view.noting = undefined
    st.view.noteKey = undefined
    st.view.noteDraft = undefined
  }

  // One session, a block of two lines:
  //   line 1: its mark (✓ this session, ● working, ○ resting or open with no memory row, none while
  //           that is not known yet), the title, then on the right ✎ (a name in CliDesk only), 🗉 (a
  //           note, `NOTE`), the row's own action (↗), ≡ (`details`: its links and files), 🗀 (`file`: Move to a group)
  //           and ✕ where a close is allowed (a resting session, never this one; same gate as before),
  //           else a blank of its width (no symbol moves sideways when it comes or goes);
  //   line 2, grey, under the title, only when it holds text: its model·effort tag, the folder
  //           (untitled session, or `folder`), RAM, cache, last activity, « this session »;
  //   then, grey, the first line of its note (🗉) when it has one and its note field is closed.
  // ✎ 🗉 ↗ ≡ 🗀 are drawn pale at rest, dark under the pointer (engine `dimColor`), ≡ / 🗀 dark while
  // open, 🗉 while its session has a note or its field is open; their Text keeps INK (a dim of the terminal's own light colour would vanish); two blank
  // columns between two symbols.
  // Each symbol shows its label above it while the pointer is on it (`tip`).
  // A blank line above it when it follows another session (`gap`); the name field beneath it once ✎
  // is pressed, the note field once 🗉 is (never both). The title is clipped to the room the actions leave, so line 1 never wraps; on line 2
  // the folder is shortened first. `id` = the session id the name and the note are kept under (a
  // resumed session keeps it; its row key may change).
  type BlockOpts = {
    k: string; id: string; title: string; open?: MemRow; isSelf: boolean; isOpen?: boolean; indent: number; gap: boolean
    actions?: unknown[]; untitled?: { folder: string; prompt?: string }; folder?: string; last?: number; tag?: string
    details?: { isOpen: boolean; onPress: () => void }; file?: string
  }
  const ACTION_COLS = 3 // a glyph, the space in its Button (its press area, a terminal drawing it two wide) and the gap after it
  const block = (o: BlockOpts) => {
    const { k, id, open, indent } = o
    const actions = o.actions ?? []
    // ✕ (a resting session, never this one), held while a field is open; its place counted always.
    const kill = held(`r:${k}`, { kill: open !== undefined && st.live.selfId !== undefined && canClose(open) ? open : undefined }).kill
    const room = cols - indent - 2 - ACTION_COLS * (3 + actions.length + (o.details ? 1 : 0) + (o.file !== undefined ? 1 : 0)) - 1
    const head = o.untitled ? untitledLabel(o.untitled.folder, o.untitled.prompt, room) : clip(o.title, Math.max(6, room))
    const mark = o.isSelf ? <Text color={ACCENT}>✓</Text>
      : open ? dot(open)
      : o.isOpen ? <Text color={MUTE}>○</Text>
      : <Text color={INK}> </Text>
    const last = open ? cacheOf(open) : undefined
    const low = last !== undefined && isCacheLow(last, now, false)
    const bytes = open ? bytesText(open.bytes) : undefined
    const cache = last !== undefined ? cacheLeftText(last, now) : undefined
    const after = [o.last !== undefined ? whenText(o.last, now) : undefined, o.isSelf ? 'this session' : undefined].filter((x): x is string => x !== undefined)
    const fixed = [o.tag, bytes, cache, ...after].filter(x => x !== undefined).join(' · ').length
    const textRoom = cols - indent - 2
    const where = o.folder ?? (o.untitled?.prompt ? o.untitled.folder : undefined)
    const folder = where ? clip(where, Math.max(6, textRoom - fixed - (fixed ? 3 : 0))) : undefined
    const lead = [o.tag, folder, bytes].filter(x => x !== undefined).join(' · ')
    // Line 2's three runs (the cache one may be amber).
    const r2 = cache ? `${lead ? ' · ' : ''}${cache}` : ''
    const r3 = after.length ? `${lead || cache ? ' · ' : ''}${after.join(' · ')}` : ''
    const lines: unknown[] = [
      <Box key={`row:${k}`} flexDirection="row" justifyContent="space-between" width={cols} paddingLeft={indent} marginTop={o.gap ? 1 : 0}>
        <Box flexDirection="row" columnGap={1} flexShrink={1}>
          {mark}
          <Text color={INK} wrap="truncate-end">{head}</Text>
        </Box>
        <Box key={`acts:${k}`} flexDirection="row" columnGap={1} flexShrink={0}>
          {tip(`rename:${k}`, 'Rename', (
            <Button key={`rename:${k}`} plain dimColor label="Rename" onPress={() => {
              closeNote()
              if (st.view.naming === id) {
                closeName()
                redraw($)
                return
              }
              // Opened from the store (a name given in another pane since this one read them); drawn
              // once it answers, unless closed or opened again meanwhile.
              const key = opening(`name:${k}`)
              st.view.naming = id
              st.view.nameKey = key
              st.view.draft = undefined
              void storedName(id).then(text => {
                if (st.view.nameKey !== key) return
                st.view.draft = text
                redraw($)
                void focus(key)
              })
            }}>{glyph('✎')}</Button>
          ))}
          {tip(`notes:${k}`, 'Notes', (
            <Button key={`notes:${k}`} plain dimColor={st.data.notes[id] === undefined && st.view.noting !== id} label="Notes" onPress={() => {
              closeName()
              if (st.view.noting === id) {
                closeNote()
                redraw($)
                return
              }
              // As ✎: the note saved in the store, after this pane's own saves.
              const key = opening(`note:${k}`)
              st.view.noting = id
              st.view.noteKey = key
              st.view.noteDraft = undefined
              void storedNote(id).then(text => {
                if (st.view.noteKey !== key) return
                st.view.noteDraft = text
                redraw($)
                void focus(key)
              })
            }}>{glyph(NOTE)}</Button>
          ))}
          {actions as never}
          {o.details ? tip(`details:${k}`, 'Links and files', (
            <Button key={`details:${k}`} plain dimColor={!o.details.isOpen} label="Links and files" onPress={o.details.onPress}>{glyph('≡')}</Button>
          )) : null}
          {o.file !== undefined ? fileButton(k) : null}
          {kill ? tip(`kill:${kill.key}`, 'Close', (
            <Button key={`kill:${kill.key}`} plain label="Close" onPress={() => { st.view.kill = kill.key; redraw($); void focus(`killno:${kill.key}`, 'Cancel') }}>
              {glyph('✕', RED)}
            </Button>
          )) : <Box key={`nokill:${k}`} width={2} flexShrink={0} />}
        </Box>
      </Box>,
    ]
    if (lead || cache || after.length) {
      lines.push(
        <Box key={`det-box:${k}`} width={cols} paddingLeft={indent + 2}>
          <Text color={MUTE} wrap="truncate-end">
            {lead}
            {r2 ? <Text color={low ? WARN : MUTE}>{r2}</Text> : null}
            {r3 || null}
          </Text>
        </Box>,
      )
    }
    // The note's first non-blank line, grey, under line 2 and indented as it, one line cut at the pane's
    // edge; read under `id` as 🗉 is, so the line and 🗉 agree; none while the note field is open.
    const noteHead = st.view.noting === id ? undefined : st.data.notes[id]?.split('\n').map(s => s.trim()).find(s => s !== '')
    if (noteHead) {
      lines.push(
        <Box key={`note-line:${k}`} width={cols} paddingLeft={indent + 2}>
          <Text color={MUTE} wrap="truncate-end">{clip(noteHead, Math.max(6, textRoom))}</Text>
        </Box>,
      )
    }
    const nameKey = st.view.naming === id ? st.view.nameKey : undefined
    if (nameKey !== undefined && st.view.draft !== undefined) {
      lines.push(
        <Box key={`name-box:${k}`} backgroundColor={FIELD} marginLeft={indent + 2}>
          <Input key={nameKey} label="Name" placeholder="empty = its own title" value={st.view.draft} submitLabel="save" autoFocus
            onInput={v => { st.view.draft = v; typed() }}
            onSubmit={v => { closeName(); return saveName(id, v) }} />
        </Box>,
        ...awayLine(nameKey, k, indent),
      )
    }
    // The note field: its value is this pane's draft (a drawing never puts back an older text); each
    // change is saved, Enter saves and closes it.
    const noteKey = st.view.noting === id ? st.view.noteKey : undefined
    if (noteKey !== undefined && st.view.noteDraft !== undefined) {
      lines.push(
        <Box key={`note-box:${k}`} backgroundColor={FIELD} marginLeft={indent + 2}>
          <Input key={noteKey} label="Note" placeholder="plain text, saved as you type" value={st.view.noteDraft} rows={4} submitLabel="close" autoFocus
            onInput={v => { st.view.noteDraft = v; typed(); void saveNote(id, v) }}
            onSubmit={v => { closeNote(); return saveNote(id, v) }} />
        </Box>,
        ...awayLine(noteKey, k, indent),
      )
    }
    if (o.file !== undefined) lines.push(...mover(k, o.file, indent + 2))
    // The title the row shows, whole (an untitled one: its first request, else its folder). A held ✕'s
    // question is about the session it was drawn for (« Yes, close » reads it again).
    const target = kill ?? open
    if (target) lines.push(...memBlock(target, indent, o.untitled ? o.untitled.prompt ?? o.untitled.folder : o.title))
    return lines
  }

  // A pick of « Move to… » or of the launch menu, one click: the settings page's cell, a `plain`
  // Button drawing `text` (its mark, ◉ the stored choice, ○ another, + an action, then its label). On
  // the FIELD strip its text takes no colour (see PALETTES).
  const pick = (key: string, label: string, text: string, onPress: () => Promise<void> | undefined, width?: number) => (
    <Box key={`cell:${key}`} width={width} flexShrink={0}>
      <Button key={key} plain label={label} onPress={onPress}><Text>{text}</Text></Button>
    </Box>
  )

  // 🗀 files a session. Its « Move to… » strip
  // under the block lists the user's groups and « No group », one button a line, ◉ the group the
  // session is drawn in (read at each drawing), then « + New group… », which shows a name field: the
  // group is made and the session filed in it. One strip at a time; a group's press closes it. A name
  // too long for the line is clipped there, filed whole. `cli` = the session id the filing is kept
  // under (store « groups »).
  const NEW_GROUP = ' new' // a group name is trimmed: none can take this value, so its key is its own
  const fileButton = (k: string) => tip(`file:${k}`, 'Move to a group', (
    <Button key={`file:${k}`} plain dimColor={st.view.moving !== k} label="Move to a group" onPress={() => {
      st.view.moving = st.view.moving === k ? undefined : k
      st.view.groupKey = undefined
      redraw($)
    }}>{glyph(FILE)}</Button>
  ))
  const mover = (k: string, cli: string, indent: number): unknown[] => {
    if (st.view.moving !== k) return []
    const close = () => { st.view.moving = undefined; st.view.groupKey = undefined }
    const { names, assign } = st.data.groups
    const filed = assign[cli]
    const stored = filed !== undefined && names.includes(filed) ? filed : NO_GROUP
    const room = Math.max(6, cols - indent - 2)
    const cells = [...names, NO_GROUP].map(n => pick(`move:${cli}:${n}`, n, `${n === stored ? '◉' : '○'} ${clip(n, room)}`, () => {
      close()
      return saveGroups(groups => moveTo(groups, cli, n))
    }))
    const out: unknown[] = [
      <Box key={`move-box:${cli}`} flexDirection="column" backgroundColor={FIELD} marginLeft={indent}>
        <Text>Move to…</Text>
        {cells as never}
        {pick(`move:${cli}:${NEW_GROUP}`, '+ New group…', '+ New group…', () => {
          const key = opening('new-group')
          st.view.groupKey = key
          redraw($)
          void focus(key)
          return undefined
        })}
      </Box>,
    ]
    const groupKey = st.view.groupKey
    if (groupKey !== undefined) {
      out.push(
        <Box key="new-group-box" backgroundColor={FIELD} marginLeft={indent}>
          <Input key={groupKey} label="New group" placeholder="40 characters at most" submitLabel="create" autoFocus onInput={() => typed()} onSubmit={name => {
            const n = name.trim().slice(0, 40)
            if (!n) return undefined
            close()
            return saveGroups(groups => moveTo(addGroup(groups, n), cli, n))
          }} />
        </Box>,
        ...awayLine(groupKey, 'new-group', indent - 2),
      )
    }
    return out
  }

  // The launch menu, on a strip under the row or group that opened it: its label, then the six places
  // as buttons, two a line in the settings page's columns (20 wide, 4 apart: at a row's indent they
  // fill a 52-column pane), none marked; a press closes it and launches. `id` = `st.view.menu`'s value
  // for it.
  const menu = (id: string, label: string, indent: number, onPick: (choice: LaunchChoice) => Promise<void>) => {
    const places = LAUNCH_CHOICES.map(x => pick(`menu:${id}:${x.value}`, x.label, `○ ${x.label}`, () => {
      st.view.menu = undefined
      redraw($)
      return onPick(x.value)
    }, 20))
    const lines: unknown[] = []
    for (let i = 0; i < places.length; i += 2) {
      lines.push(<Box key={`menu-line:${id}:${i / 2}`} flexDirection="row" columnGap={4}>{places.slice(i, i + 2) as never}</Box>)
    }
    return (
      <Box key={`menu-box:${id}`} flexDirection="column" backgroundColor={FIELD} marginLeft={indent}>
        <Text>{label.trimEnd()}</Text>
        {lines as never}
      </Box>
    )
  }
  // « ↗ » (`fork`: a copy) / « + »: opens its menu, or closes it when it is the one open (one menu at a time).
  const toggleMenu = (id: string, fork = false) => {
    st.view.menu = st.view.menu === id ? undefined : id
    st.view.menuFork = fork
    redraw($)
  }

  // One « open » test for the list and the mark, so they never disagree (isListed, lib.ts): this
  // session, or a running id of the pid files, or a memory row; judged only once both reads answered.
  const live = (): Liveness => ({ selfId: st.live.selfId, running: st.data.running, mem: st.mem.rows, memState: st.mem.state, liveKnown: st.live.isKnown })
  const isSelfRow = (r: Row) => st.live.selfId !== undefined && r.cli === st.live.selfId
  const isOpenRow = (r: Row) => isOpenSession(r, live())
  const isListedRow = (r: Row) => isListed(r, live())

  // A Sessions row: its block with « ↗ » (none on this session): every listed
  // session is open, so ↗ shows the launch menu at once and its pick opens a copy (`--fork-session`:
  // a second window on one conversation would mix it up);
  // with a default launch choice (settings) ↗ opens the copy there at once, no menu;
  // « ≡ » unfolds its links and files; 🗀 files it. An untitled terminal session shows the start of the
  // user's first request; a name given in CliDesk makes it titled.
  const row = (r: Row, level: number, open?: MemRow, gap = false) => {
    const isSelf = isSelfRow(r)
    const indent = level * 2
    const id = r.cli
    const name = nameOf(st.data.names, id)
    const launch = st.settings.launch
    const actions = isSelf ? [] : [
      tip(`open:${r.key}`, 'Open in…', <Button key={`open:${r.key}`} plain dimColor label={OPEN} onPress={() => (launch === 'ask' ? toggleMenu(r.key, true) : openResume(r, true, launch))}>{glyph(OPEN)}</Button>),
    ]
    const lines = block({
      k: r.key, id, title: name ?? r.title, open, isSelf, isOpen: isOpenRow(r), indent, gap, actions, last: r.last > 0 ? r.last : undefined, tag: r.tag,
      untitled: r.isUntitled && !name ? { folder: r.title, prompt: r.prompt } : undefined,
      details: { isOpen: st.view.details === r.key, onPress: () => toggleDetails(r) }, file: r.cli,
    })
    if (st.view.menu === r.key) {
      const fork = st.view.menuFork
      lines.push(menu(r.key, fork ? 'Open a copy in… ' : 'Open in… ', indent + 2, choice => openResume(r, fork, choice)))
    }
    if (st.view.details === r.key) lines.push(...details(r, indent + 2))
    return lines
  }

  // An unfolded session's links, then its files, under its block from `pad`.
  // Links: the last answer's, then « ▸ Earlier answers » (shown on a press, never saved); each item =
  // its page or file name (clickable), the whole address beneath. Files: git status of its folder by
  // folder, each with « Open folder »; a row = letter, name, « ↗ » (none on a deleted file); at most
  // GIT_MAX rows, then « + N more ». What could not be read says so on its own line.
  const details = (r: Row, pad: number) => {
    const out: unknown[] = []
    const inner = pad + 2
    // « ▾ Links (n) » / « ▾ Files (n) »: a press folds or unfolds that part (not saved).
    const heading = (key: string, text: string, isOpen: boolean, onPress: () => void) => (
      <Box key={key} paddingLeft={pad} marginTop={1}>
        <Button key={`${key}-fold`} plain label={text} onPress={onPress}><Text color={ACCENT} weight="bold">{`${isOpen ? '▾' : '▸'} ${text}`}</Text></Button>
      </Box>
    )
    const note = (key: string, text: string, color = MUTE) => <Box key={key} paddingLeft={inner} width={cols}><Text color={color} wrap="wrap">{text}</Text></Box>
    const item = (l: string, key: string) => (
      <Box key={`lb:${key}`} flexDirection="column" paddingLeft={inner} width={cols}>
        <Button key={`link:${key}`} plain onPress={() => openLink(l)}>
          <Text color={LINK} underline>{linkName(l)}</Text>
        </Button>
        <Text color={MUTE} wrap="wrap">{l}</Text>
      </Box>
    )
    const ls = st.links.get(r.key)
    const [latest = [], ...older] = ls?.state === 'ok' ? ls.answers : []
    const olderItems = older.flatMap((list, a) => list.map((l, i) => ({ l, key: `${a + 1}:${i}` })))
    out.push(heading('d-links', `Links${ls?.state === 'ok' ? ` (${latest.length + olderItems.length})` : ''}`, !st.view.linksFolded, () => { st.view.linksFolded = !st.view.linksFolded; redraw($) }))
    if (st.view.linksFolded) { /* folded: its items stay hidden */ }
    else if (!ls || ls.state === 'loading') out.push(note('d-lwait', 'Reading its history…'))
    else if (ls.state === 'missing') out.push(note('d-lnone', 'History not found.', WARN))
    else if (ls.state === 'error') out.push(note('d-lerr', 'History unreadable.', WARN))
    else {
      if (latest.length === 0) out.push(note('nolink', 'No link in the last answer.'))
      latest.forEach((l, i) => out.push(item(l, `0:${i}`)))
      if (olderItems.length > 0) {
        const label = `${st.view.older ? '▾' : '▸'} Earlier answers (${olderItems.length})`
        out.push(
          <Box key="older-box" paddingLeft={inner}>
            <Button key="older-links" plain label="Earlier answers" onPress={() => { st.view.older = !st.view.older; redraw($) }}><Text color={ACCENT}>{label}</Text></Button>
          </Box>,
        )
        if (st.view.older) for (const o of olderItems) out.push(item(o.l, o.key))
      }
      if (ls.isCut) out.push(note('d-lcut', 'Older answers not read.'))
    }

    const g = r.cwd ? st.git.get(linkKey(r.cwd)) : undefined
    out.push(heading('d-files', `Files${g?.state === 'ok' ? ` (${g.rows.length + g.more})` : ''}`, !st.view.filesFolded, () => { st.view.filesFolded = !st.view.filesFolded; redraw($) }))
    if (st.view.filesFolded) { /* folded: its rows stay hidden */ }
    else if (!r.cwd) out.push(note('f-nocwd', 'No folder.'))
    else if (!g || g.state === 'loading') out.push(note('f-wait', 'Reading git…'))
    else if (g.state === 'nofolder') out.push(note('f-nofolder', 'Folder not found.', WARN))
    else if (g.state === 'nogit') out.push(note('f-nogit', 'This folder is not tracked by git', WARN))
    else if (g.state === 'nogitexe') out.push(note('f-noexe', 'git not found', WARN))
    else if (g.state === 'error') out.push(note('f-err', 'git status unavailable', WARN))
    else if (g.rows.length === 0) out.push(note('f-none', 'No changed file.'))
    else {
      for (const d of gitFolders(g.rows)) {
        out.push(
          <Box key={`fd:${d.dir}`} flexDirection="row" justifyContent="space-between" width={cols} paddingLeft={inner}>
            <Text color={INK} weight="bold" wrap="truncate-end">{clip(`${d.dir || '(root)'} (${d.rows.length})`, Math.max(8, cols - inner - 13))}</Text>
            <Button key={`fdir:${d.dir}`} plain label="Open folder" onPress={() => openLink(d.abs)}><Text color={INK}>Open folder</Text></Button>
          </Box>,
        )
        for (const { r: f, i } of d.rows) {
          out.push(
            <Box key={`f:${i}`} flexDirection="row" justifyContent="space-between" width={cols} paddingLeft={inner + 2}>
              <Box flexDirection="row" columnGap={1} flexShrink={1}>
                <Text color={LETTER_COLOR[f.letter]} weight="bold">{f.letter}</Text>
                <Text color={f.isDeleted ? MUTE : INK} wrap="truncate-end">{clip(baseName(f.path), Math.max(8, cols - inner - 13))}</Text>
              </Box>
              {f.isDeleted ? <Text color={MUTE}>deleted</Text> : <Button key={`fopen:${i}`} plain label={OPEN} onPress={() => openLink(f.abs)}>{glyph(OPEN)}</Button>}
            </Box>,
          )
        }
      }
      if (g.more > 0) out.push(note('f-more', `+ ${g.more} more`))
      out.push(note('f-legend', (['M', 'A', 'D', 'R'] as const).map(l => `${l} ${LETTER_TEXT[l]}`).join(' · ')))
    }
    return out
  }
  return { fold, titleOf, cacheOf, block, row, menu, toggleMenu, isListedRow, tip, glyph, held }
}
