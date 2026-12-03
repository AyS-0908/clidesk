import type { EngineInterface, Register } from 'claude-code'

import {
  answerLinks, asRow, buttonText, claudeArgv, CLI_DAYS, CLI_UNFILED_MAX, folderName, launchLabel, launchRefusal,
  gitRows, historyMessages, isDesktopApp, isUrl, killArgv, launchArgv, launchEnv, linkKey, memoryArgv, nameOf, readNames, readNotes, setName, setNote, tagOf, tagParts, titlesOf,
  tabFor, VERSION, memHead, memoryRows, ramSplit, parseGaugeStore, notifyText, openFile, openUrl, parseGitStatus, parsePidFile,
  parsePids, parseProbe, projectDir, readGroups, readSettings, runningIds, sessionHead,
  shouldNotify, stillClosable, toastArgv, toastEnv, winPath,
} from './lib'
import type { Background, CliGroups, LaunchChoice, MemRow, PidFile, Row, Settings, TitleSources } from './lib'
import { sessionsView } from './views/sessions'
import { settingsView } from './views/settings'
import { newState, PALETTES, pieces, redraw } from './views/shared'
import type { Ctx, GitState, State } from './views/shared'

// CliDesk (UI in English): /clidesk (or /panneau), or the « ▤ CliDesk »
// button above the prompt, opens a pane with the open terminal sessions by group (with their
// memory); each session folds open on the links of its answers and the files git sees changed in its
// folder; a long turn ends with a Windows notification. No Desktop app file is read. A process
// is ended only after « Yes, close » in the pane.

const PANE = 'clidesk'
const BUTTON = 'open-pane'
// The palettes live beside the views (views/shared.tsx); exported from here for the tests.
export { FIELD, OPEN, PALETTES } from './views/shared'
const REFRESH_MS = 60_000
const RUNNING_MS = 30_000
const TAB_MS = 30_000
const HEAD = 16 * 1024
const TAIL = 64 * 1024
// A session's links come from the last LINKS_TAIL bytes of its history file (often 1.4-4.9 MB).
const LINKS_TAIL = 1024 * 1024
// Its model·effort tag is read back from the end at most TAG_BACK bytes (readTag).
const TAG_BACK = 1024 * 1024
const DAY = 86_400_000

// ---------- Reading (read-only) ----------

// `key` names the cached value (one file may give several: its head, its title, its links);
// `length` bytes from `offset`, else the whole file.
async function readCached<T>(st: State, $: EngineInterface, path: string, stamp: string, parse: (text: string) => T, length?: number, key = path, offset = 0): Promise<T> {
  const hit = st.cache.get(key)
  if (hit && hit.stamp === stamp) return hit.value as T
  const value = parse(length ? await $.fs.read(path, { offset, length }) : await $.fs.read(path))
  st.cache.set(key, { stamp, value })
  return value
}

// A terminal session's title: the user's (last "custom-title"), else Claude's (last "ai-title"),
// else none. Read from the end of the file; when the end holds no user title and the file is
// longer, its start too: a user title there still wins over Claude's (later) one. The one title
// reader of every terminal session: rows (loadCli), memory rows and the notification (cliTitle).
// The same tail starts its model·effort tag (readTag). Cached by the callers under `<path>#title`,
// title and tag together: one reading per change of the file.
type TitleRead = { title?: string; tag?: string }
async function readTitle($: EngineInterface, path: string, size: number): Promise<TitleRead> {
  const text = await $.fs.read(path, { offset: Math.max(0, size - TAIL), length: TAIL })
  const tail = titlesOf(text)
  const tag = await readTag($, path, size, text)
  if (tail.custom || size <= TAIL) return { title: tail.custom ?? tail.ai, tag }
  const head = titlesOf(await $.fs.read(path, { offset: 0, length: TAIL }))
  return { title: head.custom ?? tail.ai ?? head.ai, tag }
}

// The tag (tagParts, lib.ts): from the tail already read, then, while its model or its effort is
// missing, the TAIL bytes before, joined in front of the text read so far (a record cut between two
// steps still matches), until both are found, TAG_BACK bytes from the end, or the file's start. A young
// session's request sits before one large record (about 160 KB), beyond the tail.
async function readTag($: EngineInterface, path: string, size: number, tail: string) {
  let text = tail
  let start = Math.max(0, size - TAIL)
  const stop = Math.max(0, size - TAG_BACK)
  let parts = tagParts(text)
  while ((!parts.model || !parts.effort) && start > stop) {
    const from = Math.max(stop, start - TAIL)
    text = (await $.fs.read(path, { offset: from, length: start - from })) + text
    start = from
    parts = tagParts(text)
  }
  return tagOf(parts.model, parts.effort)
}

