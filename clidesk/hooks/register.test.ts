import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import {
  answerLinks, historyMessages, VERSION, baseName, claudeArgv, deleteGroup, groupFolder, LAUNCH_CHOICES, buttonText, bytesText, cacheLast, cacheLeftText, gitFolders, HELP, linkName, tabFor, untitledLabel, extractLinks, firstPrompt, gitLetter, gitRows, isCacheLow, isDocument, DOCUMENT_EXT, lastTitle, launchEnv,
  MEMORY_SCRIPT, memHead, memoryRows, ramSplit, minutesLeft, openFile, openUrl, parseGitStatus, parsePidFile, parsePids,
  parseProbe, readNames, resumeCommand, runningIds, sessionHead, setName, shouldNotify, tagIn, tagOf, titlesOf, TTL_MIN, whenText, isListed,
  contrast, FONT_HELP, HELP_GUIDE, paletteIssues, readSettings, LAUNCH_SCRIPT, TOAST_SCRIPT,
} from './lib'
import { FIELD, PALETTES } from './register'

const { PAPER, INK } = PALETTES.white


const NOW = Date.parse('2026-11-27T12:00:00Z')
const DAY = 86_400_000
const PLUGIN = 'clidesk'
const PANE = { title: 'CliDesk', isFocused: false, bodyColumns: 90, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 60 }, view: {} }

// ---------- Fixtures: the real shapes, fake values ----------

const desk = (o: { id: string; cli: string; cwd: string; title?: string; last: number; archived?: boolean }) =>
  JSON.stringify({
    sessionId: o.id, cliSessionId: o.cli, cwd: o.cwd, originCwd: o.cwd, lastFocusedAt: o.last, createdAt: o.last - DAY,
    lastActivityAt: o.last, model: 'claude-test', isArchived: o.archived ?? false, title: o.title ?? '', titleSource: 'user',
    enabledMcpTools: { 'x:y': true }, priorCliSessionIds: [], completedTurns: 3,
  })

const CONFIG = JSON.stringify({
  preferences: {
    epitaxyPrefs: {
      'dframe-group-scopes': {
        'acct1/org1': {
          groups: [{ id: 'cg-1', name: '● PROJETS', mode: 'code' }, { id: 'cg-2', name: '⏸️ PAUSE', mode: 'code' }],
          assignments: { 'code:local_a': 'cg-1', 'code:local_b': 'cg-1', 'code:local_c': 'cg-2' },
          order: { 'cg-1': ['code:local_a', 'code:local_b'] },
        },
        'acct2/org2': {
          groups: [{ id: 'cg-9', name: '● PROJETS', mode: 'code' }],
          assignments: { 'code:local_d': 'cg-9' },
          order: {},
        },
        'acct3/org3': { groups: [{ id: 'cg-7', name: 'AUTRE COMPTE', mode: 'code' }], assignments: {}, order: {} },
      },
    },
  },
})

// `ai`: Claude's titles (`ai-title` lines, the last one current); `prompt: null` = no request, only a
// slash command (an « empty » session).
const jsonl = (o: { id: string; cwd: string; entry: string; title?: string; ai?: string[]; prompt?: string | null }) =>
  [
    JSON.stringify({ type: 'queue-operation', operation: 'enqueue', sessionId: o.id }),
    JSON.stringify({ type: 'user', cwd: o.cwd, sessionId: o.id, entrypoint: o.entry, message: { role: 'user', content: o.prompt === null ? '<command-name>/model</command-name>' : (o.prompt ?? 'bonjour') } }),
    ...(o.ai ?? []).map(t => JSON.stringify({ type: 'ai-title', aiTitle: t, sessionId: o.id })),
    ...(o.title ? [JSON.stringify({ type: 'custom-title', customTitle: o.title, sessionId: o.id })] : []),
    JSON.stringify({ type: 'assistant', cwd: o.cwd, sessionId: o.id, message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } }),
  ].join('\n')

const LOCAL = 'C:/Users/me/AppData/Local'
const APP = `${LOCAL}/Claude-Data/claude_test`
const SES = `${APP}/claude-code-sessions`
const HOME = 'C:/Users/me/.claude'

type Vfs = Map<string, { text: string; mtime: number }>

// The PC as the mod sees it. Its Desktop app files are never read (`desktop: false` = none).
const pc = (opts: { desktop?: boolean; config?: string } = {}): Vfs => {
  const f: Vfs = new Map()
  const put = (path: string, text: string, mtime = NOW - DAY) => f.set(path, { text, mtime })
  if (opts.desktop !== false) {
    put(`${APP}/claude_desktop_config.json`, opts.config ?? CONFIG)
    put(`${SES}/acct1/org1/local_a.json`, desk({ id: 'local_a', cli: 'cli-a', cwd: 'C:\\work\\alpha', title: 'Alpha plan', last: NOW - 3 * DAY }))
    put(`${SES}/acct1/org1/local_b.json`, desk({ id: 'local_b', cli: 'cli-b', cwd: 'C:\\work\\beta', title: 'Beta live', last: NOW - DAY }))
    put(`${SES}/acct1/org1/local_c.json`, desk({ id: 'local_c', cli: 'cli-c', cwd: 'C:\\work\\gamma', title: 'Gamma rangée', last: NOW, archived: true }))
    put(`${SES}/acct1/org1/local_e.json`, desk({ id: 'local_e', cli: 'cli-e', cwd: 'C:\\work\\epsilon', last: NOW - 2 * DAY }))
    put(`${SES}/acct1/org1/archived-sessions.idx`, JSON.stringify({ v: 1, archived: ['local_c'] }))
    put(`${SES}/acct1/org1/deleted_old.json`, '{}')
    put(`${SES}/acct2/org2/local_d.json`, desk({ id: 'local_d', cli: 'cli-d', cwd: 'C:\\work\\delta', title: 'Delta autre compte', last: NOW - 5 * DAY }))
  }
  put(`${HOME}/projects/C--work-harbor/cli-1.jsonl`, jsonl({ id: 'cli-1', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'harbor plan 7' }), NOW - 2 * 3600_000)
  put(`${HOME}/projects/C--work-essai/cli-2.jsonl`, jsonl({ id: 'cli-2', cwd: 'C:\\work\\essai', entry: 'cli' }), NOW - 5 * 3600_000)
  put(`${HOME}/projects/C--work-alpha/cli-a.jsonl`, jsonl({ id: 'cli-a', cwd: 'C:\\work\\alpha', entry: 'claude-desktop' }), NOW - 3600_000) // local_a's history: written by the Desktop app
  put(`${HOME}/projects/C--work-alpha/headless.jsonl`, jsonl({ id: 'headless', cwd: 'C:\\work\\alpha', entry: 'sdk-cli' }), NOW - 3600_000)
  put(`${HOME}/projects/C--work-alpha/desk.jsonl`, jsonl({ id: 'desk', cwd: 'C:\\work\\alpha', entry: 'claude-desktop' }), NOW - 3600_000)
  put(`${HOME}/projects/C--work-old/old.jsonl`, jsonl({ id: 'old', cwd: 'C:\\work\\old', entry: 'cli' }), NOW - 60 * DAY)
  // Running: local_b's process (pid 4242) is alive; pid 999's file is left from a crash.
  put(`${HOME}/sessions/4242.json`, JSON.stringify({ pid: 4242, sessionId: 'cli-b', hostSessionId: 'local_b', status: 'idle', entrypoint: 'claude-desktop' }))
  put(`${HOME}/sessions/999.json`, JSON.stringify({ pid: 999, sessionId: 'cli-1', status: 'busy' }))
  put(`${HOME}/sessions/4242.abc.key`, '{}')
  put('C:/docs/rapport.pdf', '%PDF')
  put('C:/tools/install.exe', 'MZ')
  // desktop-gauge's shared store: last main request per session (cli-1: 37 min ago, cli-b: 70 min ago).
  put(`${HOME}/plugins/store/desktop-gauge_market-abc.json`, JSON.stringify({ 'cache:cli-1': { name: 'harbor', last: NOW - 37 * 60_000 }, 'cache:cli-b': { name: 'Beta', last: NOW - 70 * 60_000 }, other: 1 }))
  // Step 2, Mémoire: live sessions of the memory probe (PROBE below). 4242 is local_b's (above).
  put(`${HOME}/sessions/5151.json`, JSON.stringify({ pid: 5151, sessionId: 'cli-1', cwd: 'C:\\work\\harbor', name: 'harbor-tool', status: 'idle', statusUpdatedAt: NOW - (2 * 60 + 5) * 60_000, entrypoint: 'cli' }))
  put(`${HOME}/sessions/6262.json`, JSON.stringify({ pid: 6262, sessionId: 'self-id', cwd: 'C:\\work\\alpha', name: 'moi', status: 'idle', statusUpdatedAt: NOW, entrypoint: 'cli' }))
  put(`${HOME}/sessions/7373.json`, JSON.stringify({ pid: 7373, sessionId: 'cli-x', cwd: 'C:\\work\\x', name: 'nom-du-fichier', entrypoint: 'cli' }))
  put(`${HOME}/sessions/8585.json`, JSON.stringify({ pid: 8585, sessionId: 'cli-z', cwd: 'C:\\work\\zeta', status: 'busy', statusUpdatedAt: NOW, entrypoint: 'cli' }))
  return f
}

const MB = 1024 * 1024
const APPEXE = 'C:\\Program Files\\WindowsApps\\Claude_6.1.0_arm64__abc\\app\\Claude.exe'
const ENGINE = 'C:\\Users\\me\\AppData\\Local\\Claude-Data\\claude_test\\claude-code\\2.1.330\\x\\claude.exe'
const PROBE = {
  procs: [
    { pid: 100, ws: 1500 * MB, path: APPEXE },
    { pid: 101, ws: 700 * MB, path: APPEXE },
    { pid: 4242, ws: 330 * MB, path: ENGINE },
    { pid: 5151, ws: 400 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
    { pid: 6262, ws: 350 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
    { pid: 7373, ws: 100 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
    { pid: 8585, ws: 50 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
    { pid: 9999, ws: 10 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
  ],
  free: 11 * 1024 * MB,
}

// The engine handles paths with "\" on Windows: compare in one form.
const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

// The world beneath the plugin: env, a virtual disk, processes recorded, clipboard, toasts, store.
const world = (on: On, vfs: Vfs) => {
  const runs: { argv: readonly string[]; env?: Record<string, string> }[] = []
  // Every file read, with its range: a session's history is read only once it is unfolded.
  const reads: { path: string; offset?: number; length?: number }[] = []
  const copies: string[] = []
  const toasts: string[] = []
  const opened: string[] = []
  const backgrounds: unknown[] = []
  // Every `ui.open` as asked (its title, colour, Escape and focus); every line of the debug log
  // ($.ui.log). The kit answers no `$.ui.focus` a plugin makes (each rejects: « no implementation for
  // ui.focus », and no test hook hears it), so a focus request shows as its refusal's log line.
  const opens: Record<string, unknown>[] = []
  const logs: string[] = []
  const store = new Map<string, unknown>()
  const clock = mock.clock(on, { now: NOW })
  const env: Record<string, string> = { LOCALAPPDATA: LOCAL, USERPROFILE: 'C:/Users/me', ProgramFiles: 'C:/Program Files' }
  on('env.get', (_, e) => ({ value: env[e.name] }) as never)
  on('fs.list', (_, e) => {
    const dir = norm(e.path)
    if (sys.unlisted.includes(dir)) throw new Error(`EACCES ${dir}`)
    const out = new Map<string, { name: string; kind: 'file' | 'dir'; size: number; mtimeMs: number; isLink: boolean }>()
    for (const [path, v] of vfs) {
      if (!path.startsWith(`${dir}/`)) continue
      const rest = path.slice(dir.length + 1)
      const name = rest.split('/')[0] ?? rest
      const isFile = !rest.includes('/')
      out.set(name, { name, kind: isFile ? 'file' : 'dir', size: isFile ? v.text.length : 0, mtimeMs: isFile ? v.mtime : 0, isLink: false })
    }
    if (out.size === 0) throw new Error(`ENOENT ${dir}`)
    return { value: [...out.values()] } as never
  })
  on('fs.read', (_, e) => {
    reads.push({ path: norm(e.path), offset: e.offset, length: e.length })
    const v = vfs.get(norm(e.path))
    if (!v) throw new Error(`ENOENT ${e.path}`)
    const start = e.offset ?? 0
    return { value: v.text.slice(start, e.length === undefined ? undefined : start + e.length) } as never
  })
  on('fs.stat', (_, e) => {
    const v = vfs.get(norm(e.path))
    if (v) return { value: { kind: 'file', size: v.text.length, mtimeMs: v.mtime } } as never
    if ([...vfs.keys()].some(k => k.startsWith(`${norm(e.path)}/`))) return { value: { kind: 'dir', size: 0, mtimeMs: 0 } } as never
    throw new Error(`ENOENT ${e.path}`)
  })
  // Step 2's commands: git, the memory probe, taskkill, the toast. Tests change `sys` to vary them.
  // `tasklist`: the live claude.exe list, `tasklistCode` its exit code; `unlisted`: folders whose listing
  // fails; `storeFails`: every store write throws; `wt`: Windows
  // Terminal answers 0, answers an error code, or is not found. `git`: one answer for every folder, or
  // an answer per folder (the folder as `git -C` got it).
  type Git = { top: string; prefix: string; status: string } | 'nogit' | 'noexe'
  const sys = {
    wt: 'ok' as 'ok' | 'fail' | 'missing',
    git: { top: 'C:/work/alpha', prefix: '', status: '' } as Git | ((dir: string) => Git),
    probe: PROBE as unknown,
    tasklist: '"claude.exe","4242","Console","1","300 000 K"\r\n',
    tasklistCode: 0,
    unlisted: [] as string[],
    storeFails: false,
    // Whether an open pane holds the keys, as `$.ui.panes()` says.
    focused: false,
  }
  const notifies: string[] = []
  const answer = (stdout = '', exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } }) as never
  on('process.run', (_, e) => {
    runs.push({ argv: e.argv, env: e.init?.env })
    const a = e.argv
    if (a[0] === 'tasklist') return answer(sys.tasklist, sys.tasklistCode)
    if (a[0] === 'wt' && sys.wt === 'missing') throw new Error('ENOENT wt')
    if (a[0] === 'wt' && sys.wt === 'fail') return answer('', 2, 'x')
    if (a[0] === 'git') {
      const g = typeof sys.git === 'function' ? sys.git(a[2] ?? '') : sys.git
      if (g === 'noexe') throw new Error('ENOENT git')
      if (g === 'nogit') return answer('', 128, 'fatal: not a git repository')
      return a.includes('rev-parse') ? answer(`${g.top}\n${g.prefix}\n`) : answer(g.status)
    }
    if (a[0] === 'powershell.exe' && a.at(-1) === MEMORY_SCRIPT) return answer(JSON.stringify(sys.probe))
    return answer()
  })
  on('session.id', () => ({ value: 'self-id' }) as never)
  on('session.root', () => ({ value: 'C:/work/alpha' }) as never)
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('session.usage', () => ({ value: { startedAt: NOW, context: { window: 200_000, percent: 17 }, rateLimits: [{ kind: 'five_hour', percentUsed: 19 }, { kind: 'seven_day', percentUsed: 92 }] } }) as never)
  on('ui.notify', (_, e) => { notifies.push(e.text); return { value: { isSent: false, reason: 'no-channel' } } as never })
  on('ui.copy', (_, e) => { copies.push(e.text); return { value: { isCopied: true } } as never })
  on('ui.toast', (_, e) => { toasts.push(e.text); return { value: undefined } as never })
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } as never })
  on('ui.open', (_, e) => { opened.push(e.id); opens.push({ ...e }); backgrounds.push((e as { backgroundColor?: unknown }).backgroundColor); return { value: { isPlaced: true } } as never })
  on('ui.panes', () => ({ value: opened.map(id => ({ id, title: 'Panneau', isShown: true, isFocused: sys.focused, isPlaced: true })) }) as never)
  on('ui.close', (_, e) => { opened.splice(opened.indexOf(e.id), 1); return { value: undefined } as never })
  on('command.register', () => ({ value: undefined }) as never)
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => {
    if (sys.storeFails) throw new Error('store unavailable')
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  return { runs, reads, copies, toasts, opened, backgrounds, opens, logs, store, clock, sys, notifies }
}

// A session that runs now (a live pid file, listed by tasklist) but has no memory row (not in the
// memory probe): open, so listed.
const running = (w: { sys: { tasklist: string } }, vfs: Vfs, pid: number, sessionId: string, more: Record<string, unknown> = {}) => {
  vfs.set(`${HOME}/sessions/${pid}.json`, { text: JSON.stringify({ pid, sessionId, status: 'idle', entrypoint: 'cli', ...more }), mtime: NOW })
  w.sys.tasklist += `"claude.exe","${pid}","Console","1","100 K"\r\n`
}

const mount = async ($: Engine, clock: { settle: () => Promise<void> }) => {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', props: PANE, requestId: PLUGIN })
  await clock.settle()
  await clock.settle()
  return ui
}

type Found = { findAll: (q: { type: string }) => Promise<readonly { text: string; props: Record<string, unknown> }[]> }
const texts = async (ui: Found) => (await ui.findAll({ type: 'Text' })).map(t => t.text)
// The Text whose own text is exactly this (find matches inside longer texts too).
const exact = async (ui: Found, text: string) => (await ui.findAll({ type: 'Text' })).find(t => t.text === text)
// The head as `all` reads it (the title's bold part is a Text of its own), then the grey rule of the
// pane's width: `rule(cols)` = the line under the RAM line.
const TITLE_TEXT = `CLIDESK (${VERSION})\nCLIDESK\n⚙`
const rule = (cols = 86) => '─'.repeat(cols)


// ---------- CLI sessions ----------

test('a CLI title: the last custom-title line, else the last ai-title line, else none; the head gives folder and app even on a cut line', () => {
  const text = jsonl({ id: 'x', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'premier', ai: ['Titre IA'] }) + '\n' + JSON.stringify({ type: 'custom-title', customTitle: 'harbor plan 7' }) + '\n' + JSON.stringify({ type: 'ai-title', aiTitle: 'Titre IA plus récent' }) + '\n{"type":"custom-ti'
  expect(lastTitle(text)).toBe('harbor plan 7') // the user's title wins over Claude's, even a later one
  expect(titlesOf(text)).toEqual({ custom: 'harbor plan 7', ai: 'Titre IA plus récent' }) // the last of each kind
  expect(lastTitle(jsonl({ id: 'x', cwd: 'C:\\w', entry: 'cli', ai: ['Premier titre IA', 'Titre IA actuel'] }))).toBe('Titre IA actuel')
  expect(lastTitle(jsonl({ id: 'x', cwd: 'C:\\w', entry: 'cli', ai: ['  '] }))).toBeUndefined() // blank: none
  expect(lastTitle('{"type":"user"}')).toBeUndefined()
  const cut = '{"type":"user","cwd":"C:\\\\work\\\\harbor","entrypoint":"cli","message":{"content":"tronqu'
  expect(sessionHead(cut)).toEqual({ cwd: 'C:\\work\\harbor', entrypoint: 'cli' })
  expect(sessionHead(jsonl({ id: 'x', cwd: 'C:\\w', entry: 'cli' })).prompt).toBe('bonjour')
})

test('first request: meta lines, slash commands and their output skipped; tags dropped, a paste keeps its text', () => {
  const u = (content: unknown, extra: object = {}) => JSON.stringify({ type: 'user', message: { role: 'user', content }, ...extra })
  const text = [
    JSON.stringify({ type: 'permission-mode', mode: 'auto' }),
    u('<local-command-caveat>Caveat: the messages below…</local-command-caveat>', { isMeta: true }),
    u('<command-name>/model</command-name>\n<command-message>model</command-message>'),
    u('<local-command-stdout>Set model to Opus</local-command-stdout>'),
    u([{ type: 'tool_result', content: 'x' }]),
    u([{ type: 'text', text: '<pasted_content id="b1c1">\n  ROLE: You are a careful\n migration agent </pasted_content>' }]),
    u('plus tard'),
  ].join('\n')
  expect(firstPrompt(text)).toBe('ROLE: You are a careful migration agent')
  expect(firstPrompt(u('<command-name>/clear</command-name>'))).toBeUndefined()
  expect(firstPrompt('{"type":"user","message":{"content":"coup')).toBeUndefined()
  expect(firstPrompt(u('x'.repeat(300)))?.length).toBe(200)
})

test('last activity: the time alone today (« 18:34 »), « yesterday », else the date; local time', () => {
  const now = new Date(2026, 10, 28, 19, 30).getTime()
  expect(whenText(new Date(2026, 10, 28, 18, 34).getTime(), now)).toBe('18:34')
  expect(whenText(new Date(2026, 10, 28, 1, 40).getTime(), now)).toBe('1:40')
  expect(whenText(new Date(2026, 10, 27, 22, 5).getTime(), now)).toBe('yesterday 22:05')
  expect(whenText(new Date(2026, 10, 3, 14, 0).getTime(), now)).toBe('3 Nov 14:00')
})

// ---------- Running ----------

test('a session runs only when its pid file belongs to a live claude.exe', () => {
  const live = parsePids('"claude.exe","4242","Console","1","300 K"\r\n"claude.exe","7","Console","1","1 K"\r\n')
  expect([...live]).toEqual([4242, 7])
  const ids = runningIds([JSON.stringify({ pid: 4242, sessionId: 'cli-b', hostSessionId: 'local_b' }), JSON.stringify({ pid: 999, sessionId: 'dead' }), 'junk'], live)
  expect([...ids].sort()).toEqual(['cli-b', 'local_b'])
})

// ---------- Links ----------

test('URLs and Windows paths come out whole; a path wrapped over two lines stays one item', () => {
  const text = [
    'La page est prête : C:\\Users\\me\\Projects\\docs-site\\review\\design-revi',
    'ew-draft\\page.html',
    'Sources : https://code.claude.com/docs/en/plugins/mods/reference.',
    'Voir [la doc](https://example.com/a_(b)) et `C:\\Program Files\\App\\notes v2.txt`, puis C:/work/alpha/PLAN.md.',
    'Fin de C:\\work\\beta',
    'Suite du texte',
  ].join('\n')
  expect(extractLinks(text)).toEqual([
    'C:\\Users\\me\\Projects\\docs-site\\review\\design-review-draft\\page.html',
    'https://code.claude.com/docs/en/plugins/mods/reference',
    'https://example.com/a_(b)',
    'C:\\Program Files\\App\\notes v2.txt',
    'C:/work/alpha/PLAN.md',
    'C:\\work\\beta',
  ])
})

test('links are grouped by answer, newest first, never repeated; tool results do not split an answer', () => {
  const links = answerLinks([
    { role: 'user', text: 'q1' },
    { role: 'assistant', text: 'voir C:\\a\\un.md et https://x.org/p' },
    { role: 'user', text: 'q2' },
    { role: 'assistant', text: 'je lis C:\\a\\deux.md' },
    { role: 'user', text: '', toolResults: [{}] },
    { role: 'assistant', text: 'donc https://x.org/p et c:/A/UN.md' },
  ])
  expect(links).toEqual([['C:\\a\\deux.md', 'https://x.org/p', 'c:/A/UN.md'], []])
})

test('only a folder or a document opens directly: anything else, or a stream name, is shown in Explorer', () => {
  const explorer = (p: string) => ({ file: 'explorer.exe', args: `/select,"${p}"` })
  for (const p of [
    'C:\\t\\a.chm', 'C:\\t\\a.msix', 'C:\\t\\a.appinstaller', 'C:\\t\\a.settingcontent-ms', 'C:\\t\\a.library-ms', 'C:\\t\\a.iso',
    'C:\\t\\a.xll', 'C:\\t\\a.diagcab', 'C:\\t\\a.sh', 'C:\\t\\a.jsx', 'C:\\t\\setup.exe', 'C:\\t\\go.bat', 'C:\\t\\x.CMD', 'C:\\t\\y.ps1',
    'C:\\t\\s.js', 'C:\\t\\p.py', 'C:\\t\\l.lnk', 'C:\\t\\a.exe::$DATA', 'C:\\t\\a.txt:x', 'C:\\t\\a.exe:x.pdf', 'C:\\t\\a.pdf.exe', 'C:\\t\\a.exe .', 'C:\\t\\LICENSE',
  ]) {
    expect(isDocument(p)).toBe(false)
    expect(openFile(p)).toEqual(explorer(p))
  }
  for (const p of ['C:\\t\\rapport.pdf', 'C:\\t\\a.pdf.', 'C:\\t\\lib.ts', 'C:\\t\\Notes.MD']) {
    expect(isDocument(p)).toBe(true)
    expect(openFile(p)).toEqual({ file: p })
  }
  for (const ext of DOCUMENT_EXT) expect(openFile(`C:/t/a.${ext}`)).toEqual({ file: `C:\\t\\a.${ext}` })
  // A folder (openLink's fs.stat says `dir`) opens directly, whatever its name.
  expect(openFile('C:/t/tools.exe', true)).toEqual({ file: 'C:\\t\\tools.exe' })
  // Handed over in variables: no character of a link is ever parsed by a shell.
  expect(launchEnv({ file: 'C:\\a & b.pdf' })).toEqual({ CLIDESK_FILE: 'C:\\a & b.pdf', CLIDESK_ARGS: '' })
})

test('a URL goes to the default browser as one encoded address: a quote in the link adds no option', () => {
  const [probe] = extractLinks('Voir `https://a.com/x" --gpu-launcher="calc.exe` ici.')
  expect(probe).toBe('https://a.com/x" --gpu-launcher="calc.exe')
  const env = launchEnv(openUrl(probe ?? ''))
  expect(env.CLIDESK_ARGS).toBe('')
  expect(env.CLIDESK_FILE).toBe('https://a.com/x%22%20--gpu-launcher=%22calc.exe')
  expect(env.CLIDESK_FILE).not.toContain('"')
  expect(env.CLIDESK_FILE).not.toContain(' ')
  expect(openUrl('https://a.b/c?d=1&e=2')).toEqual({ file: 'https://a.b/c?d=1&e=2' })
  expect(() => openUrl('https://exa mple.com/')).toThrow()
})

test('the resume command opens a new Windows Terminal tab in the session folder; New tab runs the same', () => {
  expect(resumeCommand('C:\\work\\beta', 'cli-b')).toBe('wt -w 0 nt -d "C:\\work\\beta" claude --resume cli-b')
  expect(claudeArgv('tab', 'C:\\work\\beta', { cli: 'cli-b' })?.join(' ')).toBe(resumeCommand('C:\\work\\beta', 'cli-b').replace(/"/g, ''))
})

// The launch menu: the exact argv of each
// choice, for a resume, a copy (fork) and a new session. `;` is Windows Terminal's command separator:
// it stands alone, after the whole `claude …` part (so `--fork-session` comes before it).
test('launch menu: six choices, the exact wt argv of each for resume, fork and new session', () => {
  expect(LAUNCH_CHOICES.map(c => c.label)).toEqual(['Split right', 'Split left', 'Split down', 'Split up', 'New tab', 'New window'])
  const D = 'C:\\work\\beta'
  const place: Record<string, { head: string[]; tail: string[] }> = {
    right: { head: ['-w', '0', 'sp', '-V'], tail: [] },
    left: { head: ['-w', '0', 'sp', '-V'], tail: [';', 'swap-pane', 'left'] },
    down: { head: ['-w', '0', 'sp', '-H'], tail: [] },
    up: { head: ['-w', '0', 'sp', '-H'], tail: [';', 'swap-pane', 'up'] },
    tab: { head: ['-w', '0', 'nt'], tail: [] },
    window: { head: ['-w', 'new', 'nt'], tail: [] },
  }
  expect(LAUNCH_CHOICES.map(c => c.value)).toEqual(Object.keys(place))
  for (const { value } of LAUNCH_CHOICES) {
    const p = place[value] ?? { head: [], tail: [] }
    expect(claudeArgv(value, D, { cli: 'cli-b' })).toEqual(['wt', ...p.head, '-d', D, 'claude', '--resume', 'cli-b', ...p.tail])
    expect(claudeArgv(value, D, { cli: 'cli-b', fork: true })).toEqual(['wt', ...p.head, '-d', D, 'claude', '--resume', 'cli-b', '--fork-session', ...p.tail])
    expect(claudeArgv(value, D)).toEqual(['wt', ...p.head, '-d', D, 'claude', ...p.tail])
  }
  expect(claudeArgv('left', D, { cli: 'x', fork: true })).toEqual(['wt', '-w', '0', 'sp', '-V', '-d', D, 'claude', '--resume', 'x', '--fork-session', ';', 'swap-pane', 'left'])
  // A folder holding « ; » (Windows Terminal would split there) or an unsafe session id: no argv, any choice.
  for (const { value } of LAUNCH_CHOICES) {
    expect(claudeArgv(value, 'C:\\a;b')).toBeUndefined()
    expect(claudeArgv(value, D, { cli: '-p', fork: true })).toBeUndefined()
  }
})

test('a group\'s folder = its newest session\'s by last activity; ✕ drops the group and every assignment to it', () => {
  const r = (cli: string, last: number, cwd: string) => ({ key: cli, title: cli, cwd, cli, last })
  expect(groupFolder([r('a', 1, 'C:\\a'), r('b', 3, 'C:\\b'), r('c', 2, 'C:\\c')])).toBe('C:\\b')
  expect(groupFolder([r('a', 1, 'C:\\a'), r('b', 3, '')])).toBeUndefined() // the newest has no folder
  expect(groupFolder([])).toBeUndefined()
  expect(deleteGroup({ names: ['G', 'H'], assign: { x: 'G', y: 'H', z: 'G' } }, 'G')).toEqual({ names: ['H'], assign: { y: 'H' } })
})

// ---------- The pane, through the engine ----------

// What a person sees at rest, one Text per line as `texts` lists them, none inside a Box drawn hidden
// (an action's label, shown only while the pointer is on it).
const visible = (e: unknown, out: string[]) => {
  if (typeof e === 'string' || !e) return
  const el = e as El
  if (el.type === 'Box' && el.props?.display === 'none') return
  if (el.type === 'Text') out.push(textOf(el))
  for (const c of el.children ?? []) visible(c, out)
}
const seen = (e: unknown) => {
  const out: string[] = []
  visible(e, out)
  return out.join('')
}
const all = async (ui: Finder) => {
  const out: string[] = []
  visible(await ui.find({ type: 'Box', key: 'root' }), out)
  return out.join('\n')
}
// A session block's title (line 1) and details (line 2), read through their keyed Boxes (the engine
// keeps no key on a Text): their text and props.
type El = { type: string; props: Record<string, unknown>; children: unknown[] }
type Finder = { find: (q: { type: string; key: string }) => Promise<{ text: string; props: Record<string, unknown>; children: unknown[] } | undefined> }
const textOf = (e: unknown): string => (typeof e === 'string' ? e : ((e as El).children ?? []).map(textOf).join(''))
const titleAt = async (ui: Finder, k: string) => {
  const el = ((await ui.find({ type: 'Box', key: `row:${k}` }))?.children[0] as El | undefined)?.children[1] as El | undefined
  return el ? { text: textOf(el), props: el.props } : undefined
}
const detAt = async (ui: Finder, k: string) => {
  const box = await ui.find({ type: 'Box', key: `det-box:${k}` })
  return box ? { text: box.text, props: (box.children[0] as El).props } : undefined
}
// The session blocks in drawing order, by row key (`cli:<id>`, `pid:<pid>`).
type Keyed = { key?: unknown; props: Record<string, unknown> }
const rowKeys = async (ui: Found) =>
  (await ui.findAll({ type: 'Box' })).map(b => String((b as Keyed).key)).filter(k => k.startsWith('row:')).map(k => k.slice(4))
// The Buttons drawn whose key starts so, in drawing order: their key and text.
const buttonsFrom = async (ui: Found, start: string) =>
  (await ui.findAll({ type: 'Button' })).map(b => ({ key: String((b as Keyed).key), text: b.text })).filter(b => b.key.startsWith(start))
// The « Move to… » strip's buttons (one strip at a time): `move:<session id>:<group>`.
const moveButtons = (ui: Found) => buttonsFrom(ui, 'move:')
// A launch menu's buttons (`id` = `cli:<session id>` a row's, `group:<name>` a group's) and its label,
// the first Text of its strip.
const menuButtons = (ui: Found, id: string) => buttonsFrom(ui, `menu:${id}:`)
const menuLabel = async (ui: Finder, id: string) => {
  const box = await ui.find({ type: 'Box', key: `menu-box:${id}` })
  return box ? textOf(box.children[0]) : undefined
}
// The six places as a launch menu draws them: nothing marked (no current place).
const PLACES = (id: string) => LAUNCH_CHOICES.map(x => ({ key: `menu:${id}:${x.value}`, text: `○ ${x.label}` }))

test('/panneau opens CliDesk, white, and again closes it', async ($, on) => {
  const { opened, backgrounds, clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const first = await $.command.run({ command: 'panneau', args: '' } as never)
  expect(opened).toEqual(['clidesk'])
  expect(backgrounds).toEqual([PAPER])
  expect(first.text).toBe('CliDesk opened.')
  await clock.settle()
  const second = await $.command.run({ command: 'panneau', args: '' } as never)
  expect(opened).toEqual([])
  expect(second.text).toBe('CliDesk closed.')
})

test('head: « CLIDESK (version) » orange, bold but the version, ⚙, memory, a grey rule; no resize hint, no tab', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  const t = await all(ui)
  // Desktop side: app 1500 + 700 MB, its engine 330 MB; terminal: 400 + 350 + 100 + 50 + 10 MB.
  expect(t.startsWith(`${TITLE_TEXT}\nRAM: Desktop 2.5, Terminal 0.9, Free 11.0 GB\n${rule()}\n▾ NO GROUP`)).toBe(true)
  expect(t).not.toMatch(/drag|resize|↔/)
  const title = await exact(ui, `CLIDESK (${VERSION})`)
  expect(title?.props.color).toBe(PALETTES.white.TITLE) // orange
  expect(title?.props.weight).toBeUndefined() // the version is not bold
  expect((await exact(ui, 'CLIDESK'))?.props.weight).toBe('bold')
  expect((await exact(ui, rule()))?.props.color).toBe(PALETTES.white.MUTE)
  // Two blank columns on each side: nothing touches the border.
  const root = await ui.find({ type: 'Box', key: 'root' })
  expect([root?.props.paddingLeft, root?.props.paddingRight, root?.props.width]).toEqual([2, 2, 90])
  // No tab: no tab button, no hotkey, no « Sessions / Links / Files » row; the sections follow the memory line.
  const buttons = await ui.findAll({ type: 'Button' })
  expect(buttons.filter(b => String(b.key).startsWith('tab:') || b.props.hotkey !== undefined)).toEqual([])
  expect(t).not.toMatch(/^(Sessions|Links|Files)$/m)
  expect(t).toMatch(/^CLIDESK \([^)]*\)\nCLIDESK\n⚙\nRAM: [^\n]*\n─+\n▾ NO GROUP\n/) // no Desktop nor Terminal heading
  expect(t).not.toMatch(/Ouvertes|Open now|Sans groupe|Fermer|Copier|Ouvrir|Mo\b|Go\b/) // English only, no « open now » block
})

test('Sessions: the open terminal sessions by group, no Desktop or Terminal heading, each count = the sessions drawn; no Desktop app file read', async ($, on) => {
  const { clock, reads } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  const t = await all(ui)
  // Open in the default PC: cli-1 (memory row 5151), and self-id, cli-x, cli-z (memory rows, no history
  // yet); local_b's engine (pid 4242) is Desktop-hosted: left to the Desktop app. No process: the rest.
  expect(t).toContain('▾ NO GROUP\n(4)\n+\n○\nharbor plan 7') // « No group » starts open
  for (const gone of ['▾ Desktop', '▾ Terminal', '+ group', 'Move', 'Beta live', 'Alpha plan', 'essai', '“bonjour”', 'headless', 'Gamma', 'Delta', 'epsilon', 'Desktop groups unavailable']) expect([gone, t.includes(gone)]).toEqual([gone, false])
  const keys = (await ui.findAll({ type: 'Button' })).map(b => String(b.key))
  expect(keys.filter(k => /^(fold:top:desktop|fold:top:terminal|fold:d:|sort$|add-group$)/.test(k))).toEqual([])
  expect(reads.filter(r => r.path.includes('Claude-Data'))).toEqual([]) // no Desktop app file read
  // The count at the right end of the fold row, out of the name's button.
  expect((await ui.find({ type: 'Button', key: 'fold:c:No group' }))?.text).toBe('▾ NO GROUP')
  expect((await ui.find({ type: 'Box', key: 'fh:c:No group' }))?.props.justifyContent).toBe('space-between')
  expect(seen(await ui.find({ type: 'Box', key: 'fr:c:No group' }))).toBe('(4)+')
  // A group is the top level: no indent; its sessions one step in.
  expect((await ui.find({ type: 'Box', key: 'fh:c:No group' }))?.props.paddingLeft).toBe(0)
  expect((await ui.find({ type: 'Box', key: 'row:cli:cli-1' }))?.props.paddingLeft).toBe(2)
  expect(await ui.find({ type: 'Button', key: 'open:cli:cli-a' })).toBeUndefined() // no process
  expect(await ui.find({ type: 'Button', key: 'open:cli:old' })).toBeUndefined() // past 30 days
  // ↗ without brackets (an arrow, no word).
  expect((await ui.find({ type: 'Button', key: 'open:cli:cli-1' }))?.props.plain).toBe(true)
  expect((await ui.find({ type: 'Button', key: 'open:cli:cli-1' }))?.text).toBe('↗ ') // the glyph and a space: its press area
})

test('a folded or unfolded section is remembered for every session (store « view »)', async ($, on) => {
  const w = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, w.clock)
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:No group' })
  await w.clock.settle()
  expect(w.store.get('view')).toEqual({ open: { 'c:No group': false } })
})

test('a saved fold is read at the first refresh; an old Help fold key brings no Help back', async ($, on) => {
  const w = world(on, pc())
  w.store.set('view', { open: { 'c:No group': false, 'top:help': true, junk: 3 } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  const t = await all(ui)
  expect(t).not.toContain(HELP[0] as string)
  expect(t).not.toMatch(/Help/)
  expect(t).toContain('▸ NO GROUP')
  expect(t).not.toContain('harbor plan 7')
})

test('↗ on a session: the launch menu at once, no question; ↗ again hides it; a pick opens a copy there (a listed row and one from its memory row)', async ($, on) => {
  const vfs = pc()
  // cli-x runs (pid 7373) and its history is past 30 days: no listed row, one from its memory row.
  vfs.set(`${HOME}/projects/C--work-x/cli-x.jsonl`, { text: jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] }), mtime: NOW - 60 * DAY })
  const { runs, toasts, clock } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const wt = () => runs.filter(r => r.argv[0] === 'wt').map(r => r.argv)
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' }) // open (memory row 5151): no warning first
  expect(wt()).toEqual([]) // nothing launched on the press
  expect(await ui.find({ type: 'Text', text: /already open|Two windows/ })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'anyway:cli:cli-1' })).toBeUndefined()
  const menu = () => menuButtons(ui, 'cli:cli-1')
  expect(await menu()).toEqual(PLACES('cli:cli-1'))
  expect(await menuLabel(ui, 'cli:cli-1')).toBe('Open a copy in…')
  expect((await ui.find({ type: 'Box', key: 'menu-box:cli:cli-1' }))?.props.backgroundColor).toBe(FIELD)
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(await menu()).toEqual([]) // a second press closes it
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  await $.ui.press({ plugin: PLUGIN, key: 'menu:cli:cli-1:left' })
  expect(wt()).toEqual([['wt', '-w', '0', 'sp', '-V', '-d', 'C:\\work\\harbor', 'claude', '--resume', 'cli-1', '--fork-session', ';', 'swap-pane', 'left']])
  expect(toasts.at(-1)).toBe('A copy of the session opened: Split left.')
  expect(await menu()).toEqual([]) // a pick closes it
  // A session from its memory row: the same, a copy, in the folder of its pid file.
  expect((await titleAt(ui, 'cli:cli-x'))?.text).toBe('Titre IA de x')
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-x' })
  await $.ui.press({ plugin: PLUGIN, key: 'menu:cli:cli-x:tab' })
  expect(wt().at(-1)).toEqual(['wt', '-w', '0', 'nt', '-d', 'C:\\work\\x', 'claude', '--resume', 'cli-x', '--fork-session'])
  expect(wt().length).toBe(2)
})

