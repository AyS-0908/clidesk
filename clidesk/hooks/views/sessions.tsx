import type { EngineInterface } from 'claude-code'

import { asRow, bytesText, cliGroups, deleteGroup, folderName, groupFolder, keepOrder, memOf, NO_GROUP, openOrder } from '../lib'
import type { MemRow, Row } from '../lib'
import { isUnfolded, pieces } from './shared'
import type { Ctx } from './shared'

// The Sessions view (on-going terminal work only): the open sessions by group (each
// folding open on its links and files), the other Claude programs' memory. No Desktop section and no
// « Terminal » heading: the groups are the top level. Help is on the settings page.
export function sessionsView(c: Ctx, $: EngineInterface): unknown[] {
  const { ui: { Button, Box, Text }, st, saveGroups, openNew } = c
  const { MUTE, RED } = c.pal
  const { fold, titleOf, cacheOf, block, row, menu, toggleMenu, isListedRow, tip, glyph, held } = pieces(c, $)
  const parts: unknown[] = []
  st.symbols.clear() // this drawing records its own
  if (!st.data.loaded) parts.push(<Text key="loading" color={MUTE}>Reading sessions…</Text>)
  const names = st.data.groups.names
  // Terminal sessions only: a Desktop-hosted engine is left to the Desktop app. An open session
  // the history listing gave no row becomes one from its memory row when its history was found
  // (asRow), else it is drawn from its memory row alone (« New session »: no history yet).
  const pids = st.mem.rows.filter(x => x.pid !== undefined && !x.isDesktopHosted)
  const memByKey = new Map<string, MemRow>()
  for (const r of st.data.cli) {
    const m = memOf(r, pids)
    if (m) memByKey.set(r.key, m)
  }
  const matched = new Set([...memByKey.values()].map(m => m.key))
  const extra: Row[] = []
  const bare: MemRow[] = []
  for (const x of pids.filter(x => !matched.has(x.key))) {
    const r = asRow(x)
    if (r) {
      extra.push(r)
      memByKey.set(r.key, x)
    } else {
      bare.push(x)
    }
  }
  const { groups } = cliGroups([...st.data.cli, ...extra], st.data.groups)
  // While the pane is open a list keeps the order of its first drawing once the live sessions are known
  // and a memory read answered after the pane opened (before that, sorted at each drawing): a session
  // still listed keeps its place, a new one (or one filed into the group) goes to its end, an ended one
  // drops out; `st.order` is cleared when the pane opens again.
  const isHeld = st.live.isKnown && st.data.loaded && st.mem.answers > st.orderFrom
  function hold<T>(id: string, list: readonly T[], keyOf: (x: T) => string): T[] {
    if (!isHeld) return [...list]
    const keys = keepOrder(st.order.get(id), list.map(keyOf))
    st.order.set(id, keys)
    return keys.map(k => list.find(x => keyOf(x) === k) as T)
  }
  // A group's listed sessions (open ones, or every one while that is not known): open first (working,
  // then the warmest cache), then the newest.
  const arrange = (rows: readonly Row[]) => {
    const kept = rows.filter(isListedRow)
    const open = openOrder(kept.flatMap(r => memByKey.get(r.key) ?? []), cacheOf)
    return [...open.map(m => kept.find(r => memByKey.get(r.key) === m) as Row), ...kept.filter(r => !memByKey.has(r.key))]
  }
  // The sessions with no history yet: each in the user group its session id is filed in, else
  // « No group », after that group's rows.
  const bareOf = new Map<string, MemRow[]>()
  for (const x of openOrder(bare, cacheOf)) {
    const filed = x.sessionId !== undefined ? st.data.groups.assign[x.sessionId] : undefined
    const name = filed !== undefined && names.includes(filed) ? filed : NO_GROUP
    bareOf.set(name, [...(bareOf.get(name) ?? []), x])
  }
  // The same two-line block, ✎ 🗀 ✕ (no ↗ ≡: no history to copy or read); « New session » unless
  // named in CliDesk; its grey line = folder · RAM · the time its pid file gives.
  const bareBlock = (x: MemRow, gap: boolean) => {
    const id = x.sessionId ?? x.key
    const name = titleOf(id, '')
    const isNew = x.isNew === true
    return block({
      k: x.key, id, title: name || (isNew ? 'New session' : x.title), open: x, isSelf: x.isSelf, indent: 2, gap, tag: x.tag,
      folder: isNew && x.cwd ? folderName(x.cwd) : undefined, last: isNew ? x.since : undefined, file: x.sessionId,
    })
  }

  // The user's groups, then « No group », each listing its open sessions only (while the reads have
  // not answered, every one). « No group » listing none is not drawn; a user group listing none is,
  // « (0) » (its sessions closed, or moved out). A group's « + » reads ALL its sessions (in its newest
  // one's folder); `(n)` = the sessions drawn.
  for (const g of groups) {
    const rows = hold(`c:${g.name}`, arrange(g.rows), r => r.key)
    const more = hold(`b:${g.name}`, bareOf.get(g.name) ?? [], x => x.key)
    const isNone = g.name === NO_GROUP
    const n = rows.length + more.length
    if (n === 0 && isNone) continue
    const id = `c:${g.name}`
    // ✕ on a user group listing no session, once the projects folder was listed, the memory read
    // answered and the open sessions are known (the list's own judgment, isListed): deleted at once,
    // its sessions back to « No group » (unread, every group would look empty; unknown, every session
    // read is listed, so a group holding sessions draws them; a session with no history yet is drawn
    // from its memory row only). « + » (a
    // new Claude, the launch menu; with a default launch choice, there at once) on a group listing a
    // session, in the folder of its newest one (none when that one has no folder). Never both.
    // While a field is open both are held as drawn when it opened: a held « + » opens in the folder it
    // showed; a held ✕ deletes only a group that still lists no session (else a toast, nothing deleted).
    const isEmpty = !isNone && n === 0 && st.data.cliListed && st.mem.state === 'ok' && st.live.isKnown
    const live = n > 0 ? groupFolder(g.rows) : undefined
    const { folder, del } = held(`g:${g.name}`, isEmpty ? { del: true } : live ? { folder: live } : {})
    const menuId = `group:${g.name}`
    const groupAct = folder ? tip(`plus:${g.name}`, 'New session here', (
      <Button key={`plus:${g.name}`} plain dimColor label="New session" onPress={() => (st.settings.launch === 'ask' ? toggleMenu(menuId) : openNew(folder, st.settings.launch))}>{glyph('+')}</Button>
    )) : del ? tip(`delgroup:${g.name}`, 'Delete group', (
      <Button key={`delgroup:${g.name}`} plain label="Delete group" onPress={() => (isEmpty ? saveGroups(groups => deleteGroup(groups, g.name)) : $.ui.toast('The group changed: nothing was deleted.'))}>{glyph('✕', RED)}</Button>
    )) : undefined
    parts.push(fold(id, g.name, `(${n})`, { right: groupAct, rightCols: groupAct ? 2 : 0 }))
    if (folder && st.view.menu === menuId) parts.push(menu(menuId, 'New session in… ', 2, choice => openNew(folder, choice)))
    if (!isUnfolded(st, id)) continue
    rows.forEach((r, i) => parts.push(...row(r, 1, memByKey.get(r.key), i > 0)))
    more.forEach((x, i) => parts.push(...bareBlock(x, rows.length + i > 0)))
  }
  // claude.exe with no pid file: one grey line after the groups.
  const otherProcs = st.mem.rows.find(x => x.state === 'other')
  if (otherProcs) parts.push(<Box key="other-procs" paddingLeft={2} marginTop={1}><Text color={MUTE}>{`${otherProcs.title}: ${bytesText(otherProcs.bytes)}`}</Text></Box>)
  return parts
}