// Interactive terminal sessions of the last CLI_DAYS days, newest first: every one the user filed,
// and the CLI_UNFILED_MAX newest unfiled ones (a history begun in the Desktop app or headless is not
// `cli`: never listed here).
// An unfiled session with no title, no request (only / commands) and no CliDesk name is
// left out and takes no slot, unless it runs now or is this session; while the live sessions are
// unknown, none is. `st.data.names` is read before this, at the first refresh. `listed`: the projects
// folder was listed (a user group then lists no session for real: its ✕ may show). An open session
// left out here still shows, from its memory row (asRow).
async function loadCli(st: State, $: EngineInterface, config: string, now: number, filed: Set<string>) {
  const root = `${config}/projects`
  const files: { path: string; id: string; size: number; mtime: number }[] = []
  let dirs: string[] = []
  let listed = false
  try {
    dirs = (await $.fs.list(root)).filter(e => e.kind === 'dir').map(e => e.name)
    listed = true
  } catch { /* unreadable: no terminal session, and no ✕ on user groups */ }
  for (const dir of dirs) {
    try {
      for (const f of await $.fs.list(`${root}/${dir}`)) {
        if (f.kind === 'file' && f.name.endsWith('.jsonl') && f.mtimeMs >= now - CLI_DAYS * DAY) {
          files.push({ path: `${root}/${dir}/${f.name}`, id: f.name.slice(0, -6), size: f.size, mtime: f.mtimeMs })
        }
      }
    } catch { /* unreadable folder */ }
  }
  files.sort((a, b) => b.mtime - a.mtime)
  const rows: Row[] = []
  let unfiled = 0
  for (const f of files) {
    const isFiled = filed.has(f.id)
    if (!isFiled && unfiled >= CLI_UNFILED_MAX) continue
    try {
      const stamp = `${f.size}:${f.mtime}`
      const head = await readCached(st, $, f.path, stamp, sessionHead, HEAD, `${f.path}#head`).catch(() => ({}) as ReturnType<typeof sessionHead>)
      if (head.entrypoint !== 'cli') continue
      const cwd = head.cwd ?? ''
      const hit = st.cache.get(`${f.path}#title`)
      let read = hit?.stamp === stamp ? (hit.value as TitleRead) : {}
      if (!hit || hit.stamp !== stamp) {
        read = await readTitle($, f.path, f.size).catch(() => ({}))
        st.cache.set(`${f.path}#title`, { stamp, value: read })
      }
      const { title, tag } = read
      const isEmpty = !title && !head.prompt && !nameOf(st.data.names, f.id)
      if (isEmpty && !isFiled && st.live.isKnown && !st.data.running.has(f.id) && f.id !== st.live.selfId) continue
      const own = { cwd, cli: f.id, last: f.mtime, file: f.path, ...(tag ? { tag } : {}) }
      rows.push(title
        ? { key: `cli:${f.id}`, title, ...own }
        : { key: `cli:${f.id}`, title: cwd ? folderName(cwd) : 'session', ...own, isUntitled: true, prompt: head.prompt })
      if (!isFiled) unfiled++
    } catch { /* unreadable file */ }
  }
  return { rows, listed }
}

// Sessions open right now: each running Claude Code writes ~/.claude/sessions/<pid>.json (its
// session id and, for Desktop, the Desktop session id); only files of a live claude.exe count.
// `tasklist` failing or answering an error code is a failed reading, never « nothing runs ».
async function livePids($: EngineInterface): Promise<Set<number>> {
  const r = await $.process.run(['tasklist', '/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq claude.exe'], { timeoutMs: 15_000 })
  if (r.exitCode !== 0) throw new Error(`tasklist answered ${r.exitCode}`)
  return parsePids(r.stdout)
}

// The pid files of live claude.exe processes: texts (for the running ids) and parsed. `isCut`: one of
// them does not parse (an unknown shape), so the open sessions cannot be told from these files.
async function loadLive($: EngineInterface, config: string, live: Set<number>) {
  const texts: string[] = []
  for (const f of await $.fs.list(`${config}/sessions`)) {
    if (f.kind !== 'file' || !/^\d+\.json$/.test(f.name) || !live.has(Number(f.name.slice(0, -5)))) continue
    try {
      texts.push(await $.fs.read(`${config}/sessions/${f.name}`))
    } catch { /* gone meanwhile */ }
  }
  const parsed = texts.map(parsePidFile)
  const files = parsed.filter((f): f is PidFile => f !== undefined && live.has(f.pid))
  return { texts, files, isCut: parsed.includes(undefined) }
}

// The open sessions are known while the pid files last read all parse and at least one of the two
// readings (tasklist, the memory probe) last answered: either alone is enough, so one failing never
// undoes the other.
function setKnown(st: State) {
  st.live.isKnown = !st.live.isCut && (st.live.list === 'ok' || st.live.probe === 'ok')
}

// Live sessions, read at most every RUNNING_MS: the pane's « ouverte » check and the button's count
// come from this one reading, so they never disagree.
async function refreshLive(st: State, $: EngineInterface, force = false) {
  const now = await $.clock.now()
  if (!force && now - st.live.at < RUNNING_MS) return
  st.live.at = now
  try {
    const live = await livePids($)
    const { texts, files, isCut } = await loadLive($, await configDir($), live)
    st.data.running = runningIds(texts, live)
    st.data.runningAt = now
    st.live.files = files
    st.live.isCut = isCut
    st.live.list = 'ok'
  } catch {
    st.live.list = 'error'
  }
  setKnown(st) // unknown: the button's count left out rather than guessed
}

async function configDir($: EngineInterface) {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || `${await $.env.get('USERPROFILE')}/.claude`
}