test('a launch place opens by a click: six buttons, two per line, nothing marked; the copy opens there with its argv and toast, the menu gone; a group\'s « + » the same', async ($, on) => {
  const { runs, toasts, clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const wt = () => runs.filter(r => r.argv[0] === 'wt').map(r => r.argv)
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual(PLACES('cli:cli-1'))
  expect((await ui.find({ type: 'Button', key: 'menu:cli:cli-1:right' }))?.props.plain).toBe(true)
  // The settings page's columns: two places a line, each 20 wide, 4 apart.
  const line = await ui.find({ type: 'Box', key: 'menu-line:cli:cli-1:0' })
  expect([line?.props.flexDirection, line?.props.columnGap, seen(line)]).toEqual(['row', 4, '○ Split right○ Split left'])
  expect((await ui.find({ type: 'Box', key: 'cell:menu:cli:cli-1:left' }))?.props.width).toBe(20)
  await $.ui.press({ plugin: PLUGIN, key: 'menu:cli:cli-1:right' })
  expect(wt()).toEqual([['wt', '-w', '0', 'sp', '-V', '-d', 'C:\\work\\harbor', 'claude', '--resume', 'cli-1', '--fork-session']])
  expect(toasts.at(-1)).toBe('A copy of the session opened: Split right.')
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual([])
  expect(await ui.find({ type: 'Box', key: 'menu-box:cli:cli-1' })).toBeUndefined()
  // A group's « + »: a new session, no resume, in its newest session's folder.
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  expect(await menuButtons(ui, 'group:No group')).toEqual(PLACES('group:No group'))
  expect(await menuLabel(ui, 'group:No group')).toBe('New session in…')
  await $.ui.press({ plugin: PLUGIN, key: 'menu:group:No group:window' })
  expect(wt().at(-1)).toEqual(['wt', '-w', 'new', 'nt', '-d', 'C:\\work\\harbor', 'claude'])
  expect(toasts.at(-1)).toBe('New session started: New window.')
  expect(await menuButtons(ui, 'group:No group')).toEqual([])
})

// Windows Terminal splits its command line on a « ; » inside any argument: a folder or a session id
// holding one would start what follows it. Such a launch runs nothing and says why.
const SEMI = 'C:\\work\\x;calc'

test('↗ on a session whose folder holds « ; » is refused: nothing runs, the toast says why', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-x-calc/semi.jsonl`, { text: jsonl({ id: 'semi', cwd: SEMI, entry: 'cli', title: 'semi folder' }), mtime: NOW - 60_000 })
  const w = world(on, vfs)
  running(w, vfs, 3232, 'semi')
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:semi' })
  expect(await menuButtons(ui, 'cli:semi')).toEqual(PLACES('cli:semi')) // the menu as always
  await $.ui.press({ plugin: PLUGIN, key: 'menu:cli:semi:left' })
  expect(w.runs.filter(r => r.argv[0] === 'wt')).toEqual([])
  expect(w.toasts.at(-1)).toBe('Cannot open: the folder name holds « ; ».')
})

test('a group\'s « + » in a folder holding « ; » is refused, with a default launch choice too: nothing runs, the toast says why', async ($, on) => {
  const vfs = pc()
  // « No group »'s newest session (closed: not drawn, still its « + » folder).
  vfs.set(`${HOME}/projects/C--work-x-calc/semi.jsonl`, { text: jsonl({ id: 'semi', cwd: SEMI, entry: 'cli', title: 'semi folder' }), mtime: NOW - 60_000 })
  const w = world(on, vfs)
  w.store.set('settings', { launch: 'tab' }) // « Always new tab »: no menu
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await ui.find({ type: 'Button', key: 'plus:No group' })).toBeDefined()
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  expect(w.runs.filter(r => r.argv[0] === 'wt')).toEqual([])
  expect(w.toasts.at(-1)).toBe('Cannot open: the folder name holds « ; ».')
})

test('↗ on a session whose id is not letters, digits and hyphens is refused: nothing runs, the toast says why', async ($, on) => {
  const vfs = pc()
  // A leading « - » (read as a flag) and a « ; »: no real session id (a UUID) has either.
  vfs.set(`${HOME}/projects/C--work-harbor/-p.jsonl`, { text: jsonl({ id: '-p', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'dash id' }), mtime: NOW - 60_000 })
  vfs.set(`${HOME}/projects/C--work-harbor/a;calc.jsonl`, { text: jsonl({ id: 'a;calc', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'semi id' }), mtime: NOW - 60_000 })
  const w = world(on, vfs)
  running(w, vfs, 3232, '-p')
  running(w, vfs, 3233, 'a;calc')
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  for (const id of ['-p', 'a;calc']) {
    await $.ui.press({ plugin: PLUGIN, key: `open:cli:${id}` })
    expect(await menuButtons(ui, `cli:${id}`)).toEqual(PLACES(`cli:${id}`))
    await $.ui.press({ plugin: PLUGIN, key: `menu:cli:${id}:right` })
  }
  expect(w.runs.filter(r => r.argv[0] === 'wt')).toEqual([])
  expect(w.toasts.filter(t => t === 'Cannot open: the session id is not valid.').length).toBe(2)
  expect(w.toasts.at(-1)).toBe('Cannot open: the session id is not valid.')
})

test('launch errors keep their words: Windows Terminal answering an error code, or not found', async ($, on) => {
  const w = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, w.clock)
  w.sys.wt = 'fail'
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  await $.ui.press({ plugin: PLUGIN, key: 'menu:cli:cli-1:tab' })
  expect(w.toasts.at(-1)).toBe('Could not open (Windows Terminal answered 2).')
  w.sys.wt = 'missing'
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  await $.ui.press({ plugin: PLUGIN, key: 'menu:group:No group:tab' })
  expect(w.toasts.at(-1)).toBe('Could not open: Windows Terminal (wt) not found.')
})

test('one launch menu at a time: ↗ on another row moves it there', async ($, on) => {
  const vfs = pc()
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-2')
  const { clock } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-2' })
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(await menuButtons(ui, 'cli:cli-2')).toEqual([])
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual(PLACES('cli:cli-1'))
})

test('this very session: marked ✓, only ✎ 🗉 ≡ 🗀 (no ↗, no ✕); « this session » under it', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-alpha/self-id.jsonl`, { text: jsonl({ id: 'self-id', cwd: 'C:\\work\\alpha', entry: 'cli', title: 'Moi-même' }), mtime: NOW })
  const { clock } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  expect(await all(ui)).toMatch(new RegExp(`✓\\nMoi-même\\n✎\\n🗉\\n≡\\n🗀\\n350 MB · ${whenText(NOW, NOW)} · this session`))
  expect((await exact(ui, '✓'))?.props.color).toBe('#4792e6')
  expect(await ui.find({ type: 'Button', key: 'rename:cli:self-id' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'kill:pid:6262' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'open:cli:self-id' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'copy:cli:self-id' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'open:cli:cli-1' })).toBeDefined()
})

test('open sessions: ● green while working, ○ grey at rest; working first; those with no row of their own in « No group »', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const t = await all(ui)
  expect(t).toContain('▾ NO GROUP\n(4)') // harbor, then zeta, moi, nom-du-fichier: no history row
  expect(t).toMatch(/●\nNew session\n✎\n🗉\n🗀\nzeta/) // busy
  expect(t).toMatch(/○\nharbor plan 7/) // idle
  expect(t.indexOf('harbor plan 7')).toBeLessThan(t.indexOf('zeta ·')) // the group's own rows, then the merged ones
  expect(t.indexOf('zeta ·')).toBeLessThan(t.indexOf('alpha ·')) // working first
  expect((await exact(ui, '●'))?.props.color).toBe('#1a7f37')
  expect((await exact(ui, '○'))?.props.color).toBe('#59636e')
})

test('a session keeps its place while the pane is open: one turning working moves nothing, a new one goes last; the pane opened again sorts afresh', async ($, on) => {
  const vfs = pc()
  const EXE = 'C:\\Users\\me\\.local\\bin\\claude.exe'
  const pid = (n: number, sessionId: string, cwd: string, status?: string) =>
    vfs.set(`${HOME}/sessions/${n}.json`, { text: JSON.stringify({ pid: n, sessionId, cwd, ...(status ? { status } : {}), statusUpdatedAt: NOW, entrypoint: 'cli' }), mtime: NOW })
  pid(3232, 'cli-2', 'C:\\work\\essai', 'idle') // essai runs too, at rest
  const w = world(on, vfs)
  w.sys.probe = { ...PROBE, procs: [...PROBE.procs, { pid: 3232, ws: 200 * MB, path: EXE }] }
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  // Sorted once both reads answered: at rest, the warmest cache first; with no history, working first, then the largest.
  expect(await rowKeys(ui)).toEqual(['cli:cli-1', 'cli:cli-2', 'pid:8585', 'pid:6262', 'pid:7373'])
  // essai and x turn working, a new session (no history yet, working) starts: no row moves, the new one goes last.
  pid(3232, 'cli-2', 'C:\\work\\essai', 'busy')
  pid(7373, 'cli-x', 'C:\\work\\x', 'busy')
  pid(3434, 'cli-new', 'C:\\work\\neuf', 'busy')
  w.sys.probe = { ...PROBE, procs: [...PROBE.procs, { pid: 3232, ws: 200 * MB, path: EXE }, { pid: 3434, ws: 500 * MB, path: EXE }] }
  await w.clock.advance(31_000) // the memory is read again
  await w.clock.settle()
  expect(await rowKeys(ui)).toEqual(['cli:cli-1', 'cli:cli-2', 'pid:8585', 'pid:6262', 'pid:7373', 'pid:3434'])
  // Closed and opened again: sorted afresh (working first, then the largest).
  expect((await $.command.run({ command: 'clidesk', args: '' } as never)).text).toBe('CliDesk opened.')
  expect((await $.command.run({ command: 'clidesk', args: '' } as never)).text).toBe('CliDesk closed.')
  expect((await $.command.run({ command: 'clidesk', args: '' } as never)).text).toBe('CliDesk opened.')
  await w.clock.settle()
  await w.clock.settle()
  expect(await rowKeys(ui)).toEqual(['cli:cli-2', 'cli:cli-1', 'pid:3434', 'pid:7373', 'pid:8585', 'pid:6262'])
})

// White pane: on white, the terminal's own (light) text colour would vanish, so
// every Text names one of the dark colours and none is dim; but the input fields, « Move to… » and the
// launch menu sit on the theme's inverse strip, where a Text names no colour: the terminal's own stands
// out there, a dark one would vanish on the black strip of a dark theme. Covers the head, both
// questions, a new group field, « Move to… », the launch menus, Links and Files.
const PALETTE = ['#1f2328', '#59636e', '#4792e6', '#c2410c', '#1a7f37', '#9a6700', '#0969da', '#cf222e']
// Every Text of the pane in drawing order, and whether it sits on the inverse strip (a Box of
// background FIELD).
const paneTexts = async (ui: Finder) => {
  const out: { text: string; color: unknown; dim: boolean; strip: boolean }[] = []
  const walk = (e: unknown, onStrip: boolean) => {
    if (typeof e === 'string' || !e) return
    const el = e as El
    const strip = onStrip || (el.type === 'Box' && el.props?.backgroundColor === FIELD)
    if (el.type === 'Text') out.push({ text: textOf(el), color: el.props?.color, dim: el.props?.dimColor === true, strip })
    for (const c of el.children ?? []) walk(c, strip)
  }
  walk(await ui.find({ type: 'Box', key: 'root' }), false)
  return out
}
const allDark = async (ui: Found & Finder) => {
  const ts = await paneTexts(ui)
  for (const t of ts) {
    expect({ text: t.text, strip: t.strip, color: t.strip ? t.color === undefined : PALETTE.includes(String(t.color)), dim: t.dim }).toEqual({ text: t.text, strip: t.strip, color: true, dim: false })
  }
  expect(ts.length).toBe((await ui.findAll({ type: 'Text' })).length) // every Text of the pane walked
}

test('white pane: every text dark, none dim, but on the inverse strip (input fields, « Move to… », the launch menu) where a text names no colour', async ($, on) => {
  const { ui, clock } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' }) // « Move to… »
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-1: new' }) // and its « New group » field
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' }) // a session's launch menu
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' }) // the « Close? » question
  await $.ui.press({ plugin: PLUGIN, key: 'rename:cli:cli-1' }) // the name field
  await clock.settle()
  expect((await ui.find({ type: 'Box', key: 'name-box:cli:cli-1' }))?.props.backgroundColor).toBe(FIELD)
  expect((await ui.find({ type: 'Box', key: 'menu-box:cli:cli-1' }))?.props.backgroundColor).toBe(FIELD)
  expect((await ui.find({ type: 'Box', key: 'move-box:cli-1' }))?.props.backgroundColor).toBe(FIELD)
  expect((await ui.find({ type: 'Box', key: 'new-group-box' }))?.props.backgroundColor).toBe(FIELD)
  expect(await ui.find({ type: 'Text', text: /Close “harbor plan 7”/ })).toBeDefined()
  await allDark(ui)
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' }) // a group's launch menu (it replaces the session's)
  expect((await ui.find({ type: 'Box', key: 'menu-box:group:No group' }))?.props.backgroundColor).toBe(FIELD)
  await allDark(ui)
  expect(INK).toBe('#1f2328')
})

test('white pane: a session\'s links and files are dark too, every git letter included', async ($, on) => {
  const { ui, clock, sys } = await memTab($, on, chatPc())
  sys.git = { top: 'C:/work/harbor', prefix: '', status: ' M a.md\0?? b.md\0 D c.md\0R  d.md\0e.md\0UU f.md\0' }
  await unfold($, clock, 'cli:cli-1')
  await $.ui.press({ plugin: PLUGIN, key: 'older-links' })
  await clock.settle()
  expect((await linkButtons(ui)).length).toBe(5)
  expect(await all(ui)).toMatch(/▾ Files \(5\)\n\(root\) \(5\)\nOpen folder\nM\na\.md\n↗\nA\nb\.md\n↗\nD\nc\.md\ndeleted\nR\nd\.md\n↗\nU\nf\.md/)
  await allDark(ui)
})

test('the user guide: never in the list; on the settings page, every paragraph a bullet, a blank line between two', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  const t = await all(ui)
  expect(t).not.toMatch(/Help|USER GUIDE/)
  for (const h of HELP) expect([h, t.includes(h)]).toEqual([h, false])
  expect(await ui.find({ type: 'Button', key: 'fold:top:help' })).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  const u = await all(ui)
  expect(u).toMatch(/\nUSER GUIDE\nCliDesk lists the open terminal sessions only \(the Desktop app shows its own\)\.\nNotes\n•\s*\nOnly open sessions/)
  for (const h of HELP) expect(u).toContain(h)
  expect(HELP_GUIDE.map(g => g.heading)).toEqual([undefined, 'Notes', 'Per session', 'Groups'])
  // Each section's paragraphs: a bullet with a hanging indent, one blank line above each.
  const para = await ui.find({ type: 'Box', key: 'guide:2:0' })
  expect([para?.props.marginTop, para?.props.flexDirection, textOf(para?.children[0])]).toEqual([1, 'row', '• '])
  expect(textOf((await ui.find({ type: 'Box', key: 'guide:0:0' }))?.children[0])).not.toBe('• ') // the opening line: no bullet
  const joined = HELP.join('\n')
  expect(joined).toContain(FONT_HELP)
  expect(FONT_HELP).toMatch(/Ctrl\+, in Windows Terminal[^]*your profile › Appearance/)
  expect(joined).toMatch(/○ waiting \(open, not working\)/) // « resting » was read as a closed session
  expect(joined).not.toMatch(/resting/)
  expect(joined).toMatch(/\/rename/) // ✎ is CliDesk's name; Claude's own /rename renames it there
  expect(joined).toMatch(/at most 45% of the terminal's width/)
  expect(joined).toMatch(/\+ on a group starts a NEW, empty session[^]*↗ continues an existing conversation/)
  expect(joined).toMatch(/^⚙ \(top right\)/m)
  expect(u.indexOf('\nUSER GUIDE\n')).toBeGreaterThan(u.indexOf('RAM line')) // after the settings
})

// ---------- The button above the prompt ----------

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} }

test('the button « ▤ CliDesk · n » above the prompt: a press opens the pane, another closes it', async ($, on) => {
  const vfs = pc()
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-2')
  const { opened, clock } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: BAND })
  await clock.settle()
  await clock.settle()
  // tasklist: 4242 (a Desktop-hosted engine: not counted) and 3131 (cli-2): one open terminal session.
  const button = () => ui.find({ type: 'Button', key: 'open-pane' })
  expect((await button())?.text).toBe('▤ CliDesk · 1')
  expect((await button())?.props.variant).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'open-pane' })
  await clock.settle()
  expect(opened).toEqual(['clidesk'])
  expect((await button())?.props.variant).toBe('primary') // marked while the pane is open
  await $.ui.press({ plugin: PLUGIN, key: 'open-pane' })
  await clock.settle()
  expect(opened).toEqual([])
  expect((await button())?.props.variant).toBeUndefined()
})

test('the button steps aside for a survey, and on Desktop', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const survey = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: { ...BAND, hasSurvey: true } })
  await clock.settle()
  expect(await survey.find({ type: 'Button', key: 'open-pane' })).toBeUndefined()
  const desk = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: BAND })
  await clock.settle()
  expect(await desk.find({ type: 'Button', key: 'open-pane' })).toBeUndefined()
  expect(buttonText()).toBe('▤ CliDesk')
  expect(buttonText(9)).toBe('▤ CliDesk · 9')
})

// ---------- Terminal groups ----------

test('🗀 files a session: « Move to… » lists the groups, No group and « + New group… »; a new group takes the session', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['G'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  expect(await ui.find({ type: 'Button', key: 'sort' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'add-group' })).toBeUndefined()
  expect(await moveButtons(ui)).toEqual([]) // none until 🗀 is pressed
  const file = () => ui.find({ type: 'Button', key: 'file:cli:cli-1' })
  expect([(await file())?.text, (await file())?.props.label, (await file())?.props.dimColor]).toEqual(['🗀 ', 'Move to a group', true])
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(textOf((await ui.find({ type: 'Box', key: 'move-box:cli-1' }))?.children[0])).toBe('Move to…')
  expect((await moveButtons(ui)).map(b => b.text)).toEqual(['○ G', '◉ No group', '+ New group…'])
  expect((await file())?.props.dimColor).toBe(false) // dark while its strip is open
  // « + New group… »: a name field; the group is made and the session filed in it, the strip closes.
  await tap($, clock, 'move:cli-1: new')
  expect((await fieldAt(ui, 'new-group'))?.props.label).toBe('New group')
  await typeIn($, ui, 'new-group', ' HARBOR DOCS ')
  expect(store.get('groups')).toEqual({ names: ['G', 'HARBOR DOCS'], assign: { 'cli-1': 'HARBOR DOCS' } })
  expect(await moveButtons(ui)).toEqual([])
  expect(await fieldAt(ui, 'new-group')).toBeUndefined()
  // Open: its group is drawn, counting it, folded until pressed.
  expect(await all(ui)).toContain('▸ HARBOR DOCS\n(1)\n+')
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:HARBOR DOCS' })
  expect((await titleAt(ui, 'cli:cli-1'))?.text).toBe('harbor plan 7')
  // A pick files it in a group that exists; a second 🗀 closes the strip with no change.
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-1:G' })
  expect(store.get('groups')).toEqual({ names: ['G', 'HARBOR DOCS'], assign: { 'cli-1': 'G' } })
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:G' })
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(await moveButtons(ui)).toEqual([])
  // A session with no history yet is filed by its session id too.
  await $.ui.press({ plugin: PLUGIN, key: 'file:pid:7373' })
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-x:G' })
  expect(store.get('groups')).toEqual({ names: ['G', 'HARBOR DOCS'], assign: { 'cli-1': 'G', 'cli-x': 'G' } })
  expect(await all(ui)).toContain('▾ G\n(2)')
})

test('« Move to… » files a session by a click on a group: the groups read again first, the strip gone', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['G', 'H'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  // One button a line, in the settings page's look: ◉ the stored group, ○ the others.
  expect((await ui.find({ type: 'Box', key: 'move-box:cli-1' }))?.props.flexDirection).toBe('column')
  expect(await moveButtons(ui)).toEqual([
    { key: 'move:cli-1:G', text: '○ G' },
    { key: 'move:cli-1:H', text: '○ H' },
    { key: 'move:cli-1:No group', text: '◉ No group' },
    { key: 'move:cli-1: new', text: '+ New group…' },
  ])
  expect((await ui.find({ type: 'Button', key: 'move:cli-1:G' }))?.props.plain).toBe(true)
  store.set('groups', { names: ['G', 'H'], assign: { 'cli-x': 'H' } }) // another pane, after this one's last read
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-1:G' })
  expect(store.get('groups')).toEqual({ names: ['G', 'H'], assign: { 'cli-x': 'H', 'cli-1': 'G' } })
  expect(await moveButtons(ui)).toEqual([])
  expect(await ui.find({ type: 'Box', key: 'move-box:cli-1' })).toBeUndefined()
})

test('Move keeps a filing saved meanwhile in another pane', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['G', 'H'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  store.set('groups', { names: ['G', 'H'], assign: { 'cli-x': 'H' } }) // another pane, after this one's last read

  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-1:G' })

  expect(store.get('groups')).toEqual({ names: ['G', 'H'], assign: { 'cli-x': 'H', 'cli-1': 'G' } })
})

test('+ New group keeps a group made meanwhile in another pane', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['G'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await tap($, clock, 'move:cli-1: new')
  store.set('groups', { names: ['G', 'Other'], assign: { 'cli-x': 'Other' } }) // another pane, while the name is typed

  await typeIn($, ui, 'new-group', 'New')

  expect(store.get('groups')).toEqual({ names: ['G', 'Other', 'New'], assign: { 'cli-x': 'Other', 'cli-1': 'New' } })
})

test('« Move to… » shows the stored group each time it opens (◉, the others ○): after a pick, and after a filing saved in another pane', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['G', 'H'], assign: { 'cli-1': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const marked = async () => (await moveButtons(ui)).filter(b => b.text.startsWith('◉')).map(b => b.key)
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:G' })
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:H' })
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(await marked()).toEqual(['move:cli-1:G'])
  await $.ui.press({ plugin: PLUGIN, key: 'move:cli-1:H' })
  expect(store.get('groups')).toEqual({ names: ['G', 'H'], assign: { 'cli-1': 'H' } })
  // Opened again: on H.
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(await marked()).toEqual(['move:cli-1:H'])
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' }) // closed with no pick
  // Another pane files it back into G; read again within 60 s: the strip opens on G.
  store.set('groups', { names: ['G', 'H'], assign: { 'cli-1': 'G' } })
  await clock.advance(61_000)
  await clock.settle()
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(await marked()).toEqual(['move:cli-1:G'])
})