// Read everything again, never throwing: what cannot be read is shown as unavailable.
async function refresh(st: State, $: EngineInterface) {
  if (st.busy) return
  st.busy = true
  try {
    const config = await configDir($)
    const now = await $.clock.now()
    try {
      st.data.groups = readGroups(await $.store.get('groups'))
    } catch { /* keep the last one */ }
    // The notes too (a note saved in another pane shows here); an open note field keeps its draft.
    try {
      st.data.notes = readNotes(await $.store.get('notes'))
    } catch { /* keep the last one */ }
    if (!st.view.isViewRead) {
      st.view.isViewRead = true
      try {
        const v = (await $.store.get('view')) as { open?: Record<string, unknown> } | undefined
        for (const [id, isOpen] of Object.entries(v?.open ?? {})) if (typeof isOpen === 'boolean' && !st.view.open.has(id)) st.view.open.set(id, isOpen)
      } catch { /* every section at its default */ }
      try {
        // A name given meanwhile (✎ before this first reading) stays.
        st.data.names = { ...readNames(await $.store.get('names')), ...st.data.names }
      } catch { /* no name read: titles as read */ }
    }
    // The live sessions first (cached RUNNING_MS): loadCli keeps an empty session that runs now.
    await refreshLive(st, $)
    try {
      const cli = await loadCli(st, $, config, now, new Set(Object.keys(st.data.groups.assign)))
      st.data.cli = cli.rows
      st.data.cliListed = cli.listed
    } catch { /* keep the last list */ }
    st.data.loaded = true
  } finally {
    st.busy = false
    $.ui.invalidate('ui.render')
    void keysCheck(st, $)
  }
}

// ---------- A session's links and files (« ≡ » on its line 1, one session unfolded at a time) ----------

// Its links: the main-conversation answers in the last LINKS_TAIL bytes of its history file (the file
// loadCli listed, else projects/<projectDir(cwd)>/<cli id>.jsonl), through answerLinks.
// Read again only when the file's size or time changed (cached under `<path>#links`). `isCut`: the file
// is longer, its older answers are not read.
async function refreshLinks(st: State, $: EngineInterface, r: Row) {
  const cur = st.links.get(r.key) ?? { state: 'loading' as const, answers: [], isCut: false, busy: false }
  if (cur.busy) return
  cur.busy = true
  st.links.set(r.key, cur)
  try {
    const path = r.file ?? `${await configDir($)}/projects/${projectDir(r.cwd)}/${r.cli}.jsonl`
    let info
    try {
      info = await $.fs.stat(path)
    } catch {
      cur.state = 'missing'
      return
    }
    const offset = Math.max(0, info.size - LINKS_TAIL)
    cur.answers = await readCached(st, $, path, `${info.size}:${info.mtimeMs}`, text => answerLinks(historyMessages(text, offset > 0)), info.size - offset, `${path}#links`, offset)
    cur.isCut = offset > 0
    cur.state = 'ok'
  } catch {
    cur.state = 'error'
  } finally {
    cur.busy = false
    redraw($)
  }
}

// Its files: `git status` of its folder (from its session file; argv only, never a shell string),
// paths shown from that folder. One result per folder, kept TAB_MS and shared by the sessions of that
// folder; a folder being read is not read twice at once.
async function refreshGit(st: State, $: EngineInterface, cwd: string) {
  if (!cwd) return // the view says « No folder. »
  const key = linkKey(cwd)
  const now = await $.clock.now()
  const cur: GitState = st.git.get(key) ?? { at: -Infinity, state: 'loading', rows: [], more: 0, busy: false }
  if (cur.busy || now - cur.at < TAB_MS) return
  cur.busy = true
  cur.at = now
  st.git.set(key, cur)
  try {
    // A missing folder would make git answer « not a repository »: said as missing first.
    let isDir = false
    try {
      isDir = (await $.fs.stat(cwd)).kind === 'dir'
    } catch { /* missing */ }
    if (!isDir) {
      cur.state = 'nofolder'
      return
    }
    let where
    try {
      where = await $.process.run(['git', '-C', cwd, 'rev-parse', '--show-toplevel', '--show-prefix'], { timeoutMs: 15_000 })
    } catch {
      cur.state = 'nogitexe'
      return
    }
    if (where.exitCode !== 0) {
      cur.state = 'nogit'
      return
    }
    const [top = '', prefix = ''] = where.stdout.split(/\r?\n/)
    const status = await $.process.run(['git', '-C', cwd, 'status', '--porcelain=v1', '-z', '--', '.'], { timeoutMs: 30_000 })
    if (status.exitCode !== 0) {
      cur.state = 'error'
      return
    }
    const { rows, more } = gitRows(parseGitStatus(status.stdout), top.trim(), prefix.trim())
    cur.rows = rows
    cur.more = more
    cur.state = 'ok'
  } catch {
    cur.state = 'error'
  } finally {
    cur.busy = false
    redraw($)
  }
}

// The row a key names, as last read: a listed one, else one made from a memory row (asRow).
function rowOf(st: State, key: string | undefined): Row | undefined {
  if (key === undefined) return undefined
  return st.data.cli.find(r => r.key === key) ?? st.mem.rows.map(asRow).find(r => r?.key === key)
}

// This session's row key (a listed row and one made from its memory row share it).
function selfKey(st: State): string | undefined {
  const id = st.live.selfId
  return id ? `cli:${id}` : undefined
}

// The unfolded session's links and files, read again where they changed (links) or are older than
// TAB_MS (files); nothing while every session is folded.
function refreshDetails(st: State, $: EngineInterface) {
  const r = rowOf(st, st.view.details)
  if (!r) return
  void refreshLinks(st, $, r)
  void refreshGit(st, $, r.cwd)
}

// ---------- Step 2: Memory ----------

// The terminal title and tag of a session (readTitle: the user's title, else Claude's), cached by
// file size and time. `found`: its history file is there (none yet: a session with no message sent).
async function cliTitle(st: State, $: EngineInterface, config: string, f: PidFile): Promise<TitleRead & { found: boolean }> {
  if (!f.cwd) return { found: false }
  const path = `${config}/projects/${projectDir(f.cwd)}/${f.sessionId}.jsonl`
  let info
  try {
    info = await $.fs.stat(path)
  } catch {
    return { found: false }
  }
  try {
    const stamp = `${info.size}:${info.mtimeMs}`
    const hit = st.cache.get(`${path}#title`)
    if (hit && hit.stamp === stamp) return { ...(hit.value as TitleRead), found: true }
    const read = await readTitle($, path, info.size)
    st.cache.set(`${path}#title`, { stamp, value: read })
    return { ...read, found: true }
  } catch {
    return { found: true }
  }
}

async function titleSources(st: State, $: EngineInterface, config: string, files: readonly PidFile[]): Promise<TitleSources> {
  const cli = new Map<string, TitleRead & { found: boolean }>()
  for (const f of files) if (!f.host) cli.set(f.sessionId, await cliTitle(st, $, config, f))
  return {
    cli: f => cli.get(f.sessionId)?.title,
    found: f => cli.get(f.sessionId)?.found ?? true,
    tag: f => cli.get(f.sessionId)?.tag,
  }
}

async function probeMemory($: EngineInterface) {
  const r = await $.process.run(memoryArgv(), { timeoutMs: 30_000 })
  const probe = r.exitCode === 0 ? parseProbe(r.stdout) : undefined
  if (!probe) throw new Error(r.stderr.trim().split('\n')[0] || 'unreadable output')
  return probe
}

async function refreshMemory(st: State, $: EngineInterface, force = false) {
  const now = await $.clock.now()
  if (st.mem.busy || (!force && now - st.mem.at < 5_000)) return
  st.mem.busy = true
  st.mem.at = now
  try {
    const config = await configDir($)
    const probe = await probeMemory($)
    const { files, isCut } = await loadLive($, config, new Set(probe.procs.filter(p => !isDesktopApp(p.path)).map(p => p.pid)))
    const m = memoryRows(probe, files, st.live.selfId, await titleSources(st, $, config, files))
    const split = ramSplit(probe, files)
    st.mem.rows = m.rows
    st.mem.desktop = split.desktop
    st.mem.terminal = split.terminal
    st.mem.free = m.free
    st.mem.cache = await gaugeCache($, config)
    st.mem.state = 'ok'
    st.live.files = files
    st.live.isCut = isCut
    st.live.probe = 'ok'
    st.live.at = now
  } catch {
    st.mem.state = 'error'
    st.live.probe = 'error'
  } finally {
    setKnown(st)
    st.mem.busy = false
    st.mem.answers++
    redraw($)
    void keysCheck(st, $)
  }
}