test('« Move to… » for a session filed in a group no longer listed: ◉ on « No group », where it is drawn', async ($, on) => {
  const { store, clock } = world(on, pc())
  // A stored assignment to a group gone from the list (readGroups drops it; the strip's own check too).
  store.set('groups', { names: ['G'], assign: { 'cli-1': 'Gone' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect(await moveButtons(ui)).toEqual([
    { key: 'move:cli-1:G', text: '○ G' },
    { key: 'move:cli-1:No group', text: '◉ No group' },
    { key: 'move:cli-1: new', text: '+ New group…' },
  ])
})

test('✕ Delete group keeps a move saved meanwhile in another pane', async ($, on) => {
  const { store, clock } = world(on, pc())
  store.set('groups', { names: ['Empty', 'Keep'], assign: { 'old-x': 'Empty', 'cli-1': 'Keep' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  store.set('groups', { names: ['Empty', 'Keep'], assign: { 'old-x': 'Empty', 'cli-1': 'Keep', 'cli-x': 'Keep' } }) // another pane

  await $.ui.press({ plugin: PLUGIN, key: 'delgroup:Empty' })

  expect(store.get('groups')).toEqual({ names: ['Keep'], assign: { 'cli-1': 'Keep', 'cli-x': 'Keep' } })
})

// ---------- Group actions ----------

const LONG_GROUP = 'Un groupe au nom vraiment très long pour la largeur du panneau'

test('« + » only on terminal groups listing a session whose newest has a folder; ✕ instead on an empty user group; fits 52 columns', async ($, on) => {
  const vfs = pc()
  const put = (id: string, cwd: string, title: string, ago: number) => vfs.set(`${HOME}/projects/C--work-g/${id}.jsonl`, { text: jsonl({ id, cwd, entry: 'cli', title }), mtime: NOW - ago })
  put('g1', 'C:\\work\\g1', 'g one', 3 * 3600_000)
  put('g2', 'C:\\work\\g2', 'g two', 3600_000) // the group's newest
  put('nocwd', '', 'sans dossier', 1800_000) // no folder read
  put('fresh', 'C:\\work\\fresh', 'fresh one', 1800_000) // « No group »'s newest, closed: not drawn, still its « + » folder
  // g2 and nocwd run now (live pid files): their groups hold an open session, so they are drawn; g1
  // has no process: not drawn, not counted.
  vfs.set(`${HOME}/sessions/7101.json`, { text: JSON.stringify({ pid: 7101, sessionId: 'g2', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  vfs.set(`${HOME}/sessions/7102.json`, { text: JSON.stringify({ pid: 7102, sessionId: 'nocwd', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","7101","Console","1","100 K"\r\n"claude.exe","7102","Console","1","100 K"\r\n'
  w.store.set('groups', { names: [LONG_GROUP, 'Sans dossier', 'Vide'], assign: { g1: LONG_GROUP, g2: LONG_GROUP, nocwd: 'Sans dossier', gone: 'Vide' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', props: { ...PANE, bodyColumns: 52 }, requestId: PLUGIN })
  for (let i = 0; i < 3; i++) await w.clock.settle()
  const keys = async (start: string) => (await ui.findAll({ type: 'Button' })).map(b => String(b.key)).filter(k => k.startsWith(start)).sort()
  // Not where the newest session has no folder.
  expect(await keys('plus:')).toEqual(['plus:No group', `plus:${LONG_GROUP}`])
  expect(await keys('delgroup:')).toEqual(['delgroup:Vide']) // never both, never on « No group »
  expect((await ui.find({ type: 'Button', key: 'plus:No group' }))?.props.label).toBe('New session')
  expect((await ui.find({ type: 'Button', key: 'delgroup:Vide' }))?.props.label).toBe('Delete group')
  expect((await exact(ui, '✕'))?.props.color).toBe('#cf222e')
  // The name is clipped so the count and « + » keep their room: name + 2 + count + 2 + 1 ≤ 48.
  const name = (await ui.find({ type: 'Button', key: `fold:c:${LONG_GROUP}` }))?.text ?? ''
  expect(name).toMatch(/…$/)
  expect(name.length + 2 + '(1)'.length + 2 + 2).toBeLessThanOrEqual(48) // a group is the top level: no indent; « + » and its space
  expect(seen(await ui.find({ type: 'Box', key: `fr:c:${LONG_GROUP}` }))).toBe('(1)+')
  expect(await ui.find({ type: 'Button', key: 'fold:c:Sans dossier' })).toBeDefined() // open, no folder: neither + nor ✕
  // « + »: the menu, then a new Claude (no resume) in the newest session's folder.
  const wt = () => w.runs.filter(r => r.argv[0] === 'wt').map(r => r.argv)
  await $.ui.press({ plugin: PLUGIN, key: `plus:${LONG_GROUP}` })
  expect(wt()).toEqual([])
  expect(await menuLabel(ui, `group:${LONG_GROUP}`)).toBe('New session in…')
  await $.ui.press({ plugin: PLUGIN, key: `menu:group:${LONG_GROUP}:tab` })
  expect(wt().at(-1)).toEqual(['wt', '-w', '0', 'nt', '-d', 'C:\\work\\g2', 'claude'])
  expect(w.toasts.at(-1)).toBe('New session started: New tab.')
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  expect(await menuButtons(ui, 'group:No group')).toEqual([]) // a second press closes it
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  await $.ui.press({ plugin: PLUGIN, key: 'menu:group:No group:down' })
  expect(wt().at(-1)).toEqual(['wt', '-w', '0', 'sp', '-H', '-d', 'C:\\work\\fresh', 'claude'])
  expect(wt().length).toBe(2)
  // « Move to… » at this width: a group name too long for its line is clipped there; a click files the
  // whole name.
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:Sans dossier' })
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:nocwd' })
  const long = (await ui.find({ type: 'Button', key: `move:nocwd:${LONG_GROUP}` }))?.text ?? ''
  expect(long).toMatch(/^○ .+…$/)
  expect(4 + long.length).toBeLessThanOrEqual(48) // the strip one step under its row (indent 4)
  await $.ui.press({ plugin: PLUGIN, key: `move:nocwd:${LONG_GROUP}` })
  expect(w.store.get('groups')).toEqual({ names: [LONG_GROUP, 'Sans dossier', 'Vide'], assign: { g1: LONG_GROUP, g2: LONG_GROUP, nocwd: LONG_GROUP, gone: 'Vide' } })
})

test('✕ on an empty user group deletes it at once: its name and every assignment to it leave the store', async ($, on) => {
  const w = world(on, pc())
  w.store.set('groups', { names: ['G', 'H'], assign: { 'old-x': 'G', 'cli-1': 'H' } }) // old-x: not listed (older, or gone)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  expect(await all(ui)).toContain('▸ G\n(0)\n✕')
  expect(await ui.find({ type: 'Button', key: 'delgroup:H' })).toBeUndefined() // H lists cli-1
  await $.ui.press({ plugin: PLUGIN, key: 'delgroup:G' })
  expect(w.store.get('groups')).toEqual({ names: ['H'], assign: { 'cli-1': 'H' } })
  expect(await ui.find({ type: 'Button', key: 'fold:c:G' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'fold:c:H' })).toBeDefined()
})

test('a session named in CliDesk stays listed even with no title and no request', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-vide/vide.jsonl`, { text: jsonl({ id: 'vide', cwd: 'C:\\work\\vide', entry: 'cli', prompt: null }), mtime: NOW - 60_000 })
  vfs.set(`${HOME}/projects/C--work-vide/vide2.jsonl`, { text: jsonl({ id: 'vide2', cwd: 'C:\\work\\vide', entry: 'cli', prompt: null }), mtime: NOW - 90_000 })
  const w = world(on, vfs)
  w.sys.probe = 'not a probe' // the memory read failed: every session read is listed, so loadCli's choice shows
  w.store.set('names', { vide: 'Mon vide' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await titleAt(ui, 'cli:vide'))?.text).toBe('Mon vide')
  expect(await ui.find({ type: 'Box', key: 'row:cli:vide2' })).toBeUndefined() // the same, unnamed: left out
  expect(await all(ui)).toContain('▾ NO GROUP\n(3)') // it takes a slot
})

test('a session block: two lines (title and actions with ≡; grey details alone), a blank line between two sessions', async ($, on) => {
  const vfs = pc()
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-2')
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  // Titled, open: mark, title, ✎ 🗉 ↗ ≡ 🗀 ✕ (≡ on line 1, 🗀 before ✕); beneath: RAM · cache · last
  // activity (no folder), nothing else.
  expect(t).toContain(`○\nharbor plan 7\n✎\n🗉\n↗\n≡\n🗀\n✕\n400 MB · cache 23 min · ${whenText(NOW - 2 * 3600_000, NOW)}\n · cache 23 min\n○\n“bonjour”`) // the cache run is also a Text of its own
  // Untitled, open with no memory row: ○, « “first request” », ✎ 🗉 ↗ ≡ 🗀 (no ✕); beneath: folder · last activity.
  expect(t).toContain(`○\n“bonjour”\n✎\n🗉\n↗\n≡\n🗀\nessai · ${whenText(NOW - 5 * 3600_000, NOW)}\n`)
  expect((await detAt(ui, 'cli:cli-2'))?.props.color).toBe('#59636e') // grey
  expect((await ui.find({ type: 'Box', key: 'det-box:cli:cli-2' }))?.props.paddingLeft).toBe(4) // under the title
  // ≡ in the actions of line 1 (button « Links and files »); none on a session with no history row.
  expect(seen(await ui.find({ type: 'Box', key: 'acts:cli:cli-2' }))).toBe('✎🗉↗≡🗀')
  // Two blank columns between symbols: the space in each Button (its press area) and a gap of one.
  expect((await ui.find({ type: 'Box', key: 'acts:cli:cli-2' }))?.props.columnGap).toBe(1)
  for (const key of ['rename:cli:cli-2', 'notes:cli:cli-2', 'open:cli:cli-2', 'details:cli:cli-2', 'file:cli:cli-2', 'plus:NO_GROUP_KEY']) {
    const b = await ui.find({ type: 'Button', key: key.replace('NO_GROUP_KEY', 'No group') })
    expect([key, b?.text.length, b?.text.endsWith(' ')]).toEqual([key, /^(file|notes):/.test(key) ? 3 : 2, true]) // 🗀 and 🗉: two code units
  }
  expect((await ui.find({ type: 'Button', key: 'details:cli:cli-2' }))?.props.label).toBe('Links and files')
  expect(await ui.find({ type: 'Box', key: 'line2:cli:cli-2' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'details:pid:6262' })).toBeUndefined()
  expect(await ui.find({ type: 'Box', key: 'det-box:pid:6262' })).toBeDefined()
  // A blank line between two sessions, none above the first of a group.
  expect((await ui.find({ type: 'Box', key: 'row:cli:cli-1' }))?.props.marginTop).toBe(0)
  expect((await ui.find({ type: 'Box', key: 'row:cli:cli-2' }))?.props.marginTop).toBe(1)
  expect((await ui.find({ type: 'Box', key: 'row:pid:6262' }))?.props.marginTop).toBe(1)
})

test('an untitled session: line 1 = its first request (else its folder), clipped to its room', () => {
  expect(untitledLabel('MY_PROJECT', 'audit the mods which display', 60)).toBe('“audit the mods which display”')
  expect(untitledLabel('MY_PROJECT', 'audit the mods which display', 20)).toBe('“audit the mods wh…”')
  expect(untitledLabel('MY_PROJECT', undefined, 30)).toBe('MY_PROJECT')
})

// Line 1 never wraps: indent 2, mark and space 2, the title, a space, the actions (one cell each and
// two spaces between, 🗉 ≡ 🗀 included), one spare cell (a terminal may draw ↗ 🗀 wider) fit in the pane's
// width; line 2, its grey text alone, too.
const fitsWidth = async (ui: Finder, k: string, cols: number, glyphs: number) => {
  const title = await titleAt(ui, k)
  const det = await detAt(ui, k)
  expect([title?.props.wrap, det?.props.wrap]).toEqual(['truncate-end', 'truncate-end'])
  expect(2 + 2 + (title?.text.length ?? 999) + 1 + (3 * glyphs - 2) + 1).toBeLessThanOrEqual(cols)
  expect(2 + 2 + (det?.text.length ?? 999)).toBeLessThanOrEqual(cols)
  expect((await ui.find({ type: 'Button', key: `details:${k}` }))?.text).toBe('≡ ')
  expect((await ui.find({ type: 'Box', key: `row:${k}` }))?.props.width).toBe(cols)
  expect((await ui.find({ type: 'Box', key: `det-box:${k}` }))?.props.width).toBe(cols)
  expect((await ui.find({ type: 'Box', key: `acts:${k}` }))?.props.flexShrink).toBe(0)
}
const LONG = 'C:\\work\\un-dossier-au-nom-vraiment-tres-long-pour-voir-ou-il-se-coupe'
const longWorld = (on: On) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-essai/cli-2.jsonl`, { text: jsonl({ id: 'cli-2', cwd: LONG, entry: 'cli', prompt: 'une premiere demande tres longue '.repeat(6) }), mtime: NOW - 5 * 3600_000 })
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-2')
  w.store.set('names', { 'cli-1': 'Un nom donné dans CliDesk et beaucoup trop long pour tenir sur une seule ligne du panneau, vraiment' })
  return w
}

test('width: at the test pane width (90) the title is clipped, line 1 keeps ✎ 🗉 ↗ ≡ 🗀 ✕ whole and never wraps', async ($, on) => {
  const { clock } = longWorld(on)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  await fitsWidth(ui as never, 'cli:cli-1', 86, 6) // open, resting: ✎ 🗉 ↗ ≡ 🗀 ✕
  await fitsWidth(ui as never, 'cli:cli-2', 86, 5) // open, no memory row: ✎ 🗉 ↗ ≡ 🗀
  expect((await titleAt(ui, 'cli:cli-1'))?.text).toMatch(/…$/)
  expect((await detAt(ui, 'cli:cli-1'))?.text).toBe(`400 MB · cache 23 min · ${whenText(NOW - 2 * 3600_000, NOW)}`) // room enough: whole
  expect((await detAt(ui, 'cli:cli-2'))?.text).toBe(`${LONG.slice(8)} · ${whenText(NOW - 5 * 3600_000, NOW)}`) // line 2 alone: the folder whole
})

test('width: in a narrow pane (52 columns) line 1 still fits', async ($, on) => {
  const { clock } = longWorld(on)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', props: { ...PANE, bodyColumns: 52 }, requestId: PLUGIN })
  await clock.settle()
  await clock.settle()
  await clock.settle()
  await fitsWidth(ui as never, 'cli:cli-1', 48, 6)
  await fitsWidth(ui as never, 'cli:cli-2', 48, 5)
  // Line 2 holds the grey text alone: a titled session's is whole; an
  // untitled one's folder is shortened first.
  expect((await detAt(ui, 'cli:cli-1'))?.text).toBe(`400 MB · cache 23 min · ${whenText(NOW - 2 * 3600_000, NOW)}`)
  expect((await detAt(ui, 'cli:cli-2'))?.text).toMatch(new RegExp(`^un-dossier[^·]*… · ${whenText(NOW - 5 * 3600_000, NOW)}$`))
})

test('every open session is drawn once: past the 15 newest unfiled, from its memory row; moved to « No group » past 15 rows, still there', async ($, on) => {
  const vfs = pc()
  for (let i = 0; i < 17; i++) vfs.set(`${HOME}/projects/C--work-extra/x${i}.jsonl`, { text: jsonl({ id: `x${i}`, cwd: 'C:\\work\\extra', entry: 'cli', title: `extra ${i}` }), mtime: NOW - (10 + i) * 3600_000 })
  // Open with a memory row: x14 (unfiled, past the 15 newest: cli-1, cli-2, x0-x12) and x16 (the oldest, filed in G).
  const pidFile = (pid: number, id: string) => vfs.set(`${HOME}/sessions/${pid}.json`, { text: JSON.stringify({ pid, sessionId: id, cwd: 'C:\\work\\extra', status: 'idle', statusUpdatedAt: NOW - 600_000, entrypoint: 'cli' }), mtime: NOW })
  pidFile(3314, 'x14')
  pidFile(3316, 'x16')
  const w = world(on, vfs)
  const exe = 'C:\\Users\\me\\.local\\bin\\claude.exe'
  w.sys.probe = { ...PROBE, procs: [...PROBE.procs, { pid: 3314, ws: 30 * MB, path: exe }, { pid: 3316, ws: 20 * MB, path: exe }] }
  w.sys.tasklist += '"claude.exe","3314","Console","1","100 K"\r\n"claude.exe","3316","Console","1","100 K"\r\n'
  w.store.set('groups', { names: ['G'], assign: { x16: 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  let t = await all(ui)
  // x14: no listed row, so one from its memory row (its history found), titled from its history, once.
  expect(t.split('extra 14').length).toBe(2)
  expect((await titleAt(ui, 'cli:x14'))?.text).toBe('extra 14')
  expect(await ui.find({ type: 'Box', key: 'row:pid:3314' })).toBeUndefined()
  expect(t).toContain('▾ NO GROUP\n(5)\n+') // cli-1, x14 and the three with no history
  for (const i of [0, 12, 13, 15]) expect([i, t.includes(`extra ${i}\n`)]).toEqual([i, false]) // no process
  expect(t).toContain('▸ G\n(1)')
  // x16 moved to « No group »: 16 rows there now (the 15 read, and x16), x16 the oldest; still drawn, once.
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:G' })
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:x16' })
  await $.ui.press({ plugin: PLUGIN, key: 'move:x16:No group' })
  t = await all(ui)
  expect((await titleAt(ui, 'cli:x16'))?.text).toBe('extra 16')
  expect(t.split('extra 16').length).toBe(2)
  expect(t).toContain('▾ NO GROUP\n(6)\n+')
})

test('a user group whose filed sessions are all closed, the open sessions known: « (0) », ✕, no « + »; ✕ deletes it and every assignment to it', async ($, on) => {
  const w = world(on, pc())
  w.store.set('groups', { names: ['G', 'Vide'], assign: { 'cli-2': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('▸ G\n(0)\n✕') // cli-2 has no process: listed nowhere, the group drawn empty
  expect(await all(ui)).toContain('▸ VIDE\n(0)\n✕') // a group holding none: the same
  expect(await ui.find({ type: 'Button', key: 'plus:G' })).toBeUndefined() // never « + » with ✕
  expect(await all(ui)).not.toContain('“bonjour”')
  await $.ui.press({ plugin: PLUGIN, key: 'delgroup:G' })
  await w.clock.settle()
  expect(w.store.get('groups')).toEqual({ names: ['Vide'], assign: {} }) // cli-2 back to « No group »
  expect(await ui.find({ type: 'Button', key: 'fold:c:G' })).toBeUndefined()
  expect(HELP.join('\n')).toMatch(/none of them is open it shows \(0\) and ✕/) // the guide says so
})

test('a user group whose filed session looks closed while the open sessions are unknown: the session listed, « (1) », no ✕; the projects folder unread: no ✕', async ($, on) => {
  const vfs = pc()
  // harbor's live process, its pid file in a shape that does not parse: the open sessions are unknown.
  const broken = JSON.stringify({ pid: 5151, sessionUuid: 'cli-1', cwd: 'C:\\work\\harbor', status: 'idle', entrypoint: 'cli' })
  vfs.set(`${HOME}/sessions/5151.json`, { text: broken, mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","5151","Console","1","400 K"\r\n'
  w.store.set('groups', { names: ['G'], assign: { 'cli-2': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('Open sessions unknown')
  expect(await all(ui)).toContain('▸ G\n(1)\n+') // listed while unknown; one press of a ✕ would unfile it
  expect(await ui.find({ type: 'Button', key: 'delgroup:G' })).toBeUndefined()
  // The pid file parses again, the projects folder can no longer be listed: still no ✕.
  vfs.set(`${HOME}/sessions/5151.json`, { text: JSON.stringify({ pid: 5151, sessionId: 'cli-1', cwd: 'C:\\work\\harbor', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  w.sys.unlisted.push(`${HOME}/projects`)
  await w.clock.advance(61_000)
  await w.clock.settle()
  expect(await all(ui)).toContain('Session histories unavailable')
  expect(await all(ui)).not.toContain('Open sessions unknown')
  expect(await ui.find({ type: 'Button', key: 'fold:c:G' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'delgroup:G' })).toBeUndefined()
  expect(w.store.get('groups')).toEqual({ names: ['G'], assign: { 'cli-2': 'G' } })
})

test('a user group holding no session read: no ✕ while the open sessions are unknown, ✕ once they are known', async ($, on) => {
  const vfs = pc()
  const broken = JSON.stringify({ pid: 5151, sessionUuid: 'cli-1', cwd: 'C:\\work\\harbor', status: 'idle', entrypoint: 'cli' })
  vfs.set(`${HOME}/sessions/5151.json`, { text: broken, mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","5151","Console","1","400 K"\r\n'
  w.store.set('groups', { names: ['Vide'], assign: { 'cli-gone': 'Vide' } }) // cli-gone: not read (older, or another folder)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('Open sessions unknown')
  expect(await all(ui)).toContain('▸ VIDE\n(0)')
  expect(await ui.find({ type: 'Button', key: 'delgroup:Vide' })).toBeUndefined()
  vfs.set(`${HOME}/sessions/5151.json`, { text: JSON.stringify({ pid: 5151, sessionId: 'cli-1', cwd: 'C:\\work\\harbor', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  await w.clock.advance(61_000)
  await w.clock.settle()
  expect(await all(ui)).not.toContain('Open sessions unknown')
  expect(await all(ui)).toContain('▸ VIDE\n(0)\n✕')
})

test('a user group holding only an open session with no history yet: no ✕ while the memory read has failed (that session is drawn from its memory row only); the memory back, the session under it, « (1) », no ✕', async ($, on) => {
  const w = world(on, pc())
  w.sys.probe = 'not a probe'
  w.store.set('groups', { names: ['Z'], assign: { 'cli-z': 'Z' } }) // cli-z: pid 8585, running, no history file
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('Memory unavailable')
  expect(await ui.find({ type: 'Button', key: 'fold:c:Z' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'delgroup:Z' })).toBeUndefined() // one press would unfile a running session
  w.sys.probe = PROBE
  await w.clock.advance(61_000)
  await w.clock.settle()
  expect(await all(ui)).not.toContain('Memory unavailable')
  expect(await all(ui)).toContain('▸ Z\n(1)')
  expect(await ui.find({ type: 'Button', key: 'delgroup:Z' })).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:Z' })
  expect(await rowKeys(ui)).toContain('pid:8585')
  expect(w.store.get('groups')).toEqual({ names: ['Z'], assign: { 'cli-z': 'Z' } })
})

test('before both reads answered every group is drawn: a group whose sessions look closed stays until that is known', async ($, on) => {
  const w = world(on, pc())
  w.sys.probe = 'not a probe'
  w.store.set('groups', { names: ['G'], assign: { 'cli-2': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('▸ G\n(1)\n+')
})

// The test kit hands no `hover` prop back (the surface applies it, no hook runs), so the reveal itself
// is a look check by eye; this pins the rest: each symbol's button in its own keyed Box (its hover
// scope) with its label card hidden, placed out of the flow.
test('hover labels: each action symbol carries its label, hidden at rest, out of the flow, in the symbol\'s own hover scope', async ($, on) => {
  const w = world(on, pc())
  w.store.set('groups', { names: ['Vide'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const label = async (key: string) => {
    const box = await ui.find({ type: 'Box', key: `tip:${key}` })
    const card = (box?.children ?? []).find(c => (c as El).type === 'Box') as El | undefined
    return { key, text: card ? textOf(card) : undefined, display: card?.props.display, position: card?.props.position, top: card?.props.top, button: box ? (box.children[0] as El).type : undefined }
  }
  // Above the symbol (top -1): a card paints over what was drawn before it only, so one placed below
  // was covered by line 2.
  const at = { display: 'none', position: 'absolute', top: -1, button: 'Button' }
  for (const [key, text] of [['rename:cli:cli-1', 'Rename'], ['open:cli:cli-1', 'Open in…'], ['file:cli:cli-1', 'Move to a group'], ['details:cli:cli-1', 'Links and files'], ['kill:pid:5151', 'Close'], ['plus:No group', 'New session here'], ['delgroup:Vide', 'Delete group']] as const) {
    expect(await label(key)).toEqual({ key, text, ...at })
  }
  expect(await all(ui)).not.toContain('Links and files') // not drawn at rest
  // ⚙ sits on the pane's first row (no row above it inside the pane): its card on that row, to its
  // left, over the title drawn before it.
  expect(await label('settings')).toEqual({ key: 'settings', text: 'Settings', display: 'none', position: 'absolute', top: 0, button: 'Button' })
  expect((await ui.find({ type: 'Box', key: 'tip:settings' }))?.children.map(c => (c as El).props.right)).toEqual([undefined, 3])
  expect(await all(ui)).not.toMatch(/^Settings$/m)
})

test('an unfolded session: « ▾ Links » and « ▾ Files » each fold on a press, and open again on the next session unfolded', async ($, on) => {
  const { clock } = world(on, chatPc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  expect((await ui.find({ type: 'Button', key: 'd-links-fold' }))?.text).toBe('▾ Links (5)')
  expect((await linkButtons(ui)).length).toBe(4)
  await $.ui.press({ plugin: PLUGIN, key: 'd-links-fold' })
  expect((await ui.find({ type: 'Button', key: 'd-links-fold' }))?.text).toBe('▸ Links (5)')
  expect(await linkButtons(ui)).toEqual([])
  expect(await ui.find({ type: 'Box', key: 'd-files' })).toBeDefined() // Files still open
  await $.ui.press({ plugin: PLUGIN, key: 'd-files-fold' })
  expect((await ui.find({ type: 'Button', key: 'd-files-fold' }))?.text).toMatch(/^▸ Files/)
  expect(await ui.find({ type: 'Text', text: 'No changed file.' })).toBeUndefined()
  await unfold($, clock, 'cli:cli-1') // folds the session
  await unfold($, clock, 'cli:cli-1') // unfolds it again: both parts open
  expect((await ui.find({ type: 'Button', key: 'd-links-fold' }))?.text).toBe('▾ Links (5)')
  expect((await ui.find({ type: 'Button', key: 'd-files-fold' }))?.text).toMatch(/^▾ Files/)
})

test('no session is left out before the memory read answered: memory unreadable, every session stays in its group', async ($, on) => {
  const w = world(on, pc())
  w.sys.probe = 'not a probe'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect(t).toContain('Memory unavailable')
  expect(t).toContain('▾ NO GROUP\n(2)\n+') // both terminal sessions drawn in it
  expect(t).toContain('harbor plan 7')
  expect(t).toContain('“bonjour”')
})

test('the marks: ✓ this session, green ● working, ○ resting, ○ open with no memory row; a session with no process not listed', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-alpha/self-id.jsonl`, { text: jsonl({ id: 'self-id', cwd: 'C:\\work\\alpha', entry: 'cli', title: 'Moi-même' }), mtime: NOW })
  vfs.set(`${HOME}/projects/C--work-zeta/cli-z.jsonl`, { text: jsonl({ id: 'cli-z', cwd: 'C:\\work\\zeta', entry: 'cli', title: 'zeta travaille' }), mtime: NOW - 600_000 })
  // Running (a live pid file) but absent from the memory probe: open, no memory row.
  vfs.set(`${HOME}/projects/C--work-r/cli-r.jsonl`, { text: jsonl({ id: 'cli-r', cwd: 'C:\\work\\r', entry: 'cli', title: 'sans mémoire' }), mtime: NOW - 900_000 })
  vfs.set(`${HOME}/sessions/7777.json`, { text: JSON.stringify({ pid: 7777, sessionId: 'cli-r', cwd: 'C:\\work\\r', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","7777","Console","1","100 K"\r\n'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect(t).toMatch(/✓\nMoi-même/)
  expect(t).toMatch(/●\nzeta travaille/)
  expect(t).toMatch(/○\nharbor plan 7/)
  expect(t).toMatch(/○\nsans mémoire\n✎\n🗉\n↗\n≡\n🗀\n/) // no memory line, no ✕
  expect(t).not.toContain('“bonjour”') // cli-2: no process
  expect(await exact(ui, '×')).toBeUndefined()
  expect((await exact(ui, '✓'))?.props.color).toBe('#4792e6')
  expect((await exact(ui, '●'))?.props.color).toBe('#1a7f37')
  expect((await exact(ui, '○'))?.props.color).toBe('#59636e')
})

// ---------- Titles, names, empty sessions ----------

test('a terminal title through the engine: Claude\'s title when no user title; the user\'s from the start of a long file wins over Claude\'s at its end', async ($, on) => {
  const vfs = pc()
  const pad = Array.from({ length: 1100 }, (_, i) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: `ligne ${i} ${'x'.repeat(80)}` }] } })).join('\n')
  const big = [jsonl({ id: 'big', cwd: 'C:\\work\\big', entry: 'cli', title: 'Titre du chef' }), pad, JSON.stringify({ type: 'ai-title', aiTitle: 'Titre IA tardif' })].join('\n')
  expect(big.length).toBeGreaterThan(2 * 64 * 1024) // the end and the start are two different reads
  vfs.set(`${HOME}/projects/C--work-big/big.jsonl`, { text: big, mtime: NOW - 3600_000 })
  vfs.set(`${HOME}/projects/C--work-ia/ia.jsonl`, { text: jsonl({ id: 'ia', cwd: 'C:\\work\\ia', entry: 'cli', ai: ['Ancien titre IA', 'Titre IA courant'] }), mtime: NOW - 3 * 3600_000 })
  // An open session listed in no group (history past 30 days): its memory row reads the same chain.
  vfs.set(`${HOME}/projects/C--work-x/cli-x.jsonl`, { text: jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] }), mtime: NOW - 60 * DAY })
  const w = world(on, vfs)
  running(w, vfs, 3131, 'big')
  running(w, vfs, 3232, 'ia')
  const { clock } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const t = await all(ui)
  expect((await titleAt(ui, 'cli:big'))?.text).toBe('Titre du chef')
  expect(t).not.toContain('Titre IA tardif')
  expect((await titleAt(ui, 'cli:ia'))?.text).toBe('Titre IA courant')
  expect(t).not.toContain('Ancien titre IA')
  expect((await titleAt(ui, 'cli:cli-x'))?.text).toBe('Titre IA de x') // no listed row, a history: a row from its memory row, its title
})

test('✎ names a session in CliDesk only: it wins over the user\'s and Claude\'s titles; one field at a time; empty brings the title back', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-ia/ia.jsonl`, { text: jsonl({ id: 'ia', cwd: 'C:\\work\\ia', entry: 'cli', ai: ['Titre IA'] }), mtime: NOW - 3 * 3600_000 })
  const { ui, store, clock } = await memTab($, on, vfs, [[3131, 'ia'], [3232, 'cli-2']]) // ia and cli-2 run, no memory row
  const field = (k: string) => fieldAt(ui, `name:${k}`)
  // One field at a time; a second ✎ closes it.
  await tap($, clock, 'rename:cli:cli-1')
  expect((await field('cli:cli-1'))?.props.label).toBe('Name')
  await tap($, clock, 'rename:cli:ia')
  expect(await field('cli:cli-1')).toBeUndefined()
  expect(await field('cli:ia')).toBeDefined()
  await tap($, clock, 'rename:cli:ia')
  expect(await field('cli:ia')).toBeUndefined()
  // Over the user's title (key: the CLI id), in the row and in the Close question.
  await tap($, clock, 'rename:cli:cli-1')
  await typeIn($, ui, 'name:cli:cli-1', ' Mon harbor ')
  expect(store.get('names')).toEqual({ 'cli-1': 'Mon harbor' })
  expect(await field('cli:cli-1')).toBeUndefined()
  expect(await all(ui)).toContain('Mon harbor')
  expect(await all(ui)).not.toContain('harbor plan 7')
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
  expect(await ui.find({ type: 'Text', text: /Close “Mon harbor”\?/ })).toBeDefined()
  await $.ui.press({ plugin: PLUGIN, key: 'killno:pid:5151' })
  // Over Claude's title; an untitled one becomes titled (no folder on line 2).
  await tap($, clock, 'rename:cli:ia')
  await typeIn($, ui, 'name:cli:ia', 'Mon IA')
  await tap($, clock, 'rename:cli:cli-2')
  await typeIn($, ui, 'name:cli:cli-2', 'Mon essai')
  expect((await titleAt(ui, 'cli:cli-2'))?.text).toBe('Mon essai')
  expect((await detAt(ui, 'cli:cli-2'))?.text).toBe(whenText(NOW - 5 * 3600_000, NOW))
  // On a session with no history yet (key: its session id).
  await tap($, clock, 'rename:pid:8585')
  await typeIn($, ui, 'name:pid:8585', 'Mon zeta')
  const t = await all(ui)
  expect(t).not.toContain('Titre IA')
  for (const shown of ['Mon IA', 'Mon zeta']) expect(t).toContain(shown)
  expect((await titleAt(ui, 'pid:8585'))?.text).toBe('Mon zeta') // a name wins over « New session »
  expect(store.get('names')).toEqual({ 'cli-1': 'Mon harbor', ia: 'Mon IA', 'cli-2': 'Mon essai', 'cli-z': 'Mon zeta' })
  // An empty name removes it: the title comes back.
  await tap($, clock, 'rename:cli:cli-1')
  expect((await field('cli:cli-1'))?.props.value).toBe('Mon harbor') // the field holds the name
  await typeIn($, ui, 'name:cli:cli-1', '')
  expect(Object.keys(store.get('names') as object)).not.toContain('cli-1')
  expect(await all(ui)).toContain('harbor plan 7')
  // Nothing but the store key « names » written.
  expect([...store.keys()].sort()).toEqual(['names'])
  expect(readNames({ a: ' x ', b: '', c: 3, d: 'y'.repeat(90) })).toEqual({ a: 'x', d: 'y'.repeat(80) })
  expect(setName({ a: 'x' }, 'a', '   ')).toEqual({})
})

test('a name given in another session meanwhile is kept when this one saves a name', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-ia/ia.jsonl`, { text: jsonl({ id: 'ia', cwd: 'C:\\work\\ia', entry: 'cli', ai: ['Titre IA'] }), mtime: NOW - 3 * 3600_000 })
  const w = world(on, vfs)
  w.sys.probe = 'not a probe' // every session read is listed: ia and cli-2 drawn
  w.store.set('names', { 'cli-1': 'A' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  w.store.set('names', { 'cli-1': 'A', 'cli-2': 'B' }) // another session's save, after this pane read the names
  await tap($, w.clock, 'rename:cli:ia')
  await typeIn($, ui, 'name:cli:ia', 'C')
  expect(w.store.get('names')).toEqual({ 'cli-1': 'A', 'cli-2': 'B', ia: 'C' })
  expect((await titleAt(ui, 'cli:cli-2'))?.text).toBe('B') // and this pane shows it now
})

test('a name not saved: « Name not saved. », the name kept in this pane', async ($, on) => {
  const { ui, toasts, sys, clock } = await memTab($, on)
  sys.storeFails = true
  await tap($, clock, 'rename:cli:cli-1')
  await typeIn($, ui, 'name:cli:cli-1', 'Nom local')
  expect(toasts.at(-1)).toBe('Name not saved.')
  expect((await titleAt(ui, 'cli:cli-1'))?.text).toBe('Nom local')
})

// The focus requests made (the pane and the element of each), read from their refusals' log lines.
const asked = (logs: readonly string[]) => logs.filter(l => l.startsWith('ui.focus ')).map(l => l.split(' refused: ')[0])
const opensOf = (opens: Record<string, unknown>[]) => opens.map(o => ({ id: o.id, title: o.title, closeOnEscape: o.closeOnEscape, backgroundColor: o.backgroundColor, focus: o.focus }))
// A field drawn on a press (✎'s `name:<row key>`, 🗉's `note:<row key>`, « + New group… »'s
// `new-group`): its key may carry the number of its opening, so it is found by that start. Its key
// and props, or undefined.
const fieldAt = async (ui: Found, start: string) => {
  for (const f of await ui.findAll({ type: 'Input' })) {
    const key = String((f as Keyed).key)
    if (key === start || key.startsWith(`${start}:`)) return { key, props: f.props }
  }
  return undefined
}
// Text typed into that field: Enter (its submit), or one change (`kind: 'change'`).
const typeIn = async ($: Engine, ui: Found, start: string, text: string, kind?: 'change') =>
  $.ui.input({ plugin: PLUGIN, key: (await fieldAt(ui, start))?.key ?? start, text, ...(kind ? { kind } : {}) })
// A press, then what it started (a store read, a drawing) settled.
const tap = async ($: Engine, clock: { settle: () => Promise<void> }, key: string) => {
  await $.ui.press({ plugin: PLUGIN, key })
  await clock.settle()
}
const AWAY = 'Typing goes to Claude: click this field first.'

test('✎ gives its « Name » field the keyboard: the pane is asked for that field', async ($, on) => {
  const { ui, logs, clock } = await memTab($, on)
  await tap($, clock, 'rename:cli:cli-1')
  const key = (await fieldAt(ui, 'name:cli:cli-1'))?.key
  expect(key).toBeDefined()
  expect(asked(logs)).toEqual([`ui.focus clidesk ${key}`, `ui.focus clidesk ${key}`]) // refused here: asked again after an open asking for it
  await tap($, clock, 'rename:cli:cli-1') // a second ✎ closes the field: nothing asked
  expect(asked(logs).length).toBe(2)
})

test('« + New group… » gives its « New group » field the keyboard', async ($, on) => {
  const { ui, logs, clock } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await tap($, clock, 'move:cli-1: new')
  const key = (await fieldAt(ui, 'new-group'))?.key
  expect(key).toBeDefined()
  expect(asked(logs)).toEqual([`ui.focus clidesk ${key}`, `ui.focus clidesk ${key}`])
})

test('« + New group… » by a click: its « New group » field drawn under the strip and asked the keyboard; a name and Enter make the group and file the session', async ($, on) => {
  const { ui, logs, clock, store } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  expect((await ui.find({ type: 'Button', key: 'move:cli-1: new' }))?.text).toBe('+ New group…')
  await tap($, clock, 'move:cli-1: new')
  const f = await fieldAt(ui, 'new-group')
  expect(f?.props.label).toBe('New group')
  expect(asked(logs)).toEqual([`ui.focus clidesk ${f?.key}`, `ui.focus clidesk ${f?.key}`])
  expect((await moveButtons(ui)).map(b => b.text)).toEqual(['◉ No group', '+ New group…']) // the strip stays above it
  await typeIn($, ui, 'new-group', 'Docs')
  expect(store.get('groups')).toEqual({ names: ['Docs'], assign: { 'cli-1': 'Docs' } })
  expect(await fieldAt(ui, 'new-group')).toBeUndefined()
  expect(await moveButtons(ui)).toEqual([])
})

test('« New group » says its limit: its placeholder holds « 40 characters »; a longer name is cut at 40', async ($, on) => {
  const { ui, clock, store } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'file:cli:cli-1' })
  await tap($, clock, 'move:cli-1: new')
  expect(String((await fieldAt(ui, 'new-group'))?.props.placeholder)).toContain('40 characters')
  await typeIn($, ui, 'new-group', 'x'.repeat(45))
  expect(store.get('groups')).toEqual({ names: ['x'.repeat(40)], assign: { 'cli-1': 'x'.repeat(40) } })
})

test('✕ gives « Cancel » the keyboard: Enter there cancels, nothing is closed; refused, a toast (a button, not a field: no line)', async ($, on) => {
  const { ui, logs, kills, clock, toasts } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
  await clock.settle()
  expect(asked(logs)).toEqual(['ui.focus clidesk killno:pid:5151', 'ui.focus clidesk killno:pid:5151'])
  expect(toasts).toEqual(['Click “Cancel” to use it: typing goes to Claude.'])
  expect(await exact(ui, AWAY)).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'killno:pid:5151' })
  await clock.settle()
  expect(kills()).toEqual([])
  expect(await ui.find({ type: 'Button', key: 'killyes:pid:5151' })).toBeUndefined()
})

test('a refused focus: the pane is opened again asking for the keyboard (same title, colour and Escape), the field asked again; refused twice, no toast, the field drawn', async ($, on) => {
  const { ui, logs, opens, toasts, clock } = await memTab($, on)
  await tap($, clock, 'rename:cli:cli-1')
  const key = (await fieldAt(ui, 'name:cli:cli-1'))?.key
  expect(key).toBeDefined()
  expect(asked(logs)).toEqual([`ui.focus clidesk ${key}`, `ui.focus clidesk ${key}`])
  expect(opensOf(opens)).toEqual([{ id: 'clidesk', title: 'CliDesk', closeOnEscape: true, backgroundColor: PAPER, focus: true }])
  expect(toasts).toEqual([])
})

test('a field the pane opened again already holds (its own focus came first): no toast, no line, the field drawn', async ($, on) => {
  const { ui, logs, opens, toasts, clock, sys } = await memTab($, on)
  sys.focused = true // the pane opened again with `focus` got the keys: the field's autoFocus took them
  await tap($, clock, 'rename:cli:cli-1')
  const key = (await fieldAt(ui, 'name:cli:cli-1'))?.key
  expect(key).toBeDefined()
  expect(asked(logs)).toEqual([`ui.focus clidesk ${key}`, `ui.focus clidesk ${key}`])
  expect(opensOf(opens)).toEqual([{ id: 'clidesk', title: 'CliDesk', closeOnEscape: true, backgroundColor: PAPER, focus: true }])
  expect(toasts).toEqual([])
  expect(await exact(ui, AWAY)).toBeUndefined()
})

test('while a field is open each row keeps its ✕ as drawn: a session turning working keeps it (its Close then ends nothing), one turning resting gets none; both follow once the field closes', async ($, on) => {
  const { ui, vfs, clock, kills, toasts } = await memTab($, on)
  const harbor = `${HOME}/sessions/5151.json`
  const zeta = `${HOME}/sessions/8585.json`
  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeDefined() // resting
  expect(await ui.find({ type: 'Button', key: 'kill:pid:8585' })).toBeUndefined() // working
  await tap($, clock, 'rename:pid:8585') // a field open, on another row
  expect(await fieldAt(ui, 'name:pid:8585')).toBeDefined()
  vfs.set(harbor, { text: (vfs.get(harbor)?.text ?? '').replace('"idle"', '"busy"'), mtime: NOW })
  vfs.set(zeta, { text: (vfs.get(zeta)?.text ?? '').replace('"busy"', '"idle"'), mtime: NOW })
  await clock.advance(31_000) // the memory is read again
  await clock.settle()
  expect(await all(ui)).toMatch(/●\nharbor plan 7/) // read: harbor now works
  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeDefined() // still drawn while the field is open
  expect(await ui.find({ type: 'Button', key: 'kill:pid:8585' })).toBeUndefined()
  expect(await fieldAt(ui, 'name:pid:8585')).toBeDefined()
  // The kept ✕ still asks, and « Yes, close » re-reads: harbor works now, nothing ends.
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
  await $.ui.press({ plugin: PLUGIN, key: 'killyes:pid:5151' })
  await clock.settle()
  expect(kills()).toEqual([])
  expect(toasts.at(-1)).toBe('The session changed: nothing was closed.')
  // The field closed: each row draws its ✕ as it is now.
  await tap($, clock, 'rename:pid:8585')
  expect(await fieldAt(ui, 'name:pid:8585')).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'kill:pid:8585' })).toBeDefined()
})

test('while a field is open a group keeps its ✕ as drawn: a kept ✕ deletes nothing once the group lists a session (a toast says so); its « + » comes once the field closes', async ($, on) => {
  const w = world(on, pc())
  w.store.set('groups', { names: ['Vide'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('▸ VIDE\n(0)\n✕')
  await tap($, w.clock, 'rename:pid:8585') // a field open, under « No group »
  w.store.set('groups', { names: ['Vide'], assign: { 'cli-1': 'Vide' } }) // another pane files harbor in it
  await w.clock.advance(61_000) // the store read again
  await w.clock.settle()
  expect(await all(ui)).toContain('▸ VIDE\n(1)\n✕')
  expect(await ui.find({ type: 'Button', key: 'plus:Vide' })).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'delgroup:Vide' })
  await w.clock.settle()
  expect(w.toasts.at(-1)).toBe('The group changed: nothing was deleted.')
  expect(w.store.get('groups')).toEqual({ names: ['Vide'], assign: { 'cli-1': 'Vide' } })
  await tap($, w.clock, 'rename:pid:8585') // closed
  expect(await all(ui)).toContain('▸ VIDE\n(1)\n+')
  expect(await ui.find({ type: 'Button', key: 'delgroup:Vide' })).toBeUndefined()
})

test('a row with no ✕ keeps ✕\'s place: a blank as wide as ✕\'s glyph and its space, counted in the title\'s room (52 columns)', async ($, on) => {
  const { clock } = longWorld(on)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'Pane', props: { ...PANE, bodyColumns: 52 }, requestId: PLUGIN })
  await clock.settle()
  await clock.settle()
  await clock.settle()
  // A row's last action slot: the last keyed symbol Box (`tip:…`) or blank (`nokill:…`) drawn after its
  // `acts:` Box and before the next row or section (a child element carries no key).
  const last = async (k: string) => {
    const keys = (await ui.findAll({ type: 'Box' })).map(b => String((b as Keyed).key))
    const after = keys.slice(keys.indexOf(`acts:${k}`) + 1)
    const end = after.findIndex(x => /^(acts|row|fh):/.test(x))
    return (end < 0 ? after : after.slice(0, end)).filter(x => /^(tip|nokill):/.test(x)).at(-1)
  }
  expect(await last('cli:cli-1')).toBe('tip:kill:pid:5151') // resting: ✕ last
  // Open with no memory row, working, this session: the blank in ✕'s place.
  for (const k of ['cli:cli-2', 'pid:8585', 'pid:6262']) {
    expect([k, await last(k)]).toEqual([k, `nokill:${k}`])
    const blank = await ui.find({ type: 'Box', key: `nokill:${k}` })
    expect([k, blank?.props.width, blank?.props.flexShrink, blank?.text]).toEqual([k, 2, 0, ''])
  }
  expect(seen(await ui.find({ type: 'Box', key: 'acts:cli:cli-2' }))).toBe('✎🗉↗≡🗀')
  await fitsWidth(ui as never, 'cli:cli-2', 48, 6) // the blank counted as ✕
})

test('each opening of ✎, 🗉 and « + New group… » draws a field key never drawn before, and asks the keyboard for that key', async ($, on) => {
  const { ui, logs, clock } = await memTab($, on)
  const keys: string[] = []
  const open = async (press: string, start: string) => {
    await tap($, clock, press)
    const key = (await fieldAt(ui, start))?.key
    expect([start, key === undefined]).toEqual([start, false])
    keys.push(key ?? '')
    expect(asked(logs).at(-1)).toBe(`ui.focus clidesk ${key}`)
  }
  for (let i = 0; i < 2; i++) {
    await open('rename:cli:cli-1', 'name:cli:cli-1')
    await tap($, clock, 'rename:cli:cli-1') // closed
    await open('notes:cli:cli-1', 'note:cli:cli-1')
    await tap($, clock, 'notes:cli:cli-1') // closed
    await tap($, clock, 'file:cli:cli-1')
    await open('move:cli-1: new', 'new-group')
    await tap($, clock, 'file:cli:cli-1') // the strip and its field closed
  }
  expect(keys.length).toBe(6)
  expect(new Set(keys).size).toBe(6)
})

test('a name and a note saved in the store after this pane read them: ✎ and 🗉 open their field holding the newer text', async ($, on) => {
  const { ui, store, clock } = await memTab($, on)
  store.set('names', { 'cli-1': 'Newer name' }) // another pane, after this pane's reading of the names
  store.set('notes', { 'cli-1': 'Newer note' }) // and of the notes (read again only at the next refresh)
  await tap($, clock, 'rename:cli:cli-1')
  expect((await fieldAt(ui, 'name:cli:cli-1'))?.props.value).toBe('Newer name')
  await tap($, clock, 'notes:cli:cli-1')
  expect((await fieldAt(ui, 'note:cli:cli-1'))?.props.value).toBe('Newer note')
  store.set('notes', { 'cli-1': 'Newest note' }) // again, while the field is open: kept for its next opening
  await typeIn($, ui, 'note:cli:cli-1', 'Mine', 'change')
  expect(store.get('notes')).toEqual({ 'cli-1': 'Mine' })
  await typeIn($, ui, 'note:cli:cli-1', 'Mine, then Enter') // saved, the field closed
  await tap($, clock, 'notes:cli:cli-1')
  expect((await fieldAt(ui, 'note:cli:cli-1'))?.props.value).toBe('Mine, then Enter')
})

test('focus refused twice, the pane not holding the keys: a line under the field says where typing goes, no toast; a change in the field removes it; the keys lost at a refresh bring it back', async ($, on) => {
  const { ui, toasts, clock, sys, opens, logs } = await memTab($, on)
  await tap($, clock, 'rename:cli:cli-1')
  const line = await exact(ui, AWAY)
  expect(line?.props.color).toBe('#9a6700') // the warning colour
  expect(toasts).toEqual([])
  const boxes = (await ui.findAll({ type: 'Box' })).map(b => String((b as Keyed).key))
  expect(boxes[boxes.indexOf('name-box:cli:cli-1') + 1]).toBe('away-box:cli:cli-1') // right under the field
  await typeIn($, ui, 'name:cli:cli-1', 'Mo', 'change')
  await clock.settle()
  expect(await exact(ui, AWAY)).toBeUndefined()
  // Held by the pane at the next refresh: no line; lost at the one after: the line again, nothing asked.
  sys.focused = true
  await clock.advance(31_000)
  await clock.settle()
  expect(await exact(ui, AWAY)).toBeUndefined()
  const before = [opens.length, asked(logs).length]
  sys.focused = false
  await clock.advance(31_000)
  await clock.settle()
  expect(await exact(ui, AWAY)).toBeDefined()
  expect([opens.length, asked(logs).length]).toEqual(before) // the keys never asked back by the pane itself
  expect(toasts).toEqual([])
  // Closed (a second ✎): the line goes with it.
  await tap($, clock, 'rename:cli:cli-1')
  expect(await exact(ui, AWAY)).toBeUndefined()
})

// ---------- Notes (🗉, store « notes ») ----------

// A row's note glyph: its Button (`notes:<row key>`), the hover card of its `tip` Box.
const noteAt = async (ui: Finder, k: string) => {
  const b = await ui.find({ type: 'Button', key: `notes:${k}` })
  const card = ((await ui.find({ type: 'Box', key: `tip:notes:${k}` }))?.children ?? []).find(c => (c as El).type === 'Box') as El | undefined
  return { k, text: b?.text, label: b?.props.label, dim: b?.props.dimColor, card: card ? textOf(card) : undefined, display: card?.props.display }
}
const noteField = (ui: Found, k: string) => fieldAt(ui, `note:${k}`)

test('🗉 sits next to ✎ wherever ✎ is (a row, this session, a « New session »): « Notes », pale with no note, dark with one, the note never on the row', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-alpha/self-id.jsonl`, { text: jsonl({ id: 'self-id', cwd: 'C:\\work\\alpha', entry: 'cli', title: 'Moi-même' }), mtime: NOW })
  const w = world(on, vfs)
  w.store.set('notes', { 'cli-1': 'Fix the export' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(seen(await ui.find({ type: 'Box', key: 'acts:cli:cli-1' }))).toBe('✎🗉↗≡🗀✕')
  expect(seen(await ui.find({ type: 'Box', key: 'acts:cli:self-id' }))).toBe('✎🗉≡🗀')
  expect(seen(await ui.find({ type: 'Box', key: 'acts:pid:8585' }))).toBe('✎🗉🗀')
  const glyph = { text: '🗉 ', label: 'Notes', card: 'Notes', display: 'none' }
  expect(await noteAt(ui, 'cli:cli-1')).toEqual({ k: 'cli:cli-1', ...glyph, dim: false })
  expect(await noteAt(ui, 'cli:self-id')).toEqual({ k: 'cli:self-id', ...glyph, dim: true })
  expect(await noteAt(ui, 'pid:8585')).toEqual({ k: 'pid:8585', ...glyph, dim: true })
  expect(seen(await ui.find({ type: 'Box', key: 'row:cli:cli-1' }))).not.toContain('Fix the export') // not on line 1
})

test('🗉 shows « Note » under the row holding the stored note and asks the keyboard for it; ✎ and 🗉 never open together; a second press, Enter or the pane\'s close closes it', async ($, on) => {
  const w = world(on, pc())
  w.store.set('notes', { 'cli-1': 'Fix the export\nthen the docs' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  await tap($, w.clock, 'notes:cli:cli-1')
  await w.clock.settle()
  const f = await noteField(ui, 'cli:cli-1')
  expect([f?.props.label, f?.props.value, f?.props.rows, f?.props.autoFocus]).toEqual(['Note', 'Fix the export\nthen the docs', 4, true])
  expect((await ui.find({ type: 'Box', key: 'note-box:cli:cli-1' }))?.props.backgroundColor).toBe(FIELD)
  expect(asked(w.logs)).toEqual([`ui.focus clidesk ${f?.key}`, `ui.focus clidesk ${f?.key}`])
  // ✎ closes the note field; 🗉 closes ✎'s.
  await tap($, w.clock, 'rename:cli:cli-1')
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  expect(await fieldAt(ui, 'name:cli:cli-1')).toBeDefined()
  await tap($, w.clock, 'notes:cli:cli-1')
  expect(await fieldAt(ui, 'name:cli:cli-1')).toBeUndefined()
  expect(await noteField(ui, 'cli:cli-1')).toBeDefined()
  // A second press closes it.
  await tap($, w.clock, 'notes:cli:cli-1')
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  // Enter saves the text and closes it.
  await tap($, w.clock, 'notes:cli:cli-1')
  await typeIn($, ui, 'note:cli:cli-1', 'Fix the export')
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  expect(w.store.get('notes')).toEqual({ 'cli-1': 'Fix the export' })
  // The pane's close closes it.
  await tap($, w.clock, 'notes:cli:cli-1')
  expect(await noteField(ui, 'cli:cli-1')).toBeDefined()
  expect((await $.command.run({ command: 'clidesk', args: '' } as never)).text).toBe('CliDesk closed.')
  await w.clock.settle()
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
})

test('a change in « Note » is saved at once, no Enter, as typed (spaces and new lines kept), under the session id; the field keeps it through a refresh', async ($, on) => {
  const { ui, store, clock } = await memTab($, on)
  await tap($, clock, 'notes:cli:cli-1')
  await typeIn($, ui, 'note:cli:cli-1', 'Fix', 'change')
  expect(store.get('notes')).toEqual({ 'cli-1': 'Fix' })
  const typed = '  Fix the export\n- then the docs  '
  await typeIn($, ui, 'note:cli:cli-1', typed, 'change')
  expect(store.get('notes')).toEqual({ 'cli-1': typed })
  await clock.advance(61_000) // the store read again
  await clock.settle()
  expect((await noteField(ui, 'cli:cli-1'))?.props.value).toBe(typed)
  expect((await noteAt(ui, 'cli:cli-1')).dim).toBe(false)
  // A session with no history yet: under its session id, not its row key; one field at a time.
  await tap($, clock, 'notes:pid:8585')
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  await typeIn($, ui, 'note:pid:8585', 'zeta', 'change')
  expect(store.get('notes')).toEqual({ 'cli-1': typed, 'cli-z': 'zeta' })
  expect([...store.keys()].sort()).toEqual(['notes']) // nothing else written
})

test('a blank note is deleted; a note over 4,000 characters is saved as its first 4,000', async ($, on) => {
  const w = world(on, pc())
  w.store.set('notes', { 'cli-1': 'old', 'cli-z': 'zeta' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  await tap($, w.clock, 'notes:cli:cli-1')
  await typeIn($, ui, 'note:cli:cli-1', ' \n  ', 'change')
  expect(w.store.get('notes')).toEqual({ 'cli-z': 'zeta' })
  await tap($, w.clock, 'notes:cli:cli-1') // closed: pale, no note
  expect((await noteAt(ui, 'cli:cli-1')).dim).toBe(true)
  await tap($, w.clock, 'notes:cli:cli-1')
  const long = `${'a'.repeat(3999)}bc${'d'.repeat(999)}`
  await typeIn($, ui, 'note:cli:cli-1', long, 'change')
  const saved = (w.store.get('notes') as Record<string, string>)['cli-1']
  expect([long.length, saved?.length, saved?.endsWith('ab')]).toEqual([5000, 4000, true])
})

test('a note saved in another pane for another session, after this pane read the notes, is kept by this pane\'s save', async ($, on) => {
  const w = world(on, pc())
  w.store.set('notes', { 'cli-x': 'x' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  w.store.set('notes', { 'cli-x': 'x', 'cli-z': 'from another pane' }) // another pane, after this one's last read
  await tap($, w.clock, 'notes:cli:cli-1')
  await typeIn($, ui, 'note:cli:cli-1', 'mine', 'change')
  expect(w.store.get('notes')).toEqual({ 'cli-x': 'x', 'cli-z': 'from another pane', 'cli-1': 'mine' })
  expect((await noteAt(ui, 'pid:8585')).dim).toBe(false) // and this pane shows it now
})

test('a store « notes » that is not an object of strings reads as no note: the pane draws, 🗉 pale, its field empty', async ($, on) => {
  const w = world(on, pc())
  w.store.set('notes', ['cli-1', 'Fix'])
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await all(ui)).toContain('harbor plan 7')
  expect((await noteAt(ui, 'cli:cli-1')).dim).toBe(true)
  w.store.set('notes', { 'cli-1': 42, 'cli-x': { text: 'x' }, 'cli-z': 'zeta' })
  await w.clock.advance(61_000) // the store read again
  await w.clock.settle()
  expect([(await noteAt(ui, 'cli:cli-1')).dim, (await noteAt(ui, 'pid:7373')).dim, (await noteAt(ui, 'pid:8585')).dim]).toEqual([true, true, false])
  await tap($, w.clock, 'notes:cli:cli-1')
  expect((await noteField(ui, 'cli:cli-1'))?.props.value).toBe('')
})

test('a note not saved: « Note not saved. » once, the text left in the field', async ($, on) => {
  const { ui, toasts, sys, clock } = await memTab($, on)
  sys.storeFails = true
  await tap($, clock, 'notes:cli:cli-1')
  await typeIn($, ui, 'note:cli:cli-1', 'Fix', 'change')
  await typeIn($, ui, 'note:cli:cli-1', 'Fix the', 'change')
  expect(toasts.filter(t => t === 'Note not saved.')).toEqual(['Note not saved.'])
  expect((await noteField(ui, 'cli:cli-1'))?.props.value).toBe('Fix the')
  expect((await noteAt(ui, 'cli:cli-1')).dim).toBe(false)
})

// A session's note line: its keyed Box (the kit keeps no key on a Text), its text, colour, wrap and indent.
const noteLine = async (ui: Finder, k: string) => {
  const box = await ui.find({ type: 'Box', key: `note-line:${k}` })
  if (!box) return undefined
  const t = box.children[0] as El
  return { text: textOf(t), color: t.props.color, wrap: t.props.wrap, pad: box.props.paddingLeft }
}
// The keyed Boxes of a session block and the lines under it, in drawing order.
const blockKeys = async (ui: Found) =>
  (await ui.findAll({ type: 'Box' })).map(b => String((b as Keyed).key)).filter(k => /^(row|det-box|note-line):/.test(k))

test('a session with a note shows its first non-blank line in grey under line 2, indented as it, one line cut at the pane\'s edge; none with no note, none while its note field is open', async ($, on) => {
  const w = world(on, pc())
  w.store.set('notes', { 'cli-1': '\n  first\nsecond', 'cli-z': `${'z'.repeat(4000)}` })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const pad = (await ui.find({ type: 'Box', key: 'det-box:cli:cli-1' }))?.props.paddingLeft
  expect(await noteLine(ui, 'cli:cli-1')).toEqual({ text: 'first', color: PALETTES.white.MUTE, wrap: 'truncate-end', pad })
  const keys = await blockKeys(ui)
  expect(keys.slice(keys.indexOf('row:cli:cli-1'), keys.indexOf('row:cli:cli-1') + 3)).toEqual(['row:cli:cli-1', 'det-box:cli:cli-1', 'note-line:cli:cli-1'])
  // One line: a note of 4,000 characters on one line is cut at the pane's edge (86 columns inside its margins).
  const long = await noteLine(ui, 'pid:8585')
  expect(long?.text.endsWith('…')).toBe(true)
  expect((long?.pad as number) + (long?.text.length ?? 0)).toBeLessThanOrEqual(rule().length)
  // No note, no line: each line is its own session's.
  expect(keys.filter(k => k.startsWith('note-line:')).sort()).toEqual(['note-line:cli:cli-1', 'note-line:pid:8585'])
  // While its note field is open the line goes; closed, it is back.
  await tap($, w.clock, 'notes:cli:cli-1')
  await w.clock.settle()
  expect(await noteField(ui, 'cli:cli-1')).toBeDefined()
  expect(await noteLine(ui, 'cli:cli-1')).toBeUndefined()
  expect((await noteLine(ui, 'pid:8585'))?.text.startsWith('zzz')).toBe(true)
  await tap($, w.clock, 'notes:cli:cli-1')
  expect((await noteLine(ui, 'cli:cli-1'))?.text).toBe('first')
  expect(HELP.join('\n')).toMatch(/first line shows in grey under the session/) // the guide says so
})

test('🗉, a text typed, Enter: the note line shows its new first line at once, with no refresh', async ($, on) => {
  const w = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await noteLine(ui, 'cli:cli-1')).toBeUndefined()
  await tap($, w.clock, 'notes:cli:cli-1')
  await w.clock.settle()
  await typeIn($, ui, 'note:cli:cli-1', 'Fix the export\nthen the docs')
  await w.clock.settle() // the save and its drawing; no clock advance, so no refresh
  expect(await noteField(ui, 'cli:cli-1')).toBeUndefined()
  expect((await noteLine(ui, 'cli:cli-1'))?.text).toBe('Fix the export')
  await tap($, w.clock, 'notes:cli:cli-1')
  await w.clock.settle()
  await typeIn($, ui, 'note:cli:cli-1', '\nNew first\nFix the export')
  await w.clock.settle()
  expect((await noteLine(ui, 'cli:cli-1'))?.text).toBe('New first')
})

test('an empty session (no title, no request) is not listed and takes no slot; this session stays, ✓ and « this session » even with no memory row', async ($, on) => {
  const vfs = pc()
  vfs.delete(`${HOME}/sessions/6262.json`) // this session's pid file: no memory row for it
  vfs.set(`${HOME}/projects/C--work-vide/vide.jsonl`, { text: jsonl({ id: 'vide', cwd: 'C:\\work\\vide', entry: 'cli', prompt: null }), mtime: NOW - 60_000 })
  vfs.set(`${HOME}/projects/C--work-alpha/self-id.jsonl`, { text: jsonl({ id: 'self-id', cwd: 'C:\\work\\alpha', entry: 'cli', prompt: null }), mtime: NOW - 30_000 })
  // cli-1, cli-2, self-id and 12 more: 15 unfiled, the slots full; « vide » would push the oldest out.
  for (let i = 0; i < 12; i++) vfs.set(`${HOME}/projects/C--work-extra/x${i}.jsonl`, { text: jsonl({ id: `x${i}`, cwd: 'C:\\work\\extra', entry: 'cli', title: `extra ${i}` }), mtime: NOW - (10 + i) * 3600_000 })
  const w = world(on, vfs)
  w.sys.probe = 'not a probe' // every session read is listed: loadCli's slots show
  const { clock } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const t = await all(ui)
  expect(t).toContain('▾ NO GROUP\n(15)') // the 15 slots, « vide » not among them
  expect(await ui.find({ type: 'Button', key: 'rename:cli:vide' })).toBeUndefined()
  expect(await ui.find({ type: 'Box', key: 'row:cli:x11' })).toBeDefined()
  // This session, empty too and with no memory row: line 1 = its folder, ✓, ✎ 🗉 ≡ 🗀, line 2 « this
  // session » (no folder again).
  expect(t).toContain(`✓\nalpha\n✎\n🗉\n≡\n🗀\n${whenText(NOW - 30_000, NOW)} · this session`)
})

test('layout: a blank line above each group row and « Other Claude programs »; no « Move  + group » row; ✎ 🗉 ↗ ≡ 🗀 + pale at rest, ≡ dark while unfolded', async ($, on) => {
  const w = world(on, pc())
  w.store.set('groups', { names: ['G'], assign: {} })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const gap = async (id: string) => (await ui.find({ type: 'Box', key: `fh:${id}` }))?.props.marginTop
  for (const id of ['c:G', 'c:No group']) expect([id, await gap(id)]).toEqual([id, 1])
  expect((await ui.find({ type: 'Box', key: 'other-procs' }))?.props.marginTop).toBe(1)
  expect(await ui.find({ type: 'Box', key: 'term-actions' })).toBeUndefined()
  // Pale at rest (the engine Button's dimColor), their Text still dark ink; ✕ red, never pale.
  const dim = async (key: string) => (await ui.find({ type: 'Button', key }))?.props.dimColor
  for (const key of ['rename:cli:cli-1', 'notes:cli:cli-1', 'open:cli:cli-1', 'details:cli:cli-1', 'file:cli:cli-1', 'plus:No group']) expect([key, await dim(key)]).toEqual([key, true])
  expect(await dim('kill:pid:5151')).toBeUndefined()
  expect(await dim('delgroup:G')).toBeUndefined()
  // ≡ unfolds the details under the block, and is drawn dark while they are open.
  await unfold($, w.clock, 'cli:cli-1')
  expect(await dim('details:cli:cli-1')).toBe(false)
  expect(await ui.find({ type: 'Box', key: 'd-links' })).toBeDefined()
})

test('an empty session that runs now stays listed (line 1 = its folder)', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-vide/vide.jsonl`, { text: jsonl({ id: 'vide', cwd: 'C:\\work\\vide', entry: 'cli', prompt: null }), mtime: NOW - 60_000 })
  vfs.set(`${HOME}/projects/C--work-vide/vide2.jsonl`, { text: jsonl({ id: 'vide2', cwd: 'C:\\work\\vide', entry: 'cli', prompt: null }), mtime: NOW - 90_000 })
  vfs.set(`${HOME}/sessions/7777.json`, { text: JSON.stringify({ pid: 7777, sessionId: 'vide', cwd: 'C:\\work\\vide', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","7777","Console","1","100 K"\r\n'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await titleAt(ui, 'cli:vide'))?.text).toBe('vide')
  expect(await ui.find({ type: 'Box', key: 'row:cli:vide2' })).toBeUndefined() // the same, closed: left out
})

// ---------- Links ----------

const CHAT = [
  { role: 'user' as const, text: 'où ?' },
  { role: 'assistant' as const, text: 'Ancien : https://old.example.com/a' },
  { role: 'user' as const, text: 'et ?' },
  { role: 'assistant' as const, text: 'Voici C:\\docs\\rapport.pdf, C:\\tools\\install.exe, C:\\docs\\absent.txt et https://code.claude.com/docs/en/plugins/mods/reference' },
]

// A history file as Claude Code writes it: one JSON line per message part;
// a prompt's content is its text, a tool result's a list of `tool_result` parts.
const history = (msgs: readonly { role: 'user' | 'assistant'; text: string; toolResults?: unknown[] }[]) =>
  msgs.map(m => (m.role === 'assistant'
    ? JSON.stringify({ type: 'assistant', isSidechain: false, message: { role: 'assistant', content: [{ type: 'text', text: m.text }] } })
    : JSON.stringify({ type: 'user', isSidechain: false, message: { role: 'user', content: m.toolResults ? [{ type: 'tool_result', tool_use_id: 't', content: 'x' }] : m.text } }))).join('\n')

// cli-1 (« harbor plan 7 », C:\work\harbor) with `msgs` in its history; its folder exists.
const HARBOR = `${HOME}/projects/C--work-harbor/cli-1.jsonl`
const chatPc = (msgs: Parameters<typeof history>[0] = CHAT) => {
  const vfs = pc()
  vfs.set(HARBOR, { text: `${jsonl({ id: 'cli-1', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'harbor plan 7' })}\n${history(msgs)}`, mtime: NOW - 2 * 3600_000 })
  vfs.set('C:/work/harbor/PLAN.md', { text: '#', mtime: NOW })
  return vfs
}
// « ≡ » pressed on a session, its readings settled.
const unfold = async ($: Engine, clock: { settle: () => Promise<void> }, key: string) => {
  await $.ui.press({ plugin: PLUGIN, key: `details:${key}` })
  await clock.settle()
  await clock.settle()
}
const linkButtons = async (ui: Found) => (await ui.findAll({ type: 'Button' })).filter(b => String((b as { key?: unknown }).key).startsWith('link:')).map(b => b.text)
const gitRuns = (runs: { argv: readonly string[] }[]) => runs.filter(r => r.argv[0] === 'git')
// A read of a history's tail (its links): not the head (16 KB) nor a title (64 KB) read.
const tailReads = (reads: { path: string; length?: number }[]) => reads.filter(r => r.path.endsWith('.jsonl') && r.length !== 16 * 1024 && r.length !== 64 * 1024)

test('a history file read as messages: main conversation only; tool results do not split an answer; meta, cut and broken lines skipped', () => {
  const text = [
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'first line https://first.example.com' }] } }),
    JSON.stringify({ type: 'user', message: { content: 'q1' } }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'https://think.example.com' }, { type: 'text', text: 'voir https://a.example.com' }] } }),
    JSON.stringify({ type: 'user', isSidechain: true, message: { content: 'a subagent prompt' } }),
    JSON.stringify({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'https://sub.example.com' }] } }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'https://tool.example.com' }] } }),
    JSON.stringify({ type: 'user', isMeta: true, message: { content: [{ type: 'text', text: 'caveat' }] } }),
    '{"type":"assistant","message":{"content":[{"type":"text","text":"broken https://broken.example.com',
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'puis https://b.example.com' }] } }),
    JSON.stringify({ type: 'api-request-blob', content: [{ type: 'text', text: 'https://blob.example.com' }] }),
  ].join('\n')
  // A tail read starts inside a line: its first line goes, even when it happens to be whole.
  const msgs = historyMessages(text, true)
  expect(msgs.map(m => [m.role, m.text, m.toolResults?.length ?? 0])).toEqual([
    ['user', 'q1', 0], ['assistant', 'voir https://a.example.com', 0], ['user', '', 1], ['assistant', 'puis https://b.example.com', 0],
  ])
  // One answer: the tool result and the meta line do not split it.
  expect(answerLinks(msgs)).toEqual([['https://a.example.com', 'https://b.example.com']])
  expect(historyMessages(text)[0]).toEqual({ role: 'assistant', text: 'first line https://first.example.com' }) // read from the start: kept
})

test('a folded session reads no history and runs no git, also on the 30 s and 60 s rounds; unfolded, both are read; folded again, nothing', async ($, on) => {
  const { clock, runs, reads } = world(on, chatPc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  for (const _ of [1, 2]) {
    await clock.advance(31_000)
    await clock.settle()
  }
  expect(tailReads(reads)).toEqual([])
  expect(gitRuns(runs)).toEqual([])
  await unfold($, clock, 'cli:cli-1')
  expect(tailReads(reads).map(r => r.path)).toEqual([HARBOR])
  expect(gitRuns(runs).length).toBe(2) // rev-parse, status
  // The next round past 30 s: git again; the history, unchanged (same size and time), is not read again.
  for (const _ of [1, 2]) {
    await clock.advance(31_000)
    await clock.settle()
  }
  expect(tailReads(reads).length).toBe(1)
  expect(gitRuns(runs).length).toBe(4)
  await unfold($, clock, 'cli:cli-1') // folds it
  for (const _ of [1, 2]) {
    await clock.advance(31_000)
    await clock.settle()
  }
  expect(gitRuns(runs).length).toBe(4)
  expect(tailReads(reads).length).toBe(1)
})

test('an unfolded terminal session: its links, newest answer first (name clickable, address beneath; earlier answers on a press), then its changed files', async ($, on) => {
  const vfs = chatPc()
  vfs.set('C:/work/harbor/docs/new.md', { text: '#', mtime: NOW })
  const { clock, sys, runs } = world(on, vfs)
  sys.git = dir => (dir === 'C:\\work\\harbor' ? { top: 'C:/work', prefix: 'harbor/', status: ' M harbor/PLAN.md\0?? harbor/docs/new.md\0R  harbor/b.md\0harbor/a.md\0' } : 'nogit')
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  expect((await ui.find({ type: 'Button', key: 'details:cli:cli-1' }))?.text).toBe('≡ ')
  expect(await ui.find({ type: 'Box', key: 'd-links' })).toBeUndefined()
  await unfold($, clock, 'cli:cli-1')
  expect((await ui.find({ type: 'Button', key: 'details:cli:cli-1' }))?.props.dimColor).toBe(false) // dark while unfolded
  expect(await linkButtons(ui)).toEqual(['rapport.pdf', 'install.exe', 'absent.txt', 'code.claude.com › reference'])
  const t = await all(ui)
  expect(t).toContain('▾ Links (5)')
  expect(t).toContain('rapport.pdf\nC:\\docs\\rapport.pdf') // the whole path, drawn whole
  expect(t).toContain('https://code.claude.com/docs/en/plugins/mods/reference')
  expect(t).not.toContain('Older answers not read.')
  expect((await ui.find({ type: 'Button', key: 'older-links' }))?.text).toBe('▸ Earlier answers (1)')
  await $.ui.press({ plugin: PLUGIN, key: 'older-links' })
  expect(await ui.find({ type: 'Button', text: 'old.example.com › a' })).toBeDefined()
  // Its files: git in its own folder (argv, never a shell line), paths from that folder.
  expect(gitRuns(runs).map(r => r.argv)).toEqual([
    ['git', '-C', 'C:\\work\\harbor', 'rev-parse', '--show-toplevel', '--show-prefix'],
    ['git', '-C', 'C:\\work\\harbor', 'status', '--porcelain=v1', '-z', '--', '.'],
  ])
  const t2 = await all(ui)
  expect(t2).toMatch(/▾ Links \(5\)[^]*▾ Files \(3\)\n\(root\) \(2\)\nOpen folder\nM\nPLAN\.md\n↗\nR\nb\.md\n↗\ndocs \(1\)\nOpen folder\nA\nnew\.md\n↗\nM modified · A new · D deleted · R renamed/)
  await $.ui.press({ plugin: PLUGIN, key: 'fopen:0' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'C:\\work\\harbor\\PLAN.md', CLIDESK_ARGS: '' })
  await $.ui.press({ plugin: PLUGIN, key: 'fdir:docs' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'C:\\work\\harbor\\docs', CLIDESK_ARGS: '' })
})

test('links of a session, clicks: document → its app, program → Explorer (never run), missing → toast, URL → default browser', async ($, on) => {
  const { runs, toasts, clock } = world(on, chatPc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  await unfold($, clock, 'cli:cli-1')

  await $.ui.press({ plugin: PLUGIN, key: 'link:0:0' })
  expect(runs.at(-1)?.argv[0]).toBe('powershell.exe')
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'C:\\docs\\rapport.pdf', CLIDESK_ARGS: '' })

  await $.ui.press({ plugin: PLUGIN, key: 'link:0:1' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'explorer.exe', CLIDESK_ARGS: '/select,"C:\\tools\\install.exe"' })
  expect(runs.some(r => r.argv.includes('C:\\tools\\install.exe') || r.env?.CLIDESK_FILE === 'C:\\tools\\install.exe')).toBe(false)
  expect(toasts.at(-1)).toBe('Shown in Explorer: CliDesk opens documents only.')

  const before = runs.length
  await $.ui.press({ plugin: PLUGIN, key: 'link:0:2' })
  expect(runs.length).toBe(before)
  expect(toasts.at(-1)).toBe('File not found: C:\\docs\\absent.txt')

  await $.ui.press({ plugin: PLUGIN, key: 'link:0:3' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'https://code.claude.com/docs/en/plugins/mods/reference', CLIDESK_ARGS: '' })
})

// A script reads its values from environment variables: a name the builder does not hand over would
// read empty, and the hook fails open, so nothing else would tell.
test('the link launch and the notification scripts read exactly the variables their builders hand to the process', async ($, on) => {
  const { runs, clock } = world(on, chatPc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  await $.ui.press({ plugin: PLUGIN, key: 'link:0:0' })
  await $.turn.complete({ answer: 'ok', durationMs: 61_000, isAborted: false, turnId: 't', reason: 'answer' } as never)
  await clock.settle()
  for (const script of [LAUNCH_SCRIPT, TOAST_SCRIPT]) {
    const run = runs.find(r => r.argv.at(-1) === script)
    expect(run).toBeDefined()
    const read = [...new Set((script.match(/\$env:[A-Z_]+/g) ?? []).map(x => x.slice('$env:'.length)))].sort()
    expect(read.length).toBeGreaterThan(0)
    expect(read).toEqual(Object.keys(run?.env ?? {}).sort())
  }
})

test('links of a session, click on an address that does not parse: a toast, nothing launched', async ($, on) => {
  const { runs, toasts, clock } = world(on, chatPc([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'Voir `https://exa mple.com/x`' }]))
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  const before = runs.length
  await $.ui.press({ plugin: PLUGIN, key: 'link:0:0' })
  expect(runs.length).toBe(before)
  expect(toasts.at(-1)).toBe('Not a valid web address: https://exa mple.com/x')
})

test('a session from its memory row reads projects/<its folder as a name>/<its id>.jsonl; a folder that is gone says so', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-x/cli-x.jsonl`, { text: `${jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] })}\n${history([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'Voir https://x.example.com/doc' }])}`, mtime: NOW - 60 * DAY })
  const { clock, reads, runs } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  await unfold($, clock, 'cli:cli-x')
  expect(await linkButtons(ui)).toEqual(['x.example.com › doc'])
  expect(tailReads(reads).map(r => r.path)).toEqual([`${HOME}/projects/C--work-x/cli-x.jsonl`])
  // C:\work\x is not on this PC: said, and git is not asked (it would answer « not a repository »).
  expect(await ui.find({ type: 'Text', text: 'Folder not found.' })).toBeDefined()
  expect(gitRuns(runs)).toEqual([])
})

test('a session with no history file: « History not found. », never an empty list', async ($, on) => {
  const vfs = pc()
  const path = `${HOME}/projects/C--work-x/cli-x.jsonl`
  vfs.set(path, { text: jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] }), mtime: NOW - 60 * DAY })
  const { clock } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  vfs.delete(path) // gone since its row was read
  await unfold($, clock, 'cli:cli-x')
  expect(await ui.find({ type: 'Text', text: 'History not found.' })).toBeDefined()
  expect(await all(ui)).not.toMatch(/No link|Links \(0\)/)
})

test('a history over 1 MB: only its last 1 MB is read; « Older answers not read. »', async ($, on) => {
  const old = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: `Ancien https://older.example.com/x ${'z'.repeat(1024 * 1024)}` }] } })
  const vfs = chatPc([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'Récent https://new.example.com/y' }])
  const recent = vfs.get(HARBOR)?.text ?? ''
  const head = jsonl({ id: 'cli-1', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'harbor plan 7' })
  vfs.set(HARBOR, { text: `${head}\n${old}\n${recent.slice(head.length + 1)}`, mtime: NOW - 2 * 3600_000 })
  const size = vfs.get(HARBOR)?.text.length ?? 0
  const { clock, reads } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  expect(tailReads(reads)).toEqual([{ path: HARBOR, offset: size - 1024 * 1024, length: 1024 * 1024 }])
  expect(await linkButtons(ui)).toEqual(['new.example.com › y'])
  expect(await ui.find({ type: 'Button', key: 'older-links' })).toBeUndefined()
  expect(await all(ui)).toContain('▾ Links (1)\nnew.example.com › y\nhttps://new.example.com/y\nOlder answers not read.')
})

test('one session unfolded at a time; two sessions of one folder share its git reading (30 s); a second press folds', async ($, on) => {
  const vfs = chatPc()
  vfs.set(`${HOME}/projects/C--work-harbor/cli-3.jsonl`, { text: jsonl({ id: 'cli-3', cwd: 'C:\\work\\harbor\\', entry: 'cli', title: 'harbor bis' }), mtime: NOW - 3 * 3600_000 })
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-3')
  const { clock, runs } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  expect(gitRuns(runs).length).toBe(2)
  await unfold($, clock, 'cli:cli-3')
  // cli-1 folds (≡ pale again); cli-3's links (none) and its folder's files (same folder: no second git run).
  expect((await ui.find({ type: 'Button', key: 'details:cli:cli-1' }))?.props.dimColor).toBe(true)
  expect((await ui.find({ type: 'Button', key: 'details:cli:cli-3' }))?.props.dimColor).toBe(false)
  expect(await linkButtons(ui)).toEqual([])
  expect(await all(ui)).toMatch(/harbor bis[^]*▾ Links \(0\)\nNo link in the last answer\.\n▾ Files \(0\)\nNo changed file\./)
  expect(gitRuns(runs).length).toBe(2)
  expect((await ui.findAll({ type: 'Box' })).filter(b => (b as { key?: unknown }).key === 'd-files').length).toBe(1)
  await unfold($, clock, 'cli:cli-3')
  expect(await ui.find({ type: 'Box', key: 'd-files' })).toBeUndefined()
})

test('no ✕ on user groups while the projects folder cannot be listed (every group would look empty)', async ($, on) => {
  const vfs = pc()
  for (const k of [...vfs.keys()]) if (k.startsWith(`${HOME}/projects/`)) vfs.delete(k)
  const w = world(on, vfs)
  w.store.set('groups', { names: ['G'], assign: { 'cli-gone': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await ui.find({ type: 'Button', key: 'fold:c:G' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'delgroup:G' })).toBeUndefined()
})

test('link names: a page by its host and last part, a file or folder by its name', () => {
  expect(linkName('https://code.claude.com/docs/en/plugins/mods/reference')).toBe('code.claude.com › reference')
  expect(linkName('https://example.com/')).toBe('example.com')
  expect(linkName('C:\\Users\\me\\report final.docx')).toBe('report final.docx')
  expect(linkName('C:/work/alpha/')).toBe('alpha')
})

// ---------- Under the prompt ----------

// A plugin cannot import another (the test kit refuses a file outside the plugin's folder), so the
// rule is a copy of desktop-gauge's: these are desktop-gauge's own test values (its register.test.ts,
// "cacheLabel"), plus its LOW_MIN edges. Change one plugin's rule → change both, and both tests.
test('cache minutes: desktop-gauge rule — its own test values, 60 min TTL, low at 1-10 min', () => {
  const t0 = NOW
  expect(TTL_MIN).toBe(60)
  expect(minutesLeft(t0, t0)).toBe(60)
  expect(minutesLeft(t0, t0 + 18 * 60_000 + 5_000)).toBe(42)
  expect(minutesLeft(t0, t0 + 60 * 60_000)).toBe(0)
  expect(minutesLeft(t0, t0 + 50 * 60_000)).toBe(10)
  expect(isCacheLow(t0, t0 + 50 * 60_000, false)).toBe(true)
  expect(isCacheLow(t0, t0 + 59 * 60_000 + 59_999, false)).toBe(true)
  expect(isCacheLow(t0, t0 + 49 * 60_000 + 59_999, false)).toBe(false)
  expect(isCacheLow(t0, t0 + 60 * 60_000, false)).toBe(false)
  expect(isCacheLow(t0, t0 + 55 * 60_000, true)).toBe(false)
  expect(isCacheLow(0, t0, false)).toBe(false)
})

test('the status line is left as the user\'s own command draws it: no synthesis line beneath', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'StatusLine', props: { text: 'ligne du script', isManaged: false, isWorking: false, maxRows: 5, columns: 140 } })
  await clock.settle()
  expect((await texts(ui)).join('\n')).not.toMatch(/Contexte|Sessions|Semaine|Cache/)
})

// ---------- Files ----------

test('git status: every letter, a rename keeps its new name, paths from the session root, 50 rows at most', () => {
  const z = ' M sub/a.ts\0A  sub/new.md\0?? sub/notes/\0 D sub/gone.txt\0R  sub/b2.ts\0sub/b.ts\0UU sub/c.ts\0MM sub/d.ts\0'
  const entries = parseGitStatus(z)
  expect(entries.map(e => e.code)).toEqual([' M', 'A ', '??', ' D', 'R ', 'UU', 'MM'])
  expect(entries.map(e => gitLetter(e.code))).toEqual(['M', 'A', 'A', 'D', 'R', 'U', 'M'])
  const { rows, more } = gitRows(entries, 'C:/repo', 'sub/')
  expect(rows.map(r => r.path)).toEqual(['a.ts', 'new.md', 'notes/', 'gone.txt', 'b2.ts', 'c.ts', 'd.ts'])
  expect(rows[0]?.abs).toBe('C:\\repo\\sub\\a.ts')
  expect(rows.filter(r => r.isDeleted).map(r => r.path)).toEqual(['gone.txt'])
  expect(more).toBe(0)
  const many = Array.from({ length: 57 }, (_, i) => ({ code: ' M', path: `f${i}.txt` }))
  const big = gitRows(many, 'C:/repo', '')
  expect(big.rows.length).toBe(50)
  expect(big.more).toBe(7)
})

test('Files by folder: a folder row with its full path, files with their index in the whole list', () => {
  const { rows } = gitRows(parseGitStatus(' M a.ts\0?? docs/notes/\0 M docs/b.md\0 M a2.ts\0'), 'C:/repo', '')
  const folders = gitFolders(rows)
  expect(folders.map(f => [f.dir, f.abs, f.rows.map(x => x.i)])).toEqual([
    ['', 'C:\\repo', [0, 3]],
    ['docs', 'C:\\repo\\docs', [1, 2]],
  ])
  expect(baseName('docs/notes/')).toBe('notes/')
  expect(baseName('docs/b.md')).toBe('b.md')
})

test('files of a session: « + N more » past 50 rows, Open per the link rules (a program is never run), none on a deleted file', async ($, on) => {
  const vfs = chatPc()
  vfs.set('C:/work/harbor/outil.ps1', { text: 'Remove-Item', mtime: NOW })
  const { clock, sys, runs } = world(on, vfs)
  const lines = [' M PLAN.md', '?? outil.ps1', ' D vieux.txt', ...Array.from({ length: 52 }, (_, i) => ` M f${i}.txt`)]
  sys.git = { top: 'C:/work/harbor', prefix: '', status: `${lines.join('\0')}\0` }
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  const t = await all(ui)
  expect(t).toContain('▾ Files (55)\n(root) (50)')
  expect(t).toContain('+ 5 more')
  expect((await exact(ui, 'M'))?.props.color).toBe('#9a6700')
  expect((await exact(ui, 'A'))?.props.color).toBe('#1a7f37')
  expect((await exact(ui, 'D'))?.props.color).toBe('#cf222e')
  expect((await ui.find({ type: 'Button', key: 'fopen:0' }))?.text).toBe('↗ ')
  expect(await ui.find({ type: 'Button', key: 'fopen:2' })).toBeUndefined() // vieux.txt, deleted
  await $.ui.press({ plugin: PLUGIN, key: 'fopen:1' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'explorer.exe', CLIDESK_ARGS: '/select,"C:\\work\\harbor\\outil.ps1"' })
  expect(runs.some(r => r.env?.CLIDESK_FILE === 'C:\\work\\harbor\\outil.ps1')).toBe(false)
  await $.ui.press({ plugin: PLUGIN, key: 'fdir:' })
  expect(runs.at(-1)?.env).toEqual({ CLIDESK_FILE: 'C:\\work\\harbor', CLIDESK_ARGS: '' }) // the folder opens in Explorer
})

test('files of a session: a folder outside git, and no git at all, each say so', async ($, on) => {
  const { clock, sys } = world(on, chatPc())
  sys.git = 'nogit'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:cli-1')
  expect(await ui.find({ type: 'Text', text: 'This folder is not tracked by git' })).toBeDefined()
  sys.git = 'noexe'
  await clock.advance(31_000)
  await clock.settle()
  expect(await ui.find({ type: 'Text', text: 'git not found' })).toBeDefined()
})

test('files of a session with no folder read: « No folder. », git not asked', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-x/nocwd.jsonl`, { text: jsonl({ id: 'nocwd', cwd: '', entry: 'cli', title: 'sans dossier' }), mtime: NOW - 1800_000 })
  const w = world(on, vfs)
  running(w, vfs, 3131, 'nocwd')
  const { clock, runs } = w
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await unfold($, clock, 'cli:nocwd')
  expect(await ui.find({ type: 'Text', text: 'No folder.' })).toBeDefined()
  expect(gitRuns(runs)).toEqual([])
})

// ---------- Memory ----------

test('RAM split: the Desktop app and its engines (by path, or a pid file naming a Desktop session) on one side, the rest terminal', () => {
  const probe = { procs: [
    { pid: 1, ws: 1024 * MB, path: APPEXE },
    { pid: 2, ws: 512 * MB, path: ENGINE },
    { pid: 3, ws: 512 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' }, // hosted by Desktop per its pid file
    { pid: 4, ws: 2048 * MB, path: 'C:\\Users\\me\\.local\\bin\\claude.exe' },
    { pid: 5, ws: 1024 * MB },
  ], free: 5.7 * 1024 * MB }
  const split = ramSplit(probe, [{ pid: 3, sessionId: 's3', host: 'local_x' }, { pid: 4, sessionId: 's4' }])
  expect(split).toEqual({ desktop: 2048 * MB, terminal: 3072 * MB })
})

test('the RAM line fits one line: « RAM: Desktop 2.0, Terminal 3.0, Free 5.7 GB », no Free part when unknown; 46 characters at most with three values of 10 GB or more', () => {
  const GB = 1024 * MB
  expect(memHead(2 * GB, 3 * GB, 5.7 * GB)).toBe('RAM: Desktop 2.0, Terminal 3.0, Free 5.7 GB')
  expect(memHead(2 * GB, 3 * GB, undefined)).toBe('RAM: Desktop 2.0, Terminal 3.0 GB') // Free unknown: no Free part
  expect(memHead(10 * GB, 12.5 * GB, 99.9 * GB)).toBe('RAM: Desktop 10.0, Terminal 12.5, Free 99.9 GB')
  expect(memHead(99.9 * GB, 99.9 * GB, 99.9 * GB).length).toBeLessThanOrEqual(46)
})

test('memory rows: Desktop app summed first, then sessions by size; titles terminal › name › folder; idle time; unknown state', () => {
  const probe = parseProbe(JSON.stringify(PROBE))
  expect(probe?.procs.length).toBe(8)
  expect(parseProbe(JSON.stringify({ procs: { pid: 1, ws: 2, path: 'x' }, free: null }))).toEqual({ procs: [{ pid: 1, ws: 2, path: 'x' }], free: undefined })
  const files = [
    { pid: 4242, sessionId: 'cli-b', host: 'local_b', name: 'old name', status: 'idle', since: NOW - 5 * 60_000 },
    { pid: 5151, sessionId: 'cli-1', cwd: 'C:\\work\\harbor', name: 'harbor-tool', status: 'idle', since: NOW - 125 * 60_000 },
    { pid: 6262, sessionId: 'self-id', cwd: 'C:\\work\\alpha', status: 'busy' },
    { pid: 7373, sessionId: 'cli-x', cwd: 'C:\\work\\x', name: 'nom-du-fichier' },
    { pid: 8585, sessionId: 'cli-z', cwd: 'C:\\work\\zeta', status: 'busy' },
  ]
  const m = memoryRows(probe ?? { procs: [] }, files, 'self-id', {
    cli: f => (f.sessionId === 'cli-1' ? 'harbor plan 7' : undefined),
  })
  expect(m.rows.map(r => [r.title, r.bytes / MB, r.state])).toEqual([
    ['Desktop app', 2200, 'app'],
    ['harbor plan 7', 400, 'idle'],
    ['alpha', 350, 'active'],
    ['old name', 330, 'idle'],
    ['nom-du-fichier', 100, 'unknown'],
    ['zeta', 50, 'active'],
    ['Other Claude programs', 10, 'other'],
  ])
  expect(m.rows.find(r => r.isSelf)?.title).toBe('alpha')
  expect(m.total).toBe(3440 * MB)
  expect(parsePidFile('{"pid":1}')).toBeUndefined()
  expect(bytesText(446 * MB)).toBe('446 MB')
  expect(bytesText(2.44 * 1024 * MB)).toBe('2.4 GB')
})

const memTab = async ($: Engine, on: On, vfs = pc(), live: [number, string][] = []) => {
  const w = world(on, vfs)
  for (const [pid, id] of live) running(w, vfs, pid, id)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  await w.clock.settle()
  const kills = () => w.runs.filter(r => r.argv[0] === 'taskkill')
  return { ...w, ui, kills, vfs }
}

test('memory under each open session: size, cache in words, « this session »; ✕ (Close) only on resting others', async ($, on) => {
  const { ui } = await memTab($, on)
  const t = await all(ui)
  // The ✎ 🗉 ↗ ≡ 🗀 ✕ buttons sit between a title and its memory line (their text is drawn as Text).
  expect(t).toMatch(/harbor plan 7\n✎\n🗉\n↗\n≡\n🗀\n✕\n400 MB · cache 23 min/) // desktop-gauge's store: 37 min ago
  expect((await exact(ui, ' · cache 23 min'))?.props.color).toBe('#59636e') // grey: not low
  // Open with no history file yet: « New session », the same block, ✎ 🗉 🗀 only (no history to
  // copy or read); grey line = folder · RAM · the time its pid file gives (none when it gives none).
  expect(t).toMatch(new RegExp(`✓\\nNew session\\n✎\\n🗉\\n🗀\\nalpha · 350 MB · ${whenText(NOW, NOW)} · this session`))
  expect(t).toMatch(/○\nNew session\n✎\n🗉\n🗀\nx · 100 MB\n/)
  expect(t).toMatch(new RegExp(`●\\nNew session\\n✎\\n🗉\\n🗀\\nzeta · 50 MB · ${whenText(NOW, NOW)}\\n`))
  expect(await ui.find({ type: 'Button', key: 'open:pid:8585' })).toBeUndefined()
  // claude.exe with no pid file: one grey line after the groups, its memory, no count.
  expect(t.endsWith('x · 100 MB\nOther Claude programs: 10 MB')).toBe(true) // the last line (Help is on the settings page)
  expect(t.split('harbor plan 7').length).toBe(2) // listed once
  expect(t).not.toContain('Beta live') // a Desktop-hosted engine: left to the Desktop app
  expect(t).not.toMatch(/au repos|active|· \?/) // no rest state, only memory and cache

  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'kill:pid:4242' })).toBeUndefined() // Desktop-hosted: not listed
  expect(await ui.find({ type: 'Button', key: 'kill:pid:6262' })).toBeUndefined() // this session, though idle
  expect(await ui.find({ type: 'Button', key: 'kill:pid:7373' })).toBeUndefined() // state unknown
  expect(await ui.find({ type: 'Button', key: 'kill:pid:8585' })).toBeUndefined() // working
  expect(await ui.find({ type: 'Button', key: 'kill:app' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'kill:other' })).toBeUndefined()
  // A red ✕, still the « Close » button.
  const close = await ui.find({ type: 'Button', key: 'kill:pid:5151' })
  expect([close?.text, close?.props.label]).toEqual(['✕ ', 'Close'])
  expect((await exact(ui, '✕'))?.props.color).toBe('#cf222e')
})

test('/panneau memoire (or memory) still opens the pane, on Sessions', async ($, on) => {
  const { opened, clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const r = await $.command.run({ command: 'panneau', args: 'memoire' } as never)
  await clock.settle()
  expect(r.text).toBe('CliDesk opened.')
  expect(opened).toEqual(['clidesk'])
})

test('Close: nothing ends before « Yes, close »; Cancel ends nothing; yes ends that process tree', async ($, on) => {
  const { ui, kills, toasts, clock } = await memTab($, on)
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
  expect(kills()).toEqual([])
  expect(await ui.find({ type: 'Text', text: /Close “harbor plan 7”\? Work in progress would be lost; the history stays on disk\./ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Desktop app will show/ })).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'killno:pid:5151' })
  expect(kills()).toEqual([])
  expect(await ui.find({ type: 'Button', key: 'killyes:pid:5151' })).toBeUndefined()

  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
  await $.ui.press({ plugin: PLUGIN, key: 'killyes:pid:5151' })
  await clock.settle()
  expect(kills().map(k => k.argv)).toEqual([['taskkill', '/PID', '5151', '/T', '/F']])
  expect(toasts.at(-1)).toBe('“harbor plan 7” closed.')
})

test('Close re-checks just before: a session that woke, changed, or vanished is left alone', async ($, on) => {
  const { ui, kills, toasts, clock, vfs, sys } = await memTab($, on)
  const file = `${HOME}/sessions/5151.json`
  const original = vfs.get(file)?.text ?? ''
  const cases: [string, () => void][] = [
    ['busy', () => vfs.set(file, { text: original.replace('"idle"', '"busy"'), mtime: NOW })],
    ['other session', () => vfs.set(file, { text: original.replace('"cli-1"', '"cli-new"'), mtime: NOW })],
    ['file gone', () => vfs.delete(file)],
    ['process gone', () => { sys.probe = { ...PROBE, procs: PROBE.procs.filter(p => p.pid !== 5151) } }],
    ['pid now a Desktop app process', () => { sys.probe = { ...PROBE, procs: PROBE.procs.map(p => (p.pid === 5151 ? { ...p, path: APPEXE } : p)) } }],
  ]
  for (const [, change] of cases) {
    vfs.set(file, { text: original, mtime: NOW })
    sys.probe = PROBE
    await clock.advance(31_000) // the memory is read again (every 30 s while the pane is open)
    await clock.settle()
    await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:5151' })
    expect(await ui.find({ type: 'Button', key: 'killyes:pid:5151' })).toBeDefined()
    change()
    await $.ui.press({ plugin: PLUGIN, key: 'killyes:pid:5151' })
    await clock.settle()
    expect(kills()).toEqual([])
    expect(toasts.at(-1)).toBe('The session changed: nothing was closed.')
  }
})

test('Close names a session by the title its row shows: « New session » for one with no history file, in the question and the toast', async ($, on) => {
  const vfs = pc()
  // x runs at rest with no history file yet: its pid file names it « nom-du-fichier », its row « New session ».
  vfs.set(`${HOME}/sessions/7373.json`, { text: JSON.stringify({ pid: 7373, sessionId: 'cli-x', cwd: 'C:\\work\\x', name: 'nom-du-fichier', status: 'idle', statusUpdatedAt: NOW, entrypoint: 'cli' }), mtime: NOW })
  const { ui, kills, toasts, clock } = await memTab($, on, vfs)
  expect((await titleAt(ui, 'pid:7373'))?.text).toBe('New session')
  await $.ui.press({ plugin: PLUGIN, key: 'kill:pid:7373' })
  expect(await ui.find({ type: 'Text', text: /Close “New session”\?/ })).toBeDefined()
  await $.ui.press({ plugin: PLUGIN, key: 'killyes:pid:7373' })
  await clock.settle()
  expect(kills().map(k => k.argv)).toEqual([['taskkill', '/PID', '7373', '/T', '/F']])
  expect(toasts.at(-1)).toBe('“New session” closed.')
})

test('memory probe unreadable: « Memory unavailable » under the title, the sessions still listed', async ($, on) => {
  const w = world(on, pc())
  w.sys.probe = 'pas du json'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect(await ui.find({ type: 'Text', text: 'Memory unavailable' })).toBeDefined()
  expect(await all(ui)).toContain('▾ NO GROUP\n(2)') // not known: every session read listed
  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeUndefined()
})

// The button above the prompt, mounted beside the pane: its label.
const bandText = async ($: Engine, clock: { settle: () => Promise<void> }) => {
  const band = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'AbovePrompt', props: BAND })
  await clock.settle()
  return (await band.find({ type: 'Button', key: 'open-pane' }))?.text
}

test('a live session whose pid file does not parse: « Open sessions unknown », every session read listed, no ✕ from that file, no count on the button', async ($, on) => {
  const vfs = pc()
  // harbor's live process (in tasklist and the memory probe), its session id under another name.
  vfs.set(`${HOME}/sessions/5151.json`, { text: JSON.stringify({ pid: 5151, sessionUuid: 'cli-1', cwd: 'C:\\work\\harbor', status: 'idle', entrypoint: 'cli' }), mtime: NOW })
  const w = world(on, vfs)
  w.sys.tasklist += '"claude.exe","5151","Console","1","400 K"\r\n'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect((await exact(ui, 'Open sessions unknown'))?.props.color).toBe(PALETTES.white.WARN)
  expect(t.indexOf('Open sessions unknown')).toBeLessThan(t.indexOf(rule())) // in the head, above the rule
  expect((await titleAt(ui, 'cli:cli-1'))?.text).toBe('harbor plan 7') // its history row
  expect(t).toContain('“bonjour”') // a recent session with no process: listed while unknown
  expect(await ui.find({ type: 'Button', key: 'kill:pid:5151' })).toBeUndefined()
  expect(t).not.toContain('Session histories unavailable')
  expect(await bandText($, w.clock)).toBe('▤ CliDesk')
})

test('the projects folder cannot be listed: « Session histories unavailable », RAM line hidden or not; the open sessions still listed from their memory rows', async ($, on) => {
  const w = world(on, pc())
  w.sys.unlisted.push(`${HOME}/projects`)
  w.store.set('settings', { background: 'white', launch: 'ask', ram: 'hidden' })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect((await exact(ui, 'Session histories unavailable'))?.props.color).toBe(PALETTES.white.WARN)
  expect(t.startsWith(`${TITLE_TEXT}\nSession histories unavailable\n${rule()}\n`)).toBe(true) // no RAM line, the line still drawn
  expect((await titleAt(ui, 'cli:cli-1'))?.text).toBe('harbor plan 7') // from its memory row: its history found by its id
  expect(t).not.toContain('Open sessions unknown')
})

test('tasklist answering an error code and the memory probe unreadable: « Open sessions unknown », every session read listed, no count on the button', async ($, on) => {
  const w = world(on, pc())
  w.sys.tasklistCode = 1
  w.sys.probe = 'pas du json'
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect(t).toContain('Memory unavailable\nOpen sessions unknown')
  expect(t).toContain('▾ NO GROUP\n(2)') // not known: every session read listed
  expect(await bandText($, w.clock)).toBe('▤ CliDesk')
})

test('tasklist failing alone: the memory probe still knows the open sessions: no line, a session with no process left out, the count shown', async ($, on) => {
  const w = world(on, pc())
  w.sys.tasklistCode = 1
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  const t = await all(ui)
  expect(t).not.toContain('Open sessions unknown')
  expect(t).toContain('harbor plan 7')
  expect(t).not.toContain('“bonjour”') // cli-2: no process
  // The probe's pid files: 5151, 6262, 7373, 8585 (4242 is a Desktop-hosted engine: not counted).
  expect(await bandText($, w.clock)).toBe('▤ CliDesk · 4')
})

// ---------- Notification ----------

test('notification: main turns of 60 s or more only, not subagents, not a turn the user stopped', () => {
  expect(shouldNotify({ durationMs: 60_000 })).toBe(true)
  expect(shouldNotify({ durationMs: 59_999 })).toBe(false)
  expect(shouldNotify({ durationMs: 90_000, agentId: 'a1' })).toBe(false)
  expect(shouldNotify({ durationMs: 90_000, isAborted: true })).toBe(false)
})

test('a long main turn raises one Windows notification « Claude finished: <title> »; a short or subagent turn none', async ($, on) => {
  const { runs, notifies, clock, store } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const toastRuns = () => runs.filter(r => r.env?.CLIDESK_TEXT !== undefined)
  const end = (o: object) => $.turn.complete({ answer: 'ok', durationMs: 61_000, isAborted: false, turnId: 't', reason: 'answer', ...o } as never)
  await end({ durationMs: 30_000 })
  await end({ agentId: 'sub-1' })
  await clock.settle()
  expect(notifies).toEqual([])
  expect(toastRuns()).toEqual([])
  await end({})
  await clock.settle()
  expect(notifies).toEqual(['Claude finished: alpha'])
  // ui.notify found no channel (Windows Terminal): Windows' own toast, text in variables.
  expect(toastRuns().map(r => r.env)).toEqual([{ CLIDESK_TITLE: 'Claude Code', CLIDESK_TEXT: 'Claude finished: alpha' }])
  // A name given in CliDesk wins, read from the store even with no pane ever opened.
  store.set('names', { 'self-id': 'Mon nom' })
  await end({})
  await clock.settle()
  expect(notifies.at(-1)).toBe('Claude finished: Mon nom')
})

test('cache of an open session: desktop-gauge store first; else cold only when resting 60 min or more', () => {
  const base = { key: 'pid:1', title: 't', bytes: 1, pid: 1, isSelf: false, isDesktopHosted: false }
  const store = new Map([['known', NOW - 37 * 60_000]])
  expect(cacheLast({ ...base, sessionId: 'known', state: 'idle', idleSince: NOW - 300 * 60_000 }, store, NOW)).toBe(NOW - 37 * 60_000)
  const old = { ...base, sessionId: 'gone', state: 'idle' as const, idleSince: NOW - 289 * 60_000 }
  expect(cacheLast(old, store, NOW)).toBe(old.idleSince) // purged from the store, resting 4 h 49: cold
  expect(cacheLast({ ...old, idleSince: NOW - 59 * 60_000 }, store, NOW)).toBeUndefined() // could still be warm
  expect(cacheLast({ ...old, state: 'active' }, store, NOW)).toBeUndefined()
  expect(cacheLeftText(NOW - 37 * 60_000, NOW)).toBe('cache 23 min')
  expect(cacheLeftText(NOW - 70 * 60_000, NOW)).toBe('cache cold')
})

test('/panneau words, English or French: singular, plural, accents, capitals, short starts', () => {
  for (const w of ['files', 'file', 'Files', 'fil', 'fichier', 'fichiers', 'FICH', 'fic']) expect(tabFor(w)).toBe('files')
  for (const w of ['links', 'link', 'lien', 'liens', 'Lien']) expect(tabFor(w)).toBe('links')
  for (const w of ['session', 'sessions', 'ses', 'memory', 'mémoire', 'memoire', 'Mémoires', 'mém']) expect(tabFor(w)).toBe('sessions')
  expect(tabFor('')).toBeUndefined()
  expect(tabFor('  ')).toBeUndefined()
  expect(tabFor('fi')).toBe('unknown')
  expect(tabFor('blabla')).toBe('unknown')
})

// This session (self-id, C:\work\alpha) with a history: a terminal row of its own.
const selfPc = () => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-alpha/self-id.jsonl`, { text: `${jsonl({ id: 'self-id', cwd: 'C:\\work\\alpha', entry: 'cli', title: 'moi' })}\n${history([{ role: 'user', text: 'lien ?' }, { role: 'assistant', text: 'https://self.example.com/p' }])}`, mtime: NOW - 600_000 })
  return vfs
}

test('/panneau with a word never closes the pane; « sessions » opens it; an unknown word says which words work', async ($, on) => {
  const { opened, clock } = world(on, selfPc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await $.command.run({ command: 'panneau', args: '' } as never)
  await clock.settle()
  const second = await $.command.run({ command: 'panneau', args: 'sessions' } as never)
  await clock.settle()
  expect(second.text).toBe('CliDesk opened.')
  expect(opened).toContain('clidesk') // still open (the mock records each open)
  const ui = await mount($, clock)
  expect(await ui.find({ type: 'Box', key: 'd-links' })).toBeUndefined() // nothing unfolded
  const third = await $.command.run({ command: 'panneau', args: 'n importe quoi' } as never)
  await clock.settle()
  expect(third.text).toContain('Unknown word “n importe quoi”: /clidesk links, files or sessions.')
  expect(opened).toContain('clidesk')
  const last = await $.command.run({ command: 'panneau', args: '' } as never)
  expect(last.text).toBe('CliDesk closed.')
  await clock.settle()
})

// Both names reach the one handler: /clidesk, and /panneau kept.
for (const command of ['clidesk', 'panneau']) {
  for (const word of ['links', 'files']) {
    test(`/${command} ${word} opens the pane with this session's links and files unfolded`, async ($, on) => {
      const { opened, clock } = world(on, selfPc())
      await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
      const res = await $.command.run({ command, args: word } as never)
      await clock.settle()
      expect(res.text).toBe('CliDesk opened.')
      expect(opened).toEqual(['clidesk'])
      const ui = await mount($, clock)
      await clock.settle()
      expect((await ui.find({ type: 'Button', key: 'details:cli:self-id' }))?.props.dimColor).toBe(false) // ≡ dark: unfolded
      expect(await linkButtons(ui)).toEqual(['self.example.com › p'])
      expect(await ui.find({ type: 'Box', key: 'd-files' })).toBeDefined()
      expect((await $.command.run({ command, args: '' } as never)).text).toBe('CliDesk closed.')
      await clock.settle()
    })
  }
}

test('the end of a turn reads this session\'s links again when it is the one unfolded; not another session\'s', async ($, on) => {
  const vfs = selfPc()
  const { clock, reads } = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  await $.command.run({ command: 'clidesk', args: 'links' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  expect(await linkButtons(ui)).toEqual(['self.example.com › p'])
  const path = `${HOME}/projects/C--work-alpha/self-id.jsonl`
  const grow = (link: string, mtime: number) => vfs.set(path, { text: `${vfs.get(path)?.text}\n${history([{ role: 'user', text: 'encore' }, { role: 'assistant', text: link }])}`, mtime })
  grow('https://next.example.com/q', NOW + 1000)
  await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  await clock.settle()
  expect(await linkButtons(ui)).toEqual(['next.example.com › q'])
  // Another session unfolded: the end of this session's turn reads no history.
  await unfold($, clock, 'cli:cli-1')
  const before = tailReads(reads).length
  grow('https://later.example.com/r', NOW + 2000)
  await $.turn.complete({ answer: 'ok', durationMs: 1000, isAborted: false, turnId: 't2', reason: 'answer' } as never)
  await clock.settle()
  expect(tailReads(reads).length).toBe(before)
})

// ---------- Open sessions only, and the model·effort tag ----------

test('the list rule: this session, a running id or a memory row; every session listed until both reads answered (each alone pending or failed)', () => {
  const r = { key: 'cli:a', title: 'a', cwd: '', cli: 'a', last: 0 }
  const mem = [{ key: 'pid:1', title: 'x', bytes: 1, state: 'idle' as const, pid: 1, sessionId: 'm', isSelf: false, isDesktopHosted: false }]
  const base = { selfId: 'self', running: new Set<string>(), mem, memState: 'ok' as const, liveKnown: true }
  expect(isListed(r, base)).toBe(false) // no process
  expect(isListed({ ...r, cli: 'self' }, base)).toBe(true) // this session
  expect(isListed(r, { ...base, running: new Set(['a']) })).toBe(true) // a live pid file
  expect(isListed({ ...r, cli: 'm' }, base)).toBe(true) // a memory row
  // Not judged while either read loads or failed: the memory read alone, the pid files alone.
  for (const memState of ['loading', 'error'] as const) expect([memState, isListed(r, { ...base, memState })]).toEqual([memState, true])
  expect(isListed(r, { ...base, liveKnown: false })).toBe(true)
  expect(isListed(r, { ...base, liveKnown: false, memState: 'loading' })).toBe(true)
})

test('open sessions only: no « Closed sessions », no ⧉, no « ⌕ Filter », no « Other open », no « No terminal session » line', async ($, on) => {
  const { clock } = world(on, pc())
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, clock)
  await clock.settle()
  const t = await all(ui)
  for (const gone of ['Closed sessions', '⧉', '⌕', 'Filter', 'Other open', 'No terminal session', 'more']) expect([gone, t.includes(gone)]).toEqual([gone, false])
  const keys = (await ui.findAll({ type: 'Button' })).map(b => String(b.key))
  expect(keys.filter(k => /^(copy:|filter|fold:closed|fold:top:other|more-closed|fork:|anyway:)/.test(k))).toEqual([])
  expect(await ui.find({ type: 'Input', key: 'filter' })).toBeUndefined()
  // Help says how to reopen an old conversation, and that ↗ opens a copy.
  expect(HELP.join('\n')).toContain('claude --resume')
  expect(HELP.join('\n')).toMatch(/↗ opens a copy/)
  expect(HELP.join('\n')).not.toMatch(/⧉|× closed|Closed sessions|Filter|Desktop groups|\+ group/)
})

test('open sessions with no history yet join their group by id, else « No group », as « New session »; a Desktop-hosted engine is not listed', async ($, on) => {
  const vfs = pc()
  // A running engine of the Desktop app (its pid file names a Desktop session): left to the Desktop app.
  vfs.set(`${HOME}/sessions/4343.json`, { text: JSON.stringify({ pid: 4343, sessionId: 'cli-c', hostSessionId: 'local_c', cwd: 'C:\\work\\gamma', status: 'idle', entrypoint: 'claude-desktop' }), mtime: NOW })
  const w = world(on, vfs)
  w.sys.probe = { ...PROBE, procs: [...PROBE.procs, { pid: 4343, ws: 20 * MB, path: ENGINE }] }
  w.store.set('groups', { names: ['G'], assign: { 'cli-z': 'G' } })
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  let t = await all(ui)
  // cli-z, filed by id in G, runs with no history: G drawn, counting it; ✕ not offered.
  expect(t).toContain('▸ G\n(1)')
  expect(await ui.find({ type: 'Button', key: 'delgroup:G' })).toBeUndefined()
  expect(t).toContain('▾ NO GROUP\n(3)\n+') // cli-1, then this session, x
  expect(t).not.toContain('gamma')
  expect(await ui.find({ type: 'Box', key: 'row:pid:4343' })).toBeUndefined()
  await $.ui.press({ plugin: PLUGIN, key: 'fold:c:G' })
  t = await all(ui)
  expect(t).toMatch(new RegExp(`▾ G\\n\\(1\\)\\n●\\nNew session\\n✎\\n🗉\\n🗀\\nzeta · 50 MB · ${whenText(NOW, NOW)}`))
  expect(seen(await ui.find({ type: 'Box', key: 'acts:pid:8585' }))).toBe('✎🗉🗀') // no ↗ ≡: no history yet
})

test('model·effort tag: « O5.5·H »; family initial and major.minor; effort L M H X Max; another shape or none → no tag', () => {
  expect(tagOf('claude-opus-5-5', 'high')).toBe('O5.5·H')
  expect(tagOf('claude-opus-5-5', 'xhigh')).toBe('O5.5·X')
  expect(tagOf('claude-haiku-4-5-20251001', 'max')).toBe('H4.5·Max')
  expect(tagOf('claude-sonnet-5-5', 'medium')).toBe('S5.5·M')
  expect(tagOf('claude-opus-5-5', 'low')).toBe('O5.5·L')
  expect(tagOf('claude-opus-5-5', undefined)).toBe('O5.5') // a model with no effort
  expect(tagOf('claude-opus-5-5', 'turbo')).toBe('O5.5') // an effort not known: no effort part
  expect(tagOf('<synthetic>', 'high')).toBeUndefined()
  expect(tagOf(undefined, 'high')).toBeUndefined()
  expect(tagOf('claude-sonnet-4-20250514', 'high')).toBeUndefined() // a dated minor: another shape
  // From a history tail: the last model that makes a tag (an error's <synthetic> line comes after
  // it), the last `output_config` effort; a cut first line still counts; a quoted text never.
  const tail = [
    'xt":"x"},"model":"claude-haiku-4-5-20251001"}',
    JSON.stringify({ type: 'api-request', params: { model: 'claude-opus-5-5', output_config: { effort: 'high' } } }),
    JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: '"model":"claude-sonnet-5-5" "output_config":{"effort":"low"}' }] } }),
    JSON.stringify({ type: 'api-request', params: { model: 'claude-opus-5-5', output_config: { effort: 'xhigh' } } }),
    JSON.stringify({ type: 'assistant', message: { model: '<synthetic>', content: [] } }),
  ].join('\n')
  expect(tagIn(tail)).toBe('O5.5·X')
  expect(tagIn(tail.split('\n')[0] as string)).toBe('H4.5')
  expect(tagIn('{"type":"user","message":{"content":"hi"}}')).toBeUndefined()
})

test('the tag first on grey line 2: a terminal session from its history tail (a listed row, one from its memory row), none when unknown', async ($, on) => {
  const vfs = pc()
  const harbor = `${HOME}/projects/C--work-harbor/cli-1.jsonl`
  vfs.set(harbor, { text: [jsonl({ id: 'cli-1', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'harbor plan 7' }), JSON.stringify({ type: 'api-request', params: { model: 'claude-sonnet-5-5', output_config: { effort: 'medium' } } }), JSON.stringify({ type: 'assistant', message: { model: 'claude-sonnet-5-5', content: [] } })].join('\n'), mtime: NOW - 2 * 3600_000 })
  vfs.set(`${HOME}/projects/C--work-x/cli-x.jsonl`, { text: [jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] }), JSON.stringify({ type: 'api-request', params: { model: 'claude-opus-5-5', output_config: { effort: 'xhigh' } } })].join('\n'), mtime: NOW - 60 * DAY })
  const w = world(on, vfs)
  running(w, vfs, 3131, 'cli-2')
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await detAt(ui, 'cli:cli-1'))?.text).toBe(`S5.5·M · 400 MB · cache 23 min · ${whenText(NOW - 2 * 3600_000, NOW)}`)
  expect((await detAt(ui, 'cli:cli-x'))?.text).toBe('O5.5·X · 100 MB') // from its memory row: no time in its pid file
  expect((await detAt(ui, 'cli:cli-2'))?.text).toBe(`essai · ${whenText(NOW - 5 * 3600_000, NOW)}`) // no model in its history: line 2 as before
  expect((await detAt(ui, 'pid:6262'))?.text).toMatch(/^alpha · 350 MB/) // no history at all: no tag
})

// A young session's history as it is written: its request (model and effort), its answer (model), then
// one large record (a prompt snapshot) and a few small lines.
const K64 = 64 * 1024
const REQUEST = JSON.stringify({ type: 'api-request', params: { model: 'claude-opus-5-5', output_config: { effort: 'high' } } })
const ANSWER = JSON.stringify({ type: 'assistant', isSidechain: false, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }] } })
const EFFORT_ONLY = JSON.stringify({ type: 'api-request', params: { output_config: { effort: 'high' } } })
const SNAPSHOT = JSON.stringify({ isSidechain: false, attachment: { type: 'prompt_snapshot', systemPrompt: 's'.repeat(160 * 1024) } })
const LAST = JSON.stringify({ type: 'system', subtype: 'turn_duration', durationMs: 1200 })
// One JSON line of exactly `n` characters.
const padLine = (n: number) => {
  const head = '{"type":"progress","data":"'
  return `${head}${'p'.repeat(n - head.length - 2)}"}`
}
const harborHead = () => jsonl({ id: 'cli-1', cwd: 'C:\\work\\harbor', entry: 'cli', title: 'harbor plan 7' })
const harborLine2 = `O5.5·H · 400 MB · cache 23 min · ${whenText(NOW - 2 * 3600_000, NOW)}`

test('the tag of a young session: its model and effort before a 160 KB record are read back from the end', async ($, on) => {
  const vfs = pc()
  const text = [harborHead(), REQUEST, ANSWER, SNAPSHOT, LAST].join('\n')
  expect(text.length - text.lastIndexOf('claude-opus')).toBeGreaterThan(160 * 1024) // beyond the 64 KB tail
  vfs.set(`${HOME}/projects/C--work-harbor/cli-1.jsonl`, { text, mtime: NOW - 2 * 3600_000 })
  const w = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await detAt(ui, 'cli:cli-1'))?.text).toBe(harborLine2)
})

test('the tag read back: a model and an effort each cut by a 64 KB step are still found', async ($, on) => {
  const vfs = pc()
  // From the end: the snapshot; the effort's record cut at 3 × 64 KB from the end; the model's record cut at
  // 4 × 64 KB.
  const end = `\n${SNAPSHOT}\n${LAST}`
  const inEffort = EFFORT_ONLY.indexOf('"effort"') + 4
  const pad2 = 3 * K64 - end.length - 1 - (EFFORT_ONLY.length - inEffort)
  const inModel = ANSWER.indexOf('claude-opus') + 5
  const pad1 = 4 * K64 - (ANSWER.length - inModel) - 3 - EFFORT_ONLY.length - pad2 - end.length
  const text = `${[harborHead(), ANSWER, padLine(pad1), EFFORT_ONLY, padLine(pad2)].join('\n')}${end}`
  const cut = (needle: string, back: number) => {
    const at = text.lastIndexOf(needle)
    const step = text.length - back
    return at < step && step < at + needle.length
  }
  expect([cut('"effort":"high"', 3 * K64), cut('"model":"claude-opus-5-5"', 4 * K64)]).toEqual([true, true])
  vfs.set(`${HOME}/projects/C--work-harbor/cli-1.jsonl`, { text, mtime: NOW - 2 * 3600_000 })
  const w = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await detAt(ui, 'cli:cli-1'))?.text).toBe(harborLine2)
})

test('the tag is read back 1 MB at most: a model and an effort further back give no tag, and no read of that history starts earlier', async ($, on) => {
  const vfs = pc()
  // An open session past 30 days (drawn from its memory row, pid 7373), its title in its tail.
  const path = `${HOME}/projects/C--work-x/cli-x.jsonl`
  const text = [jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli' }), REQUEST, ANSWER, ...Array.from({ length: 17 }, () => padLine(K64)), JSON.stringify({ type: 'custom-title', customTitle: 'x far' })].join('\n')
  expect(text.length - text.lastIndexOf('"effort"')).toBeGreaterThan(MB)
  vfs.set(path, { text, mtime: NOW - 60 * DAY })
  const w = world(on, vfs)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  const ui = await mount($, w.clock)
  await w.clock.settle()
  expect((await titleAt(ui, 'cli:cli-x'))?.text).toBe('x far')
  expect((await detAt(ui, 'cli:cli-x'))?.text).toBe('100 MB') // no tag
  const reads = w.reads.filter(r => r.path === path)
  expect(reads.length).toBeGreaterThan(0)
  for (const r of reads) expect([r.offset, (r.offset ?? 0) >= text.length - MB]).toEqual([r.offset, true])
})

// ---------- Settings page ----------

const settingsWorld = async ($: Engine, on: On, stored?: unknown, vfs = pc()) => {
  const w = world(on, vfs)
  if (stored !== undefined) w.store.set('settings', stored)
  await $.session.start({ source: 'startup', cwd: 'C:/work' } as never)
  return w
}
// Every Text's colour, keyed by its text (the visible ones).
// Every Text's colour, but on the inverse strip, where a Text names none (as `allDark`).
const colours = async (ui: Found & Finder) => {
  const ts = await paneTexts(ui)
  for (const t of ts.filter(x => x.strip)) expect([t.text, t.color]).toEqual([t.text, undefined])
  expect(ts.length).toBe((await ui.findAll({ type: 'Text' })).length)
  return ts.filter(x => !x.strip).map(t => ({ text: t.text, color: String(t.color) }))
}

test('⚙ swaps the list for the settings page and back: title and RAM line on both; labels « Settings » / « Back to sessions »', async ($, on) => {
  const w = await settingsWorld($, on)
  const ui = await mount($, w.clock)
  const gear = () => ui.find({ type: 'Button', key: 'settings' })
  expect((await gear())?.props.label).toBe('Settings')
  expect((await gear())?.props.dimColor).toBe(true) // pale at rest like ✎ ↗ ≡
  expect(await all(ui)).toContain('▾ NO GROUP')
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  const t = await all(ui)
  expect(t.startsWith(`${TITLE_TEXT}\nRAM: Desktop 2.5, Terminal 0.9, Free 11.0 GB\n${rule()}\nSETTINGS\n`)).toBe(true)
  expect(t).toContain('\nSETTINGS\nBackground\n◉ White\n○ Cream\n○ Green\n○ Dark\n↗ and + open\n◉ Always ask\n○ Always split right\n○ Always split left\n○ Always split down\n○ Always split up\n○ Always new tab\n○ Always new window\nRAM line\n◉ Shown\n○ Hidden\nUSER GUIDE\n')
  // Each setting's name underlined on its own line, its choices one step in.
  for (const name of ['Background', '↗ and + open', 'RAM line']) expect([name, (await exact(ui, name))?.props.underline]).toEqual([name, true])
  expect(t).not.toContain('▾ NO GROUP')
  expect(t).not.toContain('harbor plan 7')
  expect(await ui.find({ type: 'Button', key: 'fold:c:No group' })).toBeUndefined()
  expect((await gear())?.props.label).toBe('Back to sessions')
  expect((await gear())?.props.dimColor).toBe(false)
  const card = (await ui.find({ type: 'Box', key: 'tip:settings' }))?.children[1] as El
  expect(textOf(card)).toBe('Back to sessions')
  // The six launch places in two columns: 4 + 20 + 4 + 19 fits a 48-column body.
  expect((await ui.find({ type: 'Box', key: 'line:launch:1' }))?.props.paddingLeft).toBe(2)
  expect((await ui.find({ type: 'Box', key: 'line:launch:1' }))?.props.columnGap).toBe(4)
  expect((await ui.find({ type: 'Box', key: 'cell:launch:right' }))?.props.width).toBe(20)
  expect(seen(await ui.find({ type: 'Box', key: 'line:launch:1' }))).toBe('○ Always split right○ Always split left')
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  expect(await all(ui)).toContain('▾ NO GROUP')
  expect(w.store.get('settings')).toBeUndefined() // the page shown is never saved
})

test('the page is pane state only: a new pane opens on the list; /clidesk links switches back to the list', async ($, on) => {
  const w = await settingsWorld($, on)
  await $.command.run({ command: 'clidesk', args: '' } as never)
  const ui = await mount($, w.clock)
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  expect(await all(ui)).toContain('\nSETTINGS\n')
  await $.command.run({ command: 'clidesk', args: 'links' } as never)
  await w.clock.settle()
  expect(await all(ui)).not.toContain('\nSETTINGS\n')
  expect(await all(ui)).toContain('▾ NO GROUP')
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.command.run({ command: 'clidesk', args: '' } as never) // closes
  await $.command.run({ command: 'clidesk', args: '' } as never) // a new pane
  await w.clock.settle()
  expect(await all(ui)).toContain('▾ NO GROUP')
})

test('contrast (WCAG 2): black on white 21:1, the heading blue on white about 3.2:1; every palette passes, a faint ink does not', () => {
  const near = (x: number, y: number, eps: number) => Math.abs(x - y) < eps
  expect(near(contrast('#000000', '#ffffff'), 21, 1e-9)).toBe(true)
  expect(near(contrast('#ffffff', '#000000'), 21, 1e-9)).toBe(true) // order does not matter
  expect(near(contrast('#4792e6', '#ffffff'), 3.22, 0.005)).toBe(true)
  expect(contrast('#59636e', '#59636e')).toBe(1)
  expect(Object.keys(PALETTES).sort()).toEqual(['cream', 'dark', 'green', 'white'])
  for (const [name, p] of Object.entries(PALETTES)) expect([name, paletteIssues(p)]).toEqual([name, []])
  const white = PALETTES.white
  expect(paletteIssues({ ...white, INK: '#4792e6' })).toEqual(['INK', 'INK on TIP']) // 3.2:1 is too faint for text, on the card too
  expect(paletteIssues({ ...white, OK: '#4792e6' })).toEqual(['OK'])
  expect(paletteIssues({ ...white, MUTE: '#4792e6', LINK: '#4792e6' })).toEqual(['MUTE', 'LINK']) // every text key walked
  expect(paletteIssues({ ...white, ACCENT: '#4792e6' })).toEqual([]) // the heading blue: 3:1 is enough
  expect(paletteIssues({ ...white, ACCENT: '#9aa0a6' })).toEqual(['ACCENT']) // under 3:1
  expect(paletteIssues({ ...white, TIP: '#59636e' })).toEqual(['INK on TIP']) // the label card's ink
  expect(paletteIssues({ ...white, EXTRA: '#cccccc' } as never)).toEqual(['EXTRA']) // a colour added later is checked too
  // White = the first palette's colours, byte for byte, plus the orange title; Cream and Green have
  // their own blue; Cream is no near-white.
  expect(white).toEqual({ PAPER: '#ffffff', INK: '#1f2328', MUTE: '#59636e', ACCENT: '#4792e6', TITLE: '#c2410c', OK: '#1a7f37', WARN: '#9a6700', LINK: '#0969da', RED: '#cf222e', TIP: '#eaeef2' })
  expect(PALETTES.cream.ACCENT).not.toBe(white.ACCENT)
  expect(PALETTES.green.ACCENT).not.toBe(white.ACCENT)
  expect(contrast(PALETTES.cream.PAPER, white.PAPER)).toBeGreaterThan(1.15)
  expect(contrast(PALETTES.green.PAPER, white.PAPER)).toBeGreaterThan(1.1)
  for (const k of Object.keys(white) as (keyof typeof white)[]) expect([k, PALETTES.dark[k] === white[k]]).toEqual([k, false]) // Dark: every colour changes
})

test('readSettings: each field alone; an unknown or missing one falls back for that field only (White, Ask, Shown)', () => {
  const none = { background: 'white', launch: 'ask', ram: 'shown' }
  for (const v of [undefined, null, 'junk', 7, [], {}]) expect(readSettings(v)).toEqual(none)
  expect(readSettings({ background: 'dark', launch: 'tab', ram: 'hidden' })).toEqual({ background: 'dark', launch: 'tab', ram: 'hidden' })
  expect(readSettings({ background: 'green' }).background).toBe('green')
  expect(readSettings({ background: 'dark', launch: 'bogus', ram: 7 })).toEqual({ background: 'dark', launch: 'ask', ram: 'shown' })
  expect(readSettings({ background: 'pink', launch: 'window' })).toEqual({ background: 'white', launch: 'window', ram: 'shown' })
  expect(readSettings({ ram: 'hidden' })).toEqual({ background: 'white', launch: 'ask', ram: 'hidden' })
})

test('the pane opens in the saved colour (store read before the first opening); an unknown shape opens it white', async ($, on) => {
  const w = await settingsWorld($, on, { background: 'dark' })
  await $.command.run({ command: 'clidesk', args: '' } as never)
  expect(w.backgrounds).toEqual([PALETTES.dark.PAPER])
  const ui = await mount($, w.clock)
  for (const c of await colours(ui)) expect([c.text, Object.values(PALETTES.dark).includes(c.color)]).toEqual([c.text, true])
  expect((await exact(ui, `CLIDESK (${VERSION})`))?.props.color).toBe(PALETTES.dark.TITLE)
})

test('an unknown settings shape: the pane opens white, Ask (the menu), RAM shown', async ($, on) => {
  const w = await settingsWorld($, on, 'junk')
  await $.command.run({ command: 'clidesk', args: '' } as never)
  expect(w.backgrounds).toEqual([PAPER])
  const ui = await mount($, w.clock)
  expect(await all(ui)).toContain('\nRAM: Desktop')
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual(PLACES('cli:cli-1'))
})

test('a background pick saves « settings » and opens the pane again with its colour; every text then in that palette', async ($, on) => {
  const w = await settingsWorld($, on)
  await $.command.run({ command: 'clidesk', args: '' } as never)
  const ui = await mount($, w.clock)
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:background:cream' })
  await w.clock.settle()
  expect(w.store.get('settings')).toEqual({ background: 'cream', launch: 'ask', ram: 'shown' })
  expect(w.backgrounds).toEqual([PAPER, PALETTES.cream.PAPER])
  expect(w.opened).toEqual(['clidesk', 'clidesk']) // the same pane id, opened again
  expect(await all(ui)).toContain('○ White\n◉ Cream\n○ Green\n○ Dark')
  for (const c of await colours(ui)) expect([c.text, Object.values(PALETTES.cream).includes(c.color)]).toEqual([c.text, true])
  await $.ui.press({ plugin: PLUGIN, key: 'set:background:green' })
  await w.clock.settle()
  expect(w.backgrounds.at(-1)).toBe(PALETTES.green.PAPER)
  for (const c of await colours(ui)) expect([c.text, Object.values(PALETTES.green).includes(c.color)]).toEqual([c.text, true])
  await $.ui.press({ plugin: PLUGIN, key: 'set:background:dark' })
  await $.ui.press({ plugin: PLUGIN, key: 'settings' }) // back to the list: dark too
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  await w.clock.settle()
  expect(w.backgrounds.at(-1)).toBe(PALETTES.dark.PAPER)
  const dark = Object.values(PALETTES.dark)
  for (const c of await colours(ui)) expect([c.text, dark.includes(c.color)]).toEqual([c.text, true])
})

test('a default launch choice: ↗ opens the copy there at once (fork), « + » the new session, no menu; « Ask » brings the menu back', async ($, on) => {
  const w = await settingsWorld($, on)
  const ui = await mount($, w.clock)
  const wt = () => w.runs.filter(r => r.argv[0] === 'wt').map(r => r.argv)
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:launch:tab' })
  await w.clock.settle()
  expect(w.store.get('settings')).toEqual({ background: 'white', launch: 'tab', ram: 'shown' })
  expect(await all(ui)).toContain('○ Always ask\n○ Always split right\n○ Always split left\n○ Always split down\n○ Always split up\n◉ Always new tab\n○ Always new window')
  expect(w.backgrounds).toEqual([]) // only a background pick opens the pane again
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(wt()).toEqual([['wt', '-w', '0', 'nt', '-d', 'C:\\work\\harbor', 'claude', '--resume', 'cli-1', '--fork-session']])
  expect(w.toasts.at(-1)).toBe('A copy of the session opened: New tab.')
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual([])
  await $.ui.press({ plugin: PLUGIN, key: 'plus:No group' })
  expect(wt().at(-1)).toEqual(['wt', '-w', '0', 'nt', '-d', 'C:\\work\\harbor', 'claude'])
  expect(w.toasts.at(-1)).toBe('New session started: New tab.')
  expect(await menuButtons(ui, 'group:No group')).toEqual([])
  // Back to « Ask »: the six-choice menu again, nothing launched on the press.
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:launch:ask' })
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-1' })
  expect(wt().length).toBe(2)
  expect(await menuButtons(ui, 'cli:cli-1')).toEqual(PLACES('cli:cli-1'))
})

test('a default launch choice read from the store: ↗ on a row from its memory row opens its copy at once too', async ($, on) => {
  const vfs = pc()
  vfs.set(`${HOME}/projects/C--work-x/cli-x.jsonl`, { text: jsonl({ id: 'cli-x', cwd: 'C:\\work\\x', entry: 'cli', ai: ['Titre IA de x'] }), mtime: NOW - 60 * DAY })
  const w = await settingsWorld($, on, { launch: 'right' }, vfs)
  await mount($, w.clock)
  await w.clock.settle()
  await $.ui.press({ plugin: PLUGIN, key: 'open:cli:cli-x' })
  expect(w.runs.filter(r => r.argv[0] === 'wt').map(r => r.argv)).toEqual([['wt', '-w', '0', 'sp', '-V', '-d', 'C:\\work\\x', 'claude', '--resume', 'cli-x', '--fork-session']])
  expect(w.toasts.at(-1)).toBe('A copy of the session opened: Split right.')
})

test('RAM Hidden: no RAM line; the memory reads go on (a session known only by its memory row still listed, with its grey line)', async ($, on) => {
  const w = await settingsWorld($, on)
  const ui = await mount($, w.clock)
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:ram:hidden' })
  await w.clock.settle()
  expect(w.store.get('settings')).toEqual({ background: 'white', launch: 'ask', ram: 'hidden' })
  expect(await all(ui)).toContain('○ Shown\n◉ Hidden')
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  const t = await all(ui)
  expect(t).not.toMatch(/RAM:|Measuring memory|Memory unavailable/)
  expect(t.startsWith(`${TITLE_TEXT}\n${rule()}\n▾ NO GROUP\n`)).toBe(true) // the rule stays
  // zeta (pid 8585) has no history: drawn from its memory row alone, its RAM on its grey line.
  expect(t).toMatch(/●\nNew session\n✎\n🗉\n🗀\nzeta · 50 MB/)
  expect(w.runs.some(r => r.argv[0] === 'powershell.exe')).toBe(true)
})

test('a setting not saved: « Setting not saved. », the choice kept in this pane', async ($, on) => {
  const w = await settingsWorld($, on)
  await $.command.run({ command: 'clidesk', args: '' } as never)
  const ui = await mount($, w.clock)
  w.sys.storeFails = true
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:background:dark' })
  await w.clock.settle()
  expect(w.toasts.at(-1)).toBe('Setting not saved.')
  expect(w.backgrounds.at(-1)).toBe(PALETTES.dark.PAPER)
  expect(await all(ui)).toContain('○ White\n○ Cream\n○ Green\n◉ Dark')
  await $.ui.press({ plugin: PLUGIN, key: 'set:ram:hidden' })
  expect(w.toasts.at(-1)).toBe('Setting not saved.')
  expect(await all(ui)).not.toContain('RAM:')
  expect(w.store.get('settings')).toBeUndefined()
})

test('two panes, two fields: a save re-reads the store and changes its one field, so another pane\'s choice is kept', async ($, on) => {
  const w = await settingsWorld($, on)
  await $.command.run({ command: 'clidesk', args: '' } as never)
  const ui = await mount($, w.clock)
  w.store.set('settings', { background: 'dark', launch: 'window', ram: 'shown' }) // another pane, meanwhile
  await $.ui.press({ plugin: PLUGIN, key: 'settings' })
  await $.ui.press({ plugin: PLUGIN, key: 'set:ram:hidden' })
  await w.clock.settle()
  expect(w.store.get('settings')).toEqual({ background: 'dark', launch: 'window', ram: 'hidden' })
  // This pane keeps its own background (opened white) and its own launch choice.
  expect(await all(ui)).toContain('◉ White\n○ Cream\n○ Green\n○ Dark')
  expect(await all(ui)).toContain('◉ Always ask')
  expect(w.backgrounds).toEqual([PAPER])
})