// « Yes, close »: read the pid file again and the process list again; only a resting session,
// the same pid and session as shown, never this one, never a process of the Desktop app. `title`: the
// title its row shows (the question's), named in the toast.
async function closeSession(st: State, $: EngineInterface, row: MemRow, title: string) {
  if (st.mem.closing) return
  st.mem.closing = true
  redraw($)
  try {
    const config = await configDir($)
    let now: PidFile | undefined
    try {
      now = parsePidFile(await $.fs.read(`${config}/sessions/${row.pid}.json`))
    } catch { /* gone: the check below refuses */ }
    const probe = await probeMemory($)
    const live = new Set(probe.procs.filter(p => !isDesktopApp(p.path)).map(p => p.pid))
    const self = st.live.selfId
    if (!self || now?.sessionId === self || !stillClosable(row, now, live)) {
      $.ui.toast('The session changed: nothing was closed.')
      return
    }
    const r = await $.process.run(killArgv(row.pid as number), { timeoutMs: 20_000 })
    if (r.exitCode === 0) $.ui.toast(`“${title}” closed.`)
    else $.ui.toast(`Could not close: ${(r.stderr || r.stdout).trim().split('\n')[0] || `code ${r.exitCode}`}`)
  } catch (err) {
    $.ui.toast(`Could not close: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    st.mem.closing = false
    st.view.kill = undefined
    await refreshMemory(st, $, true)
  }
}

// desktop-gauge's shared store (read only): the last request of every session, for its cache minutes.
async function gaugeCache($: EngineInterface, config: string): Promise<Map<string, number>> {
  try {
    const dir = `${config}/plugins/store`
    const file = (await $.fs.list(dir)).find(e => e.kind === 'file' && /^desktop-gauge_.*\.json$/.test(e.name))
    return file ? parseGaugeStore(await $.fs.read(`${dir}/${file.name}`)) : new Map()
  } catch {
    return new Map()
  }
}

// ---------- Step 2: notification ----------

// This session's name: the one given in CliDesk (✎), else its terminal title, else the name in its
// pid file, else its folder. The store is read when the pane never read it (no pane opened yet).
async function ownTitle(st: State, $: EngineInterface): Promise<string> {
  try {
    const config = await configDir($)
    const root = await $.session.root()
    const id = await $.session.id()
    const given = nameOf(st.data.names, id) ?? nameOf(readNames(await $.store.get('names').catch(() => undefined)), id)
    if (given) return given
    const mine = st.live.files.find(f => f.sessionId === id)
    return (await cliTitle(st, $, config, { pid: 0, sessionId: id, cwd: root })).title || mine?.name || folderName(root)
  } catch {
    return 'session'
  }
}

async function notifyEnd(st: State, $: EngineInterface) {
  const text = notifyText(await ownTitle(st, $))
  try {
    const r = await $.ui.notify(text, { title: 'Claude Code' })
    if (r.isSent && r.channel !== 'terminal_bell') return
  } catch { /* the Windows toast below */ }
  try {
    await $.process.run(toastArgv(), { env: toastEnv('Claude Code', text), timeoutMs: 20_000 })
  } catch { /* no notification rather than an error */ }
}

// ---------- Actions ----------

// A pick in the launch menu: Windows Terminal runs `claude` where chosen (claudeArgv), the argv handed
// over as it is (no shell, never joined into one string); the toast names the choice. A folder or a
// session id launchRefusal refuses gives no argv: its toast, nothing run.
async function launchClaude($: EngineInterface, choice: LaunchChoice, cwd: string, resume: { cli: string; fork?: boolean } | undefined, ok: string) {
  const argv = claudeArgv(choice, cwd, resume)
  if (!argv) {
    $.ui.toast(launchRefusal(cwd, resume?.cli) ?? 'Could not open.')
    return
  }
  try {
    const res = await $.process.run(argv, { timeoutMs: 15_000 })
    if (res.exitCode !== 0) $.ui.toast(`Could not open (Windows Terminal answered ${res.exitCode}).`)
    else $.ui.toast(ok)
  } catch {
    $.ui.toast('Could not open: Windows Terminal (wt) not found.')
  }
}

async function openResume($: EngineInterface, r: Row, fork: boolean, choice: LaunchChoice) {
  await launchClaude($, choice, r.cwd, { cli: r.cli, fork }, `${fork ? 'A copy of the session opened' : 'Session opened'}: ${launchLabel(choice)}.`)
}

// A terminal group's « + »: a new Claude (no resume) in that folder.
async function openNew($: EngineInterface, cwd: string, choice: LaunchChoice) {
  await launchClaude($, choice, cwd, undefined, `New session started: ${launchLabel(choice)}.`)
}

// A URL opens in the default browser; a folder or a document in its default app; anything else is
// never run: Explorer opens with it selected.
async function openLink($: EngineInterface, link: string) {
  let launch
  if (isUrl(link)) {
    try {
      launch = openUrl(link)
    } catch {
      $.ui.toast(`Not a valid web address: ${link}`)
      return
    }
  } else {
    let isFolder
    try {
      isFolder = (await $.fs.stat(winPath(link))).kind === 'dir'
    } catch {
      $.ui.toast(`File not found: ${link}`)
      return
    }
    launch = openFile(link, isFolder)
  }
  try {
    const res = await $.process.run(launchArgv(), { env: launchEnv(launch), timeoutMs: 20_000 })
    if (res.exitCode !== 0) $.ui.toast(`Could not open: ${res.stderr.trim().split('\n')[0] || res.exitCode}`)
    else if (launch.file === 'explorer.exe') $.ui.toast('Shown in Explorer: CliDesk opens documents only.')
  } catch {
    $.ui.toast('Could not open.')
  }
}

// 🗀 and a group's ✕: the gesture is applied to the groups read again from the store, so a group change
// another pane saved meanwhile is kept (as `saveName`); unreadable, this pane's copy is the base. A
// failed save keeps the change for this pane only.
async function saveGroups(st: State, $: EngineInterface, change: (groups: CliGroups) => CliGroups) {
  let base = st.data.groups
  try {
    base = readGroups(await $.store.get('groups'))
  } catch { /* this pane's copy */ }
  st.data.groups = change(base)
  try {
    await $.store.set('groups', st.data.groups)
  } catch {
    $.ui.toast('Group not saved.')
  }
  $.ui.invalidate('ui.render')
}

// ✎: the name is kept for every session (store « names », CliDesk only: no Claude or Desktop file is
// written); an empty text removes it. The store is read again first, so a name another session gave
// meanwhile is kept; unreadable, this pane's copy is the base. A failed save keeps the
// name for this pane only.
// The saves of this pane run one after the other (a field opened meanwhile reads the store after them).
function saveName(st: State, $: EngineInterface, id: string, text: string) {
  const run = async () => {
    let base = st.data.names
    try {
      base = readNames(await $.store.get('names'))
    } catch { /* this pane's copy */ }
    st.data.names = setName(base, id, text)
    try {
      await $.store.set('names', st.data.names)
    } catch {
      $.ui.toast('Name not saved.')
    }
    $.ui.invalidate('ui.render')
  }
  st.nameSaves = st.nameSaves.then(run).catch(() => undefined)
  return st.nameSaves
}

// The text ✎'s and 🗉's fields open with: the name or note saved in the store (one given or saved in
// another pane since this pane read them included), read once this pane's own saves landed; unreadable,
// this pane's copy (as `saveName`).
async function storedName(st: State, $: EngineInterface, id: string) {
  await st.nameSaves
  try {
    return nameOf(readNames(await $.store.get('names')), id) ?? ''
  } catch {
    return nameOf(st.data.names, id) ?? ''
  }
}

async function storedNote(st: State, $: EngineInterface, id: string) {
  await st.noteSaves
  try {
    return readNotes(await $.store.get('notes'))[id] ?? ''
  } catch {
    return st.data.notes[id] ?? ''
  }
}

// 🗉: each change of a note is saved as typed (store « notes », CliDesk only: no Claude or Desktop file
// is written); a blank text deletes it. Each save reads the store again first and changes only this
// session's note in it, so a note another session saved meanwhile is kept (as `saveName`); unreadable,
// this pane's copy is the base. The saves of this pane run one after the other, so an older text never
// lands after a newer one. A failed save says so once (until one succeeds); the text stays in the
// field and in this pane's copy.
function saveNote(st: State, $: EngineInterface, id: string, text: string) {
  const run = async () => {
    let base = st.data.notes
    try {
      base = readNotes(await $.store.get('notes'))
    } catch { /* this pane's copy */ }
    st.data.notes = setNote(base, id, text)
    try {
      await $.store.set('notes', st.data.notes)
      st.noteFailed = false
    } catch {
      if (!st.noteFailed) $.ui.toast('Note not saved.')
      st.noteFailed = true
    }
    $.ui.invalidate('ui.render')
  }
  st.noteSaves = st.noteSaves.then(run).catch(() => undefined)
  return st.noteSaves
}

// ⚙'s settings (store « settings », shared by every session): read once, before the pane's first
// opening (it opens in its colour) or its first drawing (a pane kept across a reload); unreadable, this
// pane keeps White, Ask, Shown.
async function loadSettings(st: State, $: EngineInterface) {
  if (st.isSettingsRead) return
  st.isSettingsRead = true
  try {
    st.settings = readSettings(await $.store.get('settings'))
  } catch { /* the defaults */ }
}

// A choice on the settings page, saved for every session: the store is read again first and only this
// field changes in it, so a field another pane changed meanwhile is kept (as `saveName`); this pane
// changes only this field too (its open background stays its own). A failed save keeps the choice for
// this pane only.
async function saveSetting(st: State, $: EngineInterface, patch: Partial<Settings>) {
  let base = st.settings
  try {
    base = readSettings(await $.store.get('settings'))
  } catch { /* this pane's copy */ }
  st.settings = { ...st.settings, ...patch }
  try {
    await $.store.set('settings', { ...base, ...patch })
  } catch {
    $.ui.toast('Setting not saved.')
  }
  $.ui.invalidate('ui.render')
}

// The pane, opened (or, open, opened again: one per id) with the background of this pane's palette;
// `focus`: asking for the keyboard too (granted only while Claude's prompt holds it, empty).
async function openPane(st: State, $: EngineInterface, focus = false) {
  return $.ui.open({ id: PANE, title: 'CliDesk', closeOnEscape: true, backgroundColor: PALETTES[st.settings.background].PAPER, ...(focus ? { focus: true as const } : {}) })
}

// An element drawn on a press (✎'s Name field, 🗉's Note field, « + New group… »'s field, ✕'s Cancel)
// takes the keyboard, so what is typed never reaches Claude's prompt: asked of the pane (the engine
// waits for the drawing that brings it); a pane not holding the keys (a click on a symbol does not give
// them) is opened again asking for them, then the element asked again; refused twice and the pane still
// without the keys (text in Claude's prompt, a dialog): a field shows the line under it until a change
// reaches it or it closes; a button (`button`, its label) gets a toast. Each refusal is written to the
// debug log.
async function focusOn(st: State, $: EngineInterface, key: string, button?: string) {
  const ask = async () => {
    const r = await $.ui.focus({ requestId: PANE, key }).catch((err: unknown) => ({ deny: err instanceof Error ? err.message : String(err) }))
    if (r.deny !== undefined) $.ui.log(`ui.focus ${PANE} ${key} refused: ${r.deny}`, { to: 'debug' })
    return r.deny === undefined
  }
  // Held by the pane: no line for this field.
  const held = () => {
    if (st.view.asked !== key || !st.view.away) return
    st.view.away = false
    redraw($)
  }
  try {
    if (await ask()) return held()
    await openPane(st, $, true)
    if (await ask()) return held()
    // The pane opened again holding the keys: the element's own autoFocus took them first.
    if ((await $.ui.panes()).some(p => p.id === PANE && p.isFocused)) return held()
  } catch { /* said below */ }
  if (button !== undefined) {
    $.ui.toast(`Click “${button}” to use it: typing goes to Claude.`)
    return
  }
  if (st.view.asked !== key) return // another field opened meanwhile
  st.view.away = true
  redraw($)
}

// The fields open now (their keys), drawn or about to be.
function openFields(st: State) {
  const v = st.view
  return [v.naming !== undefined ? v.nameKey : undefined, v.noting !== undefined ? v.noteKey : undefined, v.groupKey].filter((k): k is string => k !== undefined)
}

// After a refresh's redraw while a field is open: the pane not holding the keyboard (Claude's prompt
// clicked, a dialog, a row added above the field) → the line under the field (the one last asked for,
// else the first open). The keyboard is never asked for here: the person may be typing to Claude on
// purpose.
async function keysCheck(st: State, $: EngineInterface) {
  if (openFields(st).length === 0) return
  try {
    if ((await $.ui.panes()).some(p => p.id === PANE && p.isFocused)) return
  } catch {
    return
  }
  const open = openFields(st)
  const key = open.find(k => k === st.view.asked) ?? open[0]
  if (key === undefined || (st.view.away && st.view.asked === key)) return
  st.view.asked = key
  st.view.away = true
  redraw($)
}

// A background picked: saved, then the pane opened again with it (« each open sets it anew »; a press
// counts as asked, so it is placed at any width).
async function pickBackground(st: State, $: EngineInterface, bg: Background) {
  await saveSetting(st, $, { background: bg })
  await openPane(st, $)
}

// While the pane is open: memory and the unfolded session's links and files every 30 s, everything every 60 s.
function startTimer(st: State, $: EngineInterface) {
  if (st.timer) return
  let tick = 0
  st.timer = $.clock.every(TAB_MS, () => {
    tick++
    refreshDetails(st, $)
    if (!st.view.kill) void refreshMemory(st, $)
    if (tick % (REFRESH_MS / TAB_MS) === 0) void refresh(st, $)
  })
}

// The button's count: once a terminal draws the button (or the pane), the live sessions are counted
// again every 60 s.
function startSessionTimer(st: State, $: EngineInterface) {
  if (st.session) return
  st.session = $.clock.every(REFRESH_MS, async () => {
    await refreshLive(st, $)
    redraw($)
    void keysCheck(st, $)
  })
  void refreshLive(st, $).then(() => redraw($))
}

// /clidesk (or /panneau) and the button: no word toggles the pane; a word opens it, never closes it:
// « links » / « files » (« liens », « fichier »…) with this session's links and files unfolded,
// « sessions » / « memoire » as it is; a word not understood opens it and says which words work.
// Answers the line the command prints.
async function togglePane(st: State, $: EngineInterface, args: string): Promise<string> {
  const pick = tabFor(args)
  const isOpen = (await $.ui.panes()).some(p => p.id === PANE)
  if (pick === undefined && isOpen) {
    await $.ui.close({ id: PANE })
    st.isPaneOpen = false
    st.view.settings = false
    redraw($)
    return 'CliDesk closed.'
  }
  // A new pane opens on the list, its groups sorted afresh once a memory read answered (forced: one
  // may have run less than 5 s ago); links / files switch an open one back to it.
  if (!isOpen) {
    st.view.settings = false
    st.order.clear()
    st.orderFrom = st.mem.answers
  }
  if (pick === 'links' || pick === 'files') {
    st.view.settings = false
    st.view.details = selfKey(st)
    st.view.older = false
    st.view.linksFolded = false
    st.view.filesFolded = false
  }
  await loadSettings(st, $)
  const opened = await openPane(st, $)
  st.isPaneOpen = opened.isPlaced
  startTimer(st, $)
  void refresh(st, $)
  void refreshMemory(st, $, !isOpen)
  refreshDetails(st, $)
  redraw($)
  const note = pick === 'unknown' ? ` Unknown word “${args.trim()}”: /clidesk links, files or sessions.` : ''
  return `${opened.isPlaced ? 'CliDesk opened.' : `CliDesk waiting: ${opened.reason}`}${note}`
}

// « ≡ » on a session: unfolds its links and files (and folds any other), or folds it.
function toggleDetails(st: State, $: EngineInterface, r: Row) {
  st.view.details = st.view.details === r.key ? undefined : r.key
  st.view.older = false
  st.view.linksFolded = false
  st.view.filesFolded = false
  refreshDetails(st, $)
  redraw($)
}

// A Desktop-hosted engine never notifies: the Desktop app does its own.
async function inTerminal($: EngineInterface) {
  try {
    if ((await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 'claude-desktop') return false
    return (await $.session.surfaces()).includes('terminal')
  } catch {
    return false
  }
}

// ---------- Hooks ----------

export const register: Register = on => {
  const st = newState()
  on('session.start', async ($, e, next) => {
    // Two names, one handler: /clidesk, and /panneau kept for existing habits.
    for (const name of ['clidesk', 'panneau']) {
      await $.command.register({ name, description: 'Open or close CliDesk: sessions with their memory, links and changed files', argumentHint: '[links | files]', isTerminalOnly: true })
    }
    try {
      st.live.selfId = await $.session.id()
    } catch { /* « this session » and « Close » wait for it */ }
    return next(e)
  }).catch(($, e, next) => next(e))

  // /clidesk toggles the pane; /clidesk links (or files) opens it with this session unfolded. /panneau: the same.
  on('command.run', { command: 'clidesk' }, async ($, e) => ({ text: await togglePane(st, $, e.args), isTextDisplayOnly: true }))
    .catch(($, e, next) => next(e))
  on('command.run', { command: 'panneau' }, async ($, e) => ({ text: await togglePane(st, $, e.args), isTextDisplayOnly: true }))
    .catch(($, e, next) => next(e))

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      st.timer?.cancel()
      st.timer = undefined
      st.isPaneOpen = false
      st.view.moving = undefined
      st.view.groupKey = undefined
      st.view.kill = undefined
      st.view.naming = undefined
      st.view.nameKey = undefined
      st.view.draft = undefined
      st.view.noting = undefined
      st.view.noteKey = undefined
      st.view.noteDraft = undefined
      st.view.frozen = undefined
      st.view.away = false
      st.view.menu = undefined
      st.view.settings = false
      redraw($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A long main turn ends with one Windows notification; a new answer may hold new links: read again
  // when this session is the one unfolded.
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined && shouldNotify(e) && (await inTerminal($))) void notifyEnd(st, $)
    const shown = rowOf(st, st.view.details)
    if (st.timer && shown && shown.cli === st.live.selfId) void refreshLinks(st, $, shown)
    return r
  }).catch(($, e, next) => next(e))

  // The button « ▤ CliDesk · 9 » on its own row above the prompt (terminal only; 9 = the terminal
  // sessions open on the PC): a press opens or closes the pane like /clidesk alone, at any width, since the
  // engine counts a Button press as the person asking (a chip beside the prompt is not). Primary
  // while the pane is open; steps aside for a survey. The status line is never touched: it stays the
  // user's own.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.hasSurvey) return next(e)
    startSessionTimer(st, $)
    const { Box, Button } = $.ui.resolve(e)
    // Terminal sessions only, as the pane lists them: a Desktop-hosted engine is not counted.
    const label = buttonText(st.live.isKnown ? st.live.files.filter(f => f.host === undefined).length : undefined)
    return (
      <Box key="clidesk" flexDirection="row">
        <Button key={BUTTON} label={label} variant={st.isPaneOpen ? 'primary' : undefined} onPress={() => togglePane(st, $, '')} />
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    await loadSettings(st, $)
    const pal = PALETTES[st.settings.background]
    const { INK, MUTE, TITLE, WARN } = pal
    // Room inside the pane: two blank columns on each side, so no text touches the
    // border and a row's ↗ stays whole (a terminal may draw ↗ one column wider than it is counted).
    const PAD = 2
    const full = Math.max(24, e.props.bodyColumns)
    const cols = full - 2 * PAD
    st.isPaneOpen = true // drawn, so open: the button follows at its next drawing
    if (!st.data.loaded) {
      startTimer(st, $) // a pane kept open across a reload
      void refresh(st, $)
    }
    if (e.surface === 'terminal') startSessionTimer(st, $)
    if (st.mem.at === -Infinity) void refreshMemory(st, $)
    // A session unfolded before its row was read (/clidesk links at the first opening): its first reading.
    if (st.view.details !== undefined && !st.links.has(st.view.details)) refreshDetails(st, $)
    const now = await $.clock.now()

    // ---- The actions stay here, handed to the views as closures over `$` ----
    const c: Ctx = {
      ui, st, cols, now, pal,
      closeSession: (m, title) => closeSession(st, $, m, title),
      openResume: (r, fork, choice) => openResume($, r, fork, choice),
      openNew: (cwd, choice) => openNew($, cwd, choice),
      openLink: link => openLink($, link),
      saveGroups: change => saveGroups(st, $, change),
      saveName: (id, text) => saveName(st, $, id, text),
      saveNote: (id, text) => saveNote(st, $, id, text),
      storedName: id => storedName(st, $, id),
      storedNote: id => storedNote(st, $, id),
      toggleDetails: r => toggleDetails(st, $, r),
      saveSetting: patch => saveSetting(st, $, patch),
      pickBackground: bg => pickBackground(st, $, bg),
      focus: (key, button) => focusOn(st, $, key, button),
    }

    // ---- Head: title and ⚙, memory (unless hidden), a source not read (its line), a blank line ----
    const mm = st.mem
    const memLine = st.settings.ram === 'hidden' ? null
      : mm.state === 'loading' ? <Text key="m-wait" color={MUTE}>Measuring memory…</Text>
      : mm.state === 'error' && mm.rows.length === 0 ? <Text key="m-err" color={WARN}>Memory unavailable</Text>
      : <Text key="m-head" color={INK} wrap="wrap">{memHead(mm.desktop, mm.terminal, mm.free)}{mm.state === 'error' ? <Text color={WARN}>{' (last reading)'}</Text> : null}</Text>
    // A source of the list that could not be read says so on its own line, whatever the RAM setting: the
    // open sessions (after a failed reading only: before both readings answered the pane is loading; every
    // session read then stays listed), the projects folder (the sessions the live readings know stay listed).
    const lv = st.live
    const liveLine = !lv.isKnown && (lv.isCut || (lv.list !== 'loading' && lv.probe !== 'loading'))
      ? <Text key="live-err" color={WARN}>Open sessions unknown</Text> : null
    const cliLine = st.data.loaded && !st.data.cliListed ? <Text key="cli-err" color={WARN}>Session histories unavailable</Text> : null
    // Title « CLIDESK (version) » in orange, bold but the version; no resize hint beside it (the guide
    // says it). ⚙ at its right end swaps the list for the settings page and back: pale at rest like ✎ ↗ ≡, dark
    // while the page shows; its label on the title's own row (no row above it in the pane). A grey rule
    // closes the head.
    const isSettings = st.view.settings
    const gearLabel = isSettings ? 'Back to sessions' : 'Settings'
    const { tip, glyph } = pieces(c, $)
    const gear = tip('settings', gearLabel, (
      <Button key="settings" plain dimColor={!isSettings} label={gearLabel} onPress={() => { st.view.settings = !st.view.settings; redraw($) }}>
        {glyph('⚙')}
      </Button>
    ), true)
    const head = (
      <Box key="head" flexDirection="column" width={cols}>
        <Box key="title-row" flexDirection="row" justifyContent="space-between" width={cols}>
          <Text key="title" color={TITLE}><Text color={TITLE} weight="bold">CLIDESK</Text>{` (${VERSION})`}</Text>
          {gear as never}
        </Box>
        {memLine}
        {liveLine}
        {cliLine}
        <Text key="rule" color={MUTE}>{'─'.repeat(cols)}</Text>
      </Box>
    )

    // ---- The body (views/): the settings page or the sessions ----
    const body = isSettings ? settingsView(c, $) : sessionsView(c, $)

    return (
      <Box key="root" flexDirection="column" width={full} paddingLeft={PAD} paddingRight={PAD}>
        {head}
        <Box key="body" flexDirection="column" width={cols} marginTop={1}>
          {body as never}
        </Box>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
