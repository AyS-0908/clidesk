// CliDesk: pure logic (no $), so the tests reach it without an engine.
// CliDesk lists terminal sessions only: it reads no Desktop app session file.

// The version shown in the pane's title « CLIDESK (version) »: the same as .claude-plugin/plugin.json
// (bump both). A running session keeps the copy it started with; the title tells which one runs.
export const VERSION = '1.0.10'

// ---------- Sessions ----------

// One row of the list: a terminal session.
// A terminal session with no title of its own (`isUntitled`) is told apart by the start of the
// user's first request (`prompt`) and its last activity: several share a folder name.
// `file`: a terminal session's history file, as listed (its links are read from it). `tag`: its
// model·effort (tagOf), when known.
export type Row = { key: string; title: string; cwd: string; cli: string; last: number; isUntitled?: boolean; prompt?: string; file?: string; tag?: string }
export type Group = { name: string; rows: Row[] }

export const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path

const newestFirst = (a: Row, b: Row) => b.last - a.last

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0

// ---------- CLI sessions ----------

// How many unfiled CLI sessions the pane lists (newest first), and how far back it looks.
export const CLI_UNFILED_MAX = 15
export const CLI_DAYS = 30

// How Claude Code names a project's history folder: every character but a letter or digit becomes "-".
export const projectDir = (root: string) => root.replace(/[^a-zA-Z0-9]/g, '-')

// The two titles a history file holds: the one the user gave (`custom-title` lines) and the one
// Claude made (`ai-title` lines, rewritten as the talk goes on); the LAST line of each kind wins.
// A line cut by a partial read is skipped.
export const titlesOf = (text: string): { custom?: string; ai?: string } => {
  const out: { custom?: string; ai?: string } = {}
  for (const line of text.split('\n')) {
    if (!line.includes('"custom-title"') && !line.includes('"ai-title"')) continue
    try {
      const v = JSON.parse(line) as { type?: string; customTitle?: unknown; aiTitle?: unknown }
      if (v.type === 'custom-title' && typeof v.customTitle === 'string' && v.customTitle.trim()) out.custom = v.customTitle.trim()
      if (v.type === 'ai-title' && typeof v.aiTitle === 'string' && v.aiTitle.trim()) out.ai = v.aiTitle.trim()
    } catch { /* partial line */ }
  }
  return out
}

// A terminal session's title: the user's, else Claude's, else none (untitled).
export const lastTitle = (text: string): string | undefined => {
  const t = titlesOf(text)
  return t.custom ?? t.ai
}

// ---------- Model·effort tag (« O5.5·H ») ----------

// Model `claude-<family>-<major>-<minor>…` → the family's initial in capitals and `<major>.<minor>`
// (`claude-opus-5-5` → O5.5, `claude-haiku-4-5-20251001` → H4.5); another shape (`<synthetic>`, a
// dated minor) → none. Effort low / medium / high / xhigh / max → L / M / H / X / Max, another value
// → no effort part. No model → no tag.
const MODEL_RE = /^claude-([a-z])[a-z]*-(\d{1,2})-(\d{1,2})(?!\d)/
const EFFORT: Record<string, string> = { low: 'L', medium: 'M', high: 'H', xhigh: 'X', max: 'Max' }
export const modelTag = (model: string | undefined) => {
  const m = model ? MODEL_RE.exec(model) : null
  return m ? `${(m[1] ?? '').toUpperCase()}${m[2]}.${m[3]}` : undefined
}
export const tagOf = (model: string | undefined, effort: string | undefined) => {
  const m = modelTag(model)
  if (!m) return undefined
  const e = effort ? EFFORT[effort] : undefined
  return e ? `${m}·${e}` : m
}

// A terminal session's tag, read off the end of its history file (readTitle reads back until both
// parts are found): the last `"model"` whose value makes a tag (an error's `<synthetic>` line comes
// after the real ones), and the last `output_config` effort, each on its own. Read by pattern: a line
// cut by the partial read still counts, and a quoted text holding these words is escaped
// (`\"model\"`), so never taken.
export const tagParts = (text: string) => {
  let model: string | undefined
  let effort: string | undefined
  for (const m of text.matchAll(/"model":"([^"\\]*)"/g)) if (modelTag(m[1])) model = m[1]
  for (const m of text.matchAll(/"output_config":\{[^{}]*?"effort":"([^"\\]*)"/g)) effort = m[1]
  return { model, effort }
}
export const tagIn = (text: string) => {
  const { model, effort } = tagParts(text)
  return tagOf(model, effort)
}

// The user's first request, read off the start of a history file: the first `user` line that is
// not meta, not a slash command or its output; tags dropped (a paste keeps its text), spaces folded.
// A line cut by the partial read does not parse and is skipped.
export const firstPrompt = (text: string): string | undefined => {
  for (const line of text.split('\n')) {
    if (!line.includes('"type":"user"')) continue
    try {
      const v = JSON.parse(line) as { type?: string; isMeta?: boolean; message?: { content?: unknown } }
      if (v.type !== 'user' || v.isMeta) continue
      const c = v.message?.content
      const raw = typeof c === 'string' ? c
        : Array.isArray(c) ? c.map(x => ((x as { type?: string }).type === 'text' ? String((x as { text?: unknown }).text ?? '') : '')).join(' ')
        : ''
      if (/^\s*<(command-|local-command-)/.test(raw)) continue
      const said = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      if (said) return said.slice(0, 200)
    } catch { /* partial line */ }
  }
  return undefined
}

// Where the session ran and from which app, read off the start of its history file: the first
// `cwd` and `entrypoint` fields. Read by pattern, so a line cut by the partial read still counts.
// Only an interactive terminal session (`cli`) is listed: Desktop's and headless (`sdk-cli`) are not.
// `prompt`, when found: the user's first request (firstPrompt).
export const sessionHead = (text: string): { cwd?: string; entrypoint?: string; prompt?: string } => {
  const field = (name: string) => {
    const m = new RegExp(`"${name}":("(?:[^"\\\\]|\\\\.)*")`).exec(text)
    if (!m) return undefined
    try {
      const v = JSON.parse(m[1] ?? "") as unknown
      return str(v) ? v : undefined
    } catch {
      return undefined
    }
  }
  const prompt = firstPrompt(text)
  return { cwd: field('cwd'), entrypoint: field('entrypoint'), ...(prompt ? { prompt } : {}) }
}

// ---------- CLI groups (the user's, in the plugin store) ----------

export type CliGroups = { names: string[]; assign: Record<string, string> }
export const NO_GROUP = 'No group'

export const readGroups = (v: unknown): CliGroups => {
  const g = v as Partial<CliGroups> | undefined
  const names = Array.isArray(g?.names) ? g.names.filter(str) : []
  const assign: Record<string, string> = {}
  if (g?.assign && typeof g.assign === 'object') for (const [k, n] of Object.entries(g.assign)) if (str(n) && names.includes(n)) assign[k] = n
  return { names, assign }
}

export const addGroup = (g: CliGroups, name: string): CliGroups => {
  const n = name.trim().slice(0, 40)
  if (!n || n === NO_GROUP || g.names.includes(n)) return g
  return { names: [...g.names, n], assign: g.assign }
}

export const moveTo = (g: CliGroups, cli: string, name: string): CliGroups => {
  const assign = { ...g.assign }
  if (name === NO_GROUP || !g.names.includes(name)) delete assign[cli]
  else assign[cli] = name
  return { names: g.names, assign }
}

// ✕ on a user group that lists no session: its name and every assignment to it go (its closed
// sessions and those older than CLI_DAYS included: they return to « No group »).
export const deleteGroup = (g: CliGroups, name: string): CliGroups => ({
  names: g.names.filter(n => n !== name),
  assign: Object.fromEntries(Object.entries(g.assign).filter(([, n]) => n !== name)),
})

// The folder a group's « + » starts Claude in: its newest session's (by last activity, whatever the
// drawing order), undefined when the group lists none or that session has no folder.
export const groupFolder = (rows: readonly Row[]) => {
  const newest = rows.reduce<Row | undefined>((a, r) => (!a || r.last > a.last ? r : a), undefined)
  return newest?.cwd || undefined
}

// ---------- Session names (the user's, in the plugin store « names ») ----------

// A name given in CliDesk (✎), keyed by session id (names kept under a Desktop id before 0.11.1 stay,
// unread). Shown only in CliDesk; never written to a Claude or Desktop file.
export type Names = Record<string, string>
export const NAME_MAX = 80

export const readNames = (v: unknown): Names => {
  const out: Names = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, n] of Object.entries(v)) if (str(k) && str(n) && n.trim()) out[k] = n.trim().slice(0, NAME_MAX)
  return out
}

// An empty text removes the name.
export const setName = (names: Names, id: string, text: string): Names => {
  const out = { ...names }
  const n = text.trim().slice(0, NAME_MAX)
  if (n) out[id] = n
  else delete out[id]
  return out
}

// The name the user gave a session, if any (it wins over every other title).
export const nameOf = (names: Names, id: string | undefined) => (id ? names[id] : undefined)

// ---------- Session notes (the user's, in the plugin store « notes ») ----------

// One plain-text note per session id (🗉), kept as typed (new lines kept, nothing trimmed), at most
// NOTE_MAX characters. Shown only in CliDesk; never written to a Claude or Desktop file.
export type Notes = Record<string, string>
export const NOTE_MAX = 4000

// Only a text under a session id counts; a blank one is no note.
export const readNotes = (v: unknown): Notes => {
  const out: Notes = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, n] of Object.entries(v)) if (str(k) && typeof n === 'string' && n.trim()) out[k] = n.slice(0, NOTE_MAX)
  return out
}

// A blank text deletes the note; any other is kept as typed, cut at NOTE_MAX.
export const setNote = (notes: Notes, id: string, text: string): Notes => {
  const out = { ...notes }
  if (text.trim()) out[id] = text.slice(0, NOTE_MAX)
  else delete out[id]
  return out
}

// The user's groups in creation order, then « No group »; empty groups are kept (just made). No cap
// here: loadCli already reads the CLI_UNFILED_MAX newest unfiled only, and a cut after the open
// sessions were matched would hide an open one.
export const cliGroups = (rows: Row[], g: CliGroups): { groups: Group[] } => {
  const list: Group[] = g.names.map(name => ({ name, rows: [] }))
  const none: Group = { name: NO_GROUP, rows: [] }
  for (const r of [...rows].sort(newestFirst)) (list.find(x => x.name === g.assign[r.cli]) ?? none).rows.push(r)
  return { groups: [...list, none] }
}

// ---------- Running sessions ----------

// `tasklist /FO CSV /NH` lines: "claude.exe","1234",... → the live process ids.
export const parsePids = (csv: string): Set<number> => {
  const pids = new Set<number>()
  for (const line of csv.split(/\r?\n/)) {
    const m = /^"[^"]*","(\d+)"/.exec(line.trim())
    if (m) pids.add(Number(m[1]))
  }
  return pids
}

// `~/.claude/sessions/<pid>.json`, one per running Claude Code process: its session id and, for a
// Desktop one, the Desktop session id. Only files whose pid is alive count (a crash leaves its file).
export const runningIds = (files: string[], live: Set<number>): Set<string> => {
  const ids = new Set<string>()
  for (const t of files) {
    try {
      const j = JSON.parse(t) as { pid?: unknown; sessionId?: unknown; hostSessionId?: unknown }
      if (typeof j.pid !== 'number' || !live.has(j.pid)) continue
      if (str(j.sessionId)) ids.add(j.sessionId)
      if (str(j.hostSessionId)) ids.add(j.hostSessionId)
    } catch { /* not a session file */ }
  }
  return ids
}

export const isRunning = (r: Row, ids: Set<string>) => ids.has(r.cli)

// The pane lists open sessions only: this session, a running id of the pid files, or a
// session with a memory row. Judged only once both reads answered (the memory read `ok`, the pid
// files known): while either loads or failed, every session read stays listed, so an
// open session never drops from sight on a missed reading.
export type Liveness = { selfId?: string; running: Set<string>; mem: readonly MemRow[]; memState: 'loading' | 'ok' | 'error'; liveKnown: boolean }
export const isOpenSession = (r: Row, l: Liveness) => (l.selfId !== undefined && r.cli === l.selfId) || isRunning(r, l.running) || memOf(r, l.mem) !== undefined
export const isListed = (r: Row, l: Liveness) => !(l.memState === 'ok' && l.liveKnown) || isOpenSession(r, l)

// ---------- Resume commands ----------

// The command that resumes a session in a new Windows Terminal tab (= New tab's argv, claudeArgv).
export const resumeCommand = (cwd: string, cli: string, fork = false) =>
  `wt -w 0 nt -d "${cwd}" claude --resume ${cli}${fork ? ' --fork-session' : ''}`

// The launch menu of « ↗ » and of a group's « + »: where Claude opens.
export type LaunchChoice = 'right' | 'left' | 'down' | 'up' | 'tab' | 'window'
export const LAUNCH_CHOICES: readonly { value: LaunchChoice; label: string }[] = [
  { value: 'right', label: 'Split right' },
  { value: 'left', label: 'Split left' },
  { value: 'down', label: 'Split down' },
  { value: 'up', label: 'Split up' },
  { value: 'tab', label: 'New tab' },
  { value: 'window', label: 'New window' },
]
export const launchLabel = (c: LaunchChoice) => LAUNCH_CHOICES.find(x => x.value === c)?.label ?? c

// ---------- Settings (⚙): store « settings », shared by every session ----------

export type Background = 'white' | 'cream' | 'green' | 'dark'
export const BACKGROUNDS: readonly { value: Background; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'cream', label: 'Cream' },
  { value: 'green', label: 'Green' },
  { value: 'dark', label: 'Dark' },
]
// `launch`: where ↗ and a group's « + » open at once; « ask » = the launch menu (the six choices).
export type Settings = { background: Background; launch: 'ask' | LaunchChoice; ram: 'shown' | 'hidden' }
export const DEFAULT_SETTINGS: Settings = { background: 'white', launch: 'ask', ram: 'shown' }

// The store's value, each field alone: an unknown or missing one falls back for that field only
// (White, Ask, Shown); anything but an object gives all three.
export const readSettings = (v: unknown): Settings => {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const background = BACKGROUNDS.find(b => b.value === o.background)?.value ?? DEFAULT_SETTINGS.background
  const launch = o.launch === 'ask' ? 'ask' : LAUNCH_CHOICES.find(c => c.value === o.launch)?.value ?? DEFAULT_SETTINGS.launch
  const ram = o.ram === 'shown' || o.ram === 'hidden' ? o.ram : DEFAULT_SETTINGS.ram
  return { background, launch, ram }
}

// A pane palette: `PAPER` the body, `TIP` the hover label card; every other key a text colour
// (`TITLE`: the orange « CLIDESK (version) »).
export type Palette = { PAPER: string; INK: string; MUTE: string; ACCENT: string; TITLE: string; OK: string; WARN: string; LINK: string; RED: string; TIP: string }

// WCAG 2 contrast ratio of two `#rrggbb` colours (relative luminance), 1 to 21.
export const contrast = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

// The keys of a palette that read too faintly: every text colour (each key but PAPER and TIP, so a
// colour added later is checked too) at least 4.5:1 on PAPER, the heading blue ACCENT 3:1 (heading or
// bold text); the label card's ink (INK) 4.5:1 on TIP.
export const paletteIssues = (p: Palette): string[] => {
  const out: string[] = []
  for (const [k, v] of Object.entries(p)) {
    if (k === 'PAPER' || k === 'TIP') continue
    if (contrast(v, p.PAPER) < (k === 'ACCENT' ? 3 : 4.5)) out.push(k)
  }
  if (contrast(p.INK, p.TIP) < 4.5) out.push('INK on TIP')
  return out
}

// Why a launch is refused, else undefined. Windows Terminal reads `;` as a command separator inside
// any argument, so a folder holding one would start what follows it; a session id is letters, digits
// and hyphens, first a letter or digit (every real one is a UUID; a leading `-` would read as a flag).
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/
export const launchRefusal = (cwd: string, cli?: string) => {
  if (cwd.includes(';')) return 'Cannot open: the folder name holds « ; ».'
  if (cli !== undefined && !SAFE_ID.test(cli)) return 'Cannot open: the session id is not valid.'
  return undefined
}

// The Windows Terminal command of a choice, argument by argument (run with no shell in between):
// `claude` in `cwd`, resuming a session (`--fork-session`: a copy, what ↗ opens) or a new one. New
// tab is resumeCommand. `-w 0` = the most recent window, `-w new` = a new one; a split opens right / down
// (`sp -V` / `-H`), then for left / up the new pane swaps with its neighbour. Windows Terminal reads
// `;` as a command separator in any argument: it stands alone, after the whole `claude …` part. No
// argv (undefined) for a launch `launchRefusal` refuses.
export const claudeArgv = (choice: LaunchChoice, cwd: string, resume?: { cli: string; fork?: boolean }) => {
  if (launchRefusal(cwd, resume?.cli) !== undefined) return undefined
  const place = choice === 'tab' ? ['-w', '0', 'nt']
    : choice === 'window' ? ['-w', 'new', 'nt']
    : ['-w', '0', 'sp', choice === 'right' || choice === 'left' ? '-V' : '-H']
  const run = ['claude', ...(resume ? ['--resume', resume.cli, ...(resume.fork ? ['--fork-session'] : [])] : [])]
  const swap = choice === 'left' || choice === 'up' ? [';', 'swap-pane', choice] : []
  return ['wt', ...place, '-d', cwd, ...run, ...swap]
}

// ---------- Links of the answers ----------

const URL_START = /^https?:\/\//i
const PATH_START = /^[A-Za-z]:[\\/]/
const URL_RE = /https?:\/\/[^\s<>"'`]+/gi
const PATH_RE = /(?<![A-Za-z0-9_])[A-Za-z]:[\\/][^\s<>"'`|*?]*/g
const TAIL = /[.,;:!?'"»*_]+$/

export const isUrl = (s: string) => URL_START.test(s)

// Cut what follows a link in prose: a final dot, a closing bracket with no opening one, markdown marks.
const trimEnd = (s: string) => {
  let t = s
  for (;;) {
    const before = t
    t = t.replace(TAIL, '')
    for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']] as const) {
      while (t.endsWith(close) && t.split(close).length > t.split(open).length) t = t.slice(0, -1)
    }
    if (t === before) return t
  }
}

const hasExtension = (s: string) => /\.[A-Za-z0-9]{1,8}$/.test(s.split(/[\\/]/).pop() ?? '')

// A link the source text broke over two lines: its first part runs up to the line end, the next
// line starts with no space and reads as more of a path (a separator, or a file extension at its end).
const continuation = (text: string, end: number, url: boolean): string | undefined => {
  const nl = text.startsWith('\r\n', end) ? 2 : text[end] === '\n' ? 1 : 0
  if (!nl) return undefined
  const m = /^[^\s<>"'`]+/.exec(text.slice(end + nl))
  if (!m) return undefined
  const next = m[0]
  const ok = url ? /[/?=&#%]/.test(next) : /[\\/]/.test(next) || /\.[A-Za-z0-9]{1,8}[.,;:!?)*]*$/.test(next)
  return ok ? next : undefined
}

// Every http(s) URL and absolute Windows path (C:\… or C:/…) of one text, in order, each whole.
// A span in backticks is taken whole, spaces included.
export const extractLinks = (text: string): string[] => {
  const found: { at: number; value: string }[] = []
  const masked = text.replace(/`([^`\n]+)`/g, (all, inner: string, at: number) => {
    const v = trimEnd(inner.trim())
    if (URL_START.test(v) || PATH_START.test(v)) {
      found.push({ at, value: v })
      return ' '.repeat(all.length)
    }
    return all
  })
  for (const [re, url] of [[URL_RE, true], [PATH_RE, false]] as const) {
    re.lastIndex = 0
    for (let m = re.exec(masked); m; m = re.exec(masked)) {
      // A path inside a URL (https://x/C:/y) is the URL's.
      if (!url && found.some(f => isUrl(f.value) && m && m.index > f.at && m.index < f.at + f.value.length)) continue
      let value = m[0]
      const end = m.index + value.length
      if (!url && hasExtension(trimEnd(value))) {
        value = trimEnd(value)
      } else {
        const more = continuation(masked, end, url)
        value = trimEnd(more ? value + more : value)
      }
      if (value.length > (url ? 8 : 3)) found.push({ at: m.index, value })
    }
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.value)
}

export const linkKey = (s: string) => (isUrl(s) ? s.replace(/\/$/, '') : s.replace(/\//g, '\\').replace(/\\$/, '').toLowerCase())

export type Msg = { role: 'user' | 'assistant'; text: string; toolResults?: readonly unknown[] }

// A history file's (or its tail's) main conversation as messages, for answerLinks. `isCut`: the text
// starts inside a line (a tail read), so its first line is dropped. A line that does not parse is
// skipped; a subagent's line (`isSidechain`) and a meta line (`isMeta`, never the user's) too. An
// assistant line gives its text parts; a user line holding a `tool_result` part is a tool result
// (it does not end an answer); any other user line is a prompt.
export const historyMessages = (text: string, isCut = false): Msg[] => {
  const lines = text.split('\n')
  if (isCut) lines.shift()
  const out: Msg[] = []
  for (const line of lines) {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) continue
    try {
      const v = JSON.parse(line) as { type?: string; isSidechain?: boolean; isMeta?: boolean; message?: { content?: unknown } }
      if (v.isSidechain === true) continue
      const c = v.message?.content
      const parts = Array.isArray(c) ? (c as { type?: string; text?: unknown }[]) : []
      if (v.type === 'assistant') {
        const said = typeof c === 'string' ? c : parts.filter(x => x?.type === 'text' && typeof x.text === 'string').map(x => x.text as string).join('\n')
        out.push({ role: 'assistant', text: said })
      } else if (v.type === 'user' && !v.isMeta) {
        const results = parts.filter(x => x?.type === 'tool_result')
        out.push(results.length ? { role: 'user', text: '', toolResults: results } : { role: 'user', text: typeof c === 'string' ? c : '' })
      }
    } catch { /* a line cut or not JSON */ }
  }
  return out
}

// The links of each answer, newest answer first; a link already in a newer answer is not repeated.
// An answer is every assistant message between two prompts of the user (tool results are not prompts).
export const answerLinks = (messages: readonly Msg[]): string[][] => {
  const answers: string[][] = []
  let current: string[] | undefined
  for (const m of messages) {
    if (m.role === 'user') {
      if (!m.toolResults?.length) current = undefined
      continue
    }
    if (!current) answers.push((current = []))
    current.push(...extractLinks(m.text))
  }
  const seen = new Set<string>()
  const out: string[][] = []
  for (const list of answers.reverse()) {
    const kept: string[] = []
    for (const l of list) {
      const k = linkKey(l)
      if (seen.has(k)) continue
      seen.add(k)
      kept.push(l)
    }
    out.push(kept)
  }
  return out
}

// ---------- Opening a link ----------

// The only file types a click opens directly: documents, media and plain-text code or config that
// no Windows default runs. Anything else (a program, a script, an installer, an unknown type) opens
// Explorer with the file selected instead, never run.
export const DOCUMENT_EXT = [
  'pdf', 'md', 'txt', 'log', 'html', 'htm', 'csv', 'json', 'xml', 'yaml', 'yml',
  'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'mp4', 'mp3', 'docx', 'xlsx', 'pptx', 'odt', 'ods',
  'ts', 'tsx', 'css', 'scss', 'toml', 'ini', 'cfg', 'conf', 'sql', 'diff', 'patch',
]

// Judged on the name's LAST extension, lower case, trailing dots and spaces dropped as Windows does
// (« a.pdf. » is a pdf, « a.pdf.exe » an exe). A « : » after the drive letter names an alternate
// data stream (« a.exe::$DATA »): never a document.
export const isDocument = (path: string) => {
  if (path.replace(/^[A-Za-z]:/, '').includes(':')) return false
  const name = (path.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/[. ]+$/, '')
  const dot = name.lastIndexOf('.')
  return dot >= 0 && DOCUMENT_EXT.includes(name.slice(dot + 1))
}

// Windows form of a path, as Explorer and Start-Process take it.
export const winPath = (p: string) => p.replace(/\//g, '\\')

// What a click starts, through PowerShell's Start-Process (it detaches: the program outlives the
// mod), the values handed over in environment variables so no character of a link is ever parsed
// as a command. `file`: what to start; `args`: its arguments, as one command line.
export type Launch = { file: string; args?: string }

// A URL opens in the default browser, with no argument string: `new URL().href` percent-encodes
// quotes and spaces, so no link text can add an option to the launched program. A link that does
// not parse throws: the caller says so and launches nothing.
export const openUrl = (url: string): Launch => ({ file: new URL(url).href })

// A folder or a document opens directly; anything else is only shown in Explorer.
export const openFile = (path: string, isFolder = false): Launch => {
  const p = winPath(path)
  return isFolder || isDocument(p) ? { file: p } : { file: 'explorer.exe', args: `/select,"${p}"` }
}

export const LAUNCH_SCRIPT =
  'if ($env:CLIDESK_ARGS) { Start-Process -FilePath $env:CLIDESK_FILE -ArgumentList $env:CLIDESK_ARGS } else { Start-Process -FilePath $env:CLIDESK_FILE }'

export const launchArgv = () => ['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', LAUNCH_SCRIPT]
export const launchEnv = (l: Launch) => ({ CLIDESK_FILE: l.file, CLIDESK_ARGS: l.args ?? '' })

// ---------- /clidesk <tab> (also /panneau) ----------

// What a word asks, English or French: case, accents, singular or plural, a short start (3 letters
// or more) all work. « links » / « files » = the pane with this session's links and files unfolded
// (no tabs); « sessions », « memory » / « memoire » = the pane. No word: undefined;
// any other: 'unknown'.
export const tabFor = (args: string): 'sessions' | 'links' | 'files' | 'unknown' | undefined => {
  const w = args.trim().toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') // NFD splits an accented letter into letter + accent, then the accent goes
  if (!w) return undefined
  const names: [string, 'sessions' | 'links' | 'files'][] = [
    ['sessions', 'sessions'], ['memory', 'sessions'], ['memoire', 'sessions'],
    ['links', 'links'], ['liens', 'links'], ['files', 'files'], ['fichiers', 'files'],
  ]
  const hit = names.find(([n]) => w.length >= 3 && (n.startsWith(w) || w.startsWith(n.replace(/s$/, ''))))
  return hit ? hit[1] : 'unknown'
}

// ---------- Drawing helpers ----------

export const clip = (s: string, max: number) => (max < 2 ? '' : s.length > max ? `${s.slice(0, max - 1)}…` : s)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Last activity, local time: « 1:40 » today (no « today »), « yesterday 22:10 », else « 27 Nov 14:05 ».
export const whenText = (ms: number, now: number) => {
  const d = new Date(ms)
  const day = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  const today = day(new Date(now))
  const time = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  if (day(d) === today) return time
  if (day(d) === day(new Date(today - 12 * 3600_000))) return `yesterday ${time}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${time}`
}

// Line 1 of an untitled terminal session in `room` cells: « “first request” », else its folder
// (several sessions share a folder).
export const untitledLabel = (folder: string, prompt: string | undefined, room: number) =>
  prompt ? `“${clip(prompt, Math.max(6, room - 2))}”` : clip(folder, Math.max(6, room))

// The button above the prompt: a press opens or closes the pane; the count of open sessions when known.
export const buttonText = (open?: number) => (open === undefined ? '▤ CliDesk' : `▤ CliDesk · ${open}`)

// ---------- Pane layout (airy, readable, every section folds) ----------

// A section's fold when the user never chose: « No group » open; the user's groups folded.
export const foldDefault = (id: string) => id === `c:${NO_GROUP}`

// The name shown for a link: a web page's host and last path part, a file's or folder's name.
export const linkName = (l: string) => {
  if (isUrl(l)) {
    try {
      const u = new URL(l)
      const last = u.pathname.split('/').filter(Boolean).pop()
      return last ? `${u.host} › ${decodeURIComponent(last)}` : u.host
    } catch {
      return l
    }
  }
  const parts = l.split(/[\\/]/).filter(Boolean)
  return parts.pop() ?? l
}

// A git path's last part (a folder keeps its trailing « / »).
export const baseName = (path: string) => {
  const isDir = path.endsWith('/')
  const name = path.replace(/\/+$/, '').split('/').pop() ?? path
  return isDir ? `${name}/` : name
}

// Files rows by folder, in the order git listed them: the folder relative to the session's folder
// ('' = the root), its full Windows path, its rows with their index in the whole list.
export const gitFolders = (rows: readonly GitRow[]) => {
  const out: { dir: string; abs: string; rows: { r: GitRow; i: number }[] }[] = []
  rows.forEach((r, i) => {
    const rel = r.path.replace(/\/+$/, '')
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    let hit = out.find(o => o.dir === dir)
    if (!hit) {
      const abs = r.abs.replace(/[\\]+$/, '')
      hit = { dir, abs: abs.slice(0, abs.lastIndexOf('\\')), rows: [] }
      out.push(hit)
    }
    hit.rows.push({ r, i })
  })
  return out
}

// The settings page's last Help line: a plugin cannot set the font;
// Ctrl+, is Windows Terminal's default « open Settings » key (Microsoft docs, Terminal.OpenSettingsUI).
export const FONT_HELP = "Font: it is Windows Terminal's own setting. Press Ctrl+, in Windows Terminal (or its menu › Settings), then your profile › Appearance."

// The user guide on the settings page, under « USER GUIDE »: an opening line, then sections of bullets, a blank line between two paragraphs.
export const HELP_GUIDE: readonly { heading?: string; lines: readonly string[] }[] = [
  { lines: ['CliDesk lists the open terminal sessions only (the Desktop app shows its own).'] },
  {
    heading: 'Notes',
    lines: [
      'Only open sessions are shown. To reopen an old conversation, type claude --resume in a terminal: a list with search.',
      "Make the panel wider or narrower by dragging its left border (Claude Code lets it take at most 45% of the terminal's width).",
      '⚙ (top right): the background colour, where ↗ and + open, the RAM line, and this guide. ⚙ again goes back to the sessions.',
      FONT_HELP,
    ],
  },
  {
    heading: 'Per session',
    lines: [
      'Status: ✓ this session · ● working · ○ waiting (open, not working). Under the title, in grey: model·effort (O5.5·H = Opus 5.5, high effort), memory, cache, last activity.',
      '↗ opens a copy of the session in Windows Terminal (the session itself stays where it is): split this tab (right, left, down or up), a new tab or a new window. ↗ again hides the choices. With a place set in ⚙, it opens there at once.',
      '✎ renames the session in CliDesk only. To rename it in Claude too, type /rename followed by the name in that session. An empty name brings the title back.',
      '🗉 keeps your notes on the session, in plain text, saved as you type; their first line shows in grey under the session. Closing the terminal keeps them; claude --resume shows them again. Empty the field to delete them.',
      `🗀 files the session in one of your groups (« Move to… »), or in a new one (« + New group… »). Filing is per conversation: a new session starts in ${NO_GROUP}.`,
      '≡ shows the links of its recent answers and the files git sees changed in its folder (read again every 30 s; only the last 1 MB of its history is read). ≡ again folds them.',
      '✕ closes a waiting session (○), after you confirm. It never shows on this session or on a working one (●). The conversation stays saved: claude --resume reopens it.',
    ],
  },
  {
    heading: 'Groups',
    lines: [
      `${NO_GROUP}: the open sessions you have not filed. « New session »: one where nothing has been typed yet. « Other Claude programs »: the memory of claude.exe programs with no session.`,
      '+ on a group starts a NEW, empty session in the folder of its newest session, where ↗ continues an existing conversation; same places as ↗.',
      `A group of yours shows its open sessions; when none of them is open it shows (0) and ✕: ✕ deletes the group at once, and the sessions filed in it (closed, or more than ${CLI_DAYS} days old) go back to ${NO_GROUP}.`,
    ],
  },
]
// Every line of the guide, in order.
export const HELP = HELP_GUIDE.flatMap(s => s.lines)

// =====================================================================================
// Step 2: Files, Memory, end-of-turn notification.
// =====================================================================================

// ---------- Cache minutes: desktop-gauge's rule, the same figures ----------
// The installed copies of two plugins cannot import each other, so the rule is repeated here and
// a test runs both copies side by side: they can never disagree without a red test.

export const TTL_MIN = 60
export const LOW_MIN = 10
export const minutesLeft = (last: number, now: number) => TTL_MIN - Math.floor((now - last) / 60_000)
// desktop-gauge's "low" test: 1 to LOW_MIN minutes left, not while a turn runs.
export const isCacheLow = (last: number, now: number, isWorking: boolean) => {
  if (isWorking || !last) return false
  const left = minutesLeft(last, now)
  return left > 0 && left <= LOW_MIN
}

// ---------- Live sessions: ~/.claude/sessions/<pid>.json ----------

export type PidFile = { pid: number; sessionId: string; host?: string; name?: string; cwd?: string; status?: string; since?: number }

export const parsePidFile = (text: string): PidFile | undefined => {
  try {
    const j = JSON.parse(text) as Record<string, unknown>
    if (typeof j.pid !== 'number' || !str(j.sessionId)) return undefined
    return {
      pid: j.pid,
      sessionId: j.sessionId,
      host: str(j.hostSessionId) ? j.hostSessionId : undefined,
      name: str(j.name) ? j.name.trim() : undefined,
      cwd: str(j.cwd) ? j.cwd : undefined,
      status: str(j.status) ? j.status : undefined,
      since: typeof j.statusUpdatedAt === 'number' ? j.statusUpdatedAt : undefined,
    }
  } catch {
    return undefined
  }
}

// ---------- Memory ----------

// What the PowerShell probe prints: every claude.exe with its working set and path, and free RAM.
export type Proc = { pid: number; ws: number; path?: string }
export type Probe = { procs: Proc[]; free?: number }

export const MEMORY_SCRIPT =
  '$p = @(Get-Process -Name claude -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ pid = $_.Id; ws = $_.WorkingSet64; path = $_.Path } }); ' +
  '$f = $null; try { $f = [int64](Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1024 } catch {}; ' +
  'ConvertTo-Json -Compress -Depth 3 -InputObject ([pscustomobject]@{ procs = $p; free = $f })'

export const memoryArgv = () => ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', MEMORY_SCRIPT]

export const parseProbe = (text: string): Probe | undefined => {
  try {
    const j = JSON.parse(text.trim()) as { procs?: unknown; free?: unknown }
    if (!j || typeof j !== 'object' || !('procs' in j)) return undefined
    const list = Array.isArray(j.procs) ? j.procs : j.procs && typeof j.procs === 'object' ? [j.procs] : []
    const procs: Proc[] = []
    for (const p of list as { pid?: unknown; ws?: unknown; path?: unknown }[]) {
      if (typeof p?.pid !== 'number') continue
      procs.push({ pid: p.pid, ws: typeof p.ws === 'number' ? p.ws : 0, path: str(p.path) ? p.path : undefined })
    }
    return { procs, free: typeof j.free === 'number' ? j.free : undefined }
  } catch {
    return undefined
  }
}

// The Desktop app's own processes (its window, GPU, renderers…): Claude.exe of the packaged app.
// The Claude Code engines it starts live elsewhere (…\Claude-Data\…\claude-code\…\claude.exe).
export const isDesktopApp = (path?: string) => !!path && /\\WindowsApps\\Claude_[^\\]*\\/i.test(path)

export type MemState = 'app' | 'active' | 'idle' | 'unknown' | 'other'
export type MemRow = {
  key: string
  title: string
  bytes: number
  state: MemState
  pid?: number
  sessionId?: string
  host?: string
  idleSince?: number
  isSelf: boolean
  isDesktopHosted: boolean
  // From its pid file: its folder and the time its status last changed; `isNew`: a terminal session
  // whose history file is not there yet (no message sent); `tag`: its model·effort when read.
  cwd?: string
  since?: number
  isNew?: boolean
  tag?: string
}

// Title of a session, in this order: its terminal title (the user's, else Claude's: readTitle), the
// `name` in its pid file, the folder it runs in. A name given in CliDesk (store « names ») wins over
// all of them where the pane draws it. `found` (optional): whether a terminal session's history file
// was found; `tag`: the tag read with its title.
export type TitleSources = { cli: (f: PidFile) => string | undefined; found?: (f: PidFile) => boolean; tag?: (f: PidFile) => string | undefined }
export const sessionTitle = (f: PidFile, t: TitleSources) =>
  t.cli(f) || f.name || (f.cwd ? folderName(f.cwd) : `session ${f.pid}`)

// One row for the Desktop app (sum of its processes), one per live session, one for any other
// claude.exe (« Other Claude programs », drawn after the groups); Desktop first, then sessions
// by memory, largest first.
export const memoryRows = (probe: Probe, files: readonly PidFile[], selfId: string | undefined, t: TitleSources) => {
  const byPid = new Map(probe.procs.map(p => [p.pid, p]))
  const app = probe.procs.filter(p => isDesktopApp(p.path))
  const used = new Set(app.map(p => p.pid))
  const rows: MemRow[] = []
  for (const f of files) {
    const p = byPid.get(f.pid)
    if (!p || used.has(p.pid)) continue
    used.add(p.pid)
    const state: MemState = f.status === undefined ? 'unknown' : f.status === 'idle' ? 'idle' : 'active'
    rows.push({
      key: `pid:${f.pid}`, title: sessionTitle(f, t), bytes: p.ws, state, pid: f.pid, sessionId: f.sessionId, host: f.host,
      idleSince: state === 'idle' ? f.since : undefined, isSelf: f.sessionId === selfId, isDesktopHosted: f.host !== undefined,
      cwd: f.cwd, since: f.since, isNew: !f.host && t.found !== undefined && !t.found(f), tag: f.host ? undefined : t.tag?.(f),
    })
  }
  rows.sort((a, b) => b.bytes - a.bytes)
  const others = probe.procs.filter(p => !used.has(p.pid))
  const sum = (list: Proc[]) => list.reduce((s, p) => s + p.ws, 0)
  const head: MemRow[] = app.length ? [{ key: 'app', title: 'Desktop app', bytes: sum(app), state: 'app', isSelf: false, isDesktopHosted: false }] : []
  const tail: MemRow[] = others.length
    ? [{ key: 'other', title: 'Other Claude programs', bytes: sum(others), state: 'other', isSelf: false, isDesktopHosted: false }]
    : []
  return { rows: [...head, ...rows, ...tail], total: sum(probe.procs), free: probe.free }
}

// The live process of a row: same session id.
export const memOf = (r: { cli: string }, rows: readonly MemRow[]) =>
  rows.find(m => m.pid !== undefined && m.sessionId === r.cli)

// An open terminal session the history listing gave no row (past the 15 newest unfiled, a headless
// run, one begun in the Desktop app): a row of its own from its memory row, when its history
// file was found (so ↗ ≡ work: `cli:<id>`, like a listed one); its time = its pid file's (0: none
// shown). Desktop-hosted or with no history yet (« New session »): none.
export const asRow = (m: MemRow): Row | undefined =>
  m.pid === undefined || m.isDesktopHosted || m.isNew !== false || !m.sessionId || !m.cwd ? undefined
    : { key: `cli:${m.sessionId}`, title: m.title, cwd: m.cwd, cli: m.sessionId, last: m.since ?? 0, ...(m.tag ? { tag: m.tag } : {}) }

// The Desktop side's claude.exe: the app itself (WindowsApps\Claude_…) and the session engines it
// starts (under …\Claude-Data\…, or a pid file naming a Desktop session). The rest: terminal.
export const isDesktopSide = (p: Proc, hosted: ReadonlySet<number>) =>
  isDesktopApp(p.path) || (!!p.path && /\\Claude-Data\\/i.test(p.path)) || hosted.has(p.pid)

export const ramSplit = (probe: Probe, files: readonly PidFile[]) => {
  const hosted = new Set(files.filter(f => f.host !== undefined).map(f => f.pid))
  let desktop = 0
  let terminal = 0
  for (const p of probe.procs) {
    if (isDesktopSide(p, hosted)) desktop += p.ws
    else terminal += p.ws
  }
  return { desktop, terminal }
}

const gb = (n: number) => (n / 1024 ** 3).toFixed(1)

// Head line: « RAM: Desktop 3.3, Terminal 1.6, Free 7.5 GB », no Free part when unknown; one line
// in a 52-column pane (46 characters at most below 100 GB each). Memory = working sets; Free =
// Windows' FreePhysicalMemory, which is Task Manager's « Available » (free pages plus cached ones
// Windows hands out at once).
export const memHead = (desktop: number, terminal: number, free: number | undefined) =>
  `RAM: Desktop ${gb(desktop)}, Terminal ${gb(terminal)}${free !== undefined ? `, Free ${gb(free)}` : ''} GB`

// A session's prompt cache, desktop-gauge's rule: « ⏱ 23 min left », or « ⏱ cold » once expired.
export const cacheLeftText = (last: number, now: number) => {
  const left = minutesLeft(last, now)
  return left > 0 ? `cache ${left} min` : 'cache cold'
}

// The last request of an open session: desktop-gauge's store, else (entry purged after 6 h, or
// desktop-gauge absent) a session resting for TTL_MIN or more, whose cache is cold for sure: it went
// to rest after its last request. Anything else: unknown, nothing shown.
export const cacheLast = (m: MemRow, store: ReadonlyMap<string, number>, now: number): number | undefined => {
  const known = m.sessionId ? store.get(m.sessionId) : undefined
  if (known !== undefined) return known
  if (m.state === 'idle' && m.idleSince !== undefined && now - m.idleSince >= TTL_MIN * 60_000) return m.idleSince
  return undefined
}

// desktop-gauge's shared store file (read only): "cache:<session id>": { name, last }.
export const parseGaugeStore = (text: string): Map<string, number> => {
  const out = new Map<string, number>()
  try {
    const j = JSON.parse(text) as Record<string, unknown>
    for (const [k, v] of Object.entries(j ?? {})) {
      const last = (v as { last?: unknown } | null)?.last
      if (k.startsWith('cache:') && typeof last === 'number') out.set(k.slice(6), last)
    }
  } catch { /* unknown shape: no cache shown */ }
  return out
}

// The « Ouvertes maintenant » order: working sessions first, then the most recent request (the
// warmest cache), then the largest; a session with no known request after those that have one.
export const openOrder = (rows: readonly MemRow[], lastOf: (m: MemRow) => number | undefined) =>
  [...rows].sort((a, b) =>
    Number(b.state === 'active') - Number(a.state === 'active') ||
    (lastOf(b) ?? -Infinity) - (lastOf(a) ?? -Infinity) ||
    b.bytes - a.bytes)

// A list held in the order it was first drawn in (`kept`, its keys; none yet: `keys` as given): a key
// still there keeps its place, a new one goes to the end (in the order given), a gone one drops out.
export const keepOrder = (kept: readonly string[] | undefined, keys: readonly string[]) =>
  kept === undefined ? [...keys] : [...kept.filter(k => keys.includes(k)), ...keys.filter(k => !kept.includes(k))]

// « Close » is offered only on a resting session that is not this one; never on the Desktop app.
export const canClose = (r: MemRow) => r.state === 'idle' && !r.isSelf && r.pid !== undefined

export const bytesText = (n: number) => {
  const mb = n / (1024 * 1024)
  if (mb < 1024) return `${Math.round(mb)} MB`
  return `${(mb / 1024).toFixed(1)} GB`
}

// Just before ending a process its pid file is read again: same pid, same session, still resting,
// and the pid still a live claude.exe. Anything else: nothing is ended.
export const stillClosable = (row: MemRow, now: PidFile | undefined, live: ReadonlySet<number>) =>
  canClose(row) && now !== undefined && now.pid === row.pid && now.sessionId === row.sessionId && now.status === 'idle' && live.has(now.pid)

// A console program takes no polite close request: taskkill needs /F to end it (checked live).
export const killArgv = (pid: number) => ['taskkill', '/PID', String(pid), '/T', '/F']

// ---------- Files: git status ----------

export type GitLetter = 'M' | 'A' | 'D' | 'R' | 'U'
export type GitRow = { letter: GitLetter; path: string; abs: string; isDeleted: boolean }
export const GIT_MAX = 50

// `git status --porcelain=v1 -z`: "XY path\0", a rename or copy "XY new\0old\0".
export const parseGitStatus = (z: string): { code: string; path: string }[] => {
  const out: { code: string; path: string }[] = []
  const parts = z.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] ?? ''
    if (p.length < 4) continue
    const code = p.slice(0, 2)
    out.push({ code, path: p.slice(3) })
    if (code.includes('R') || code.includes('C')) i++ // the old name follows
  }
  return out
}

export const gitLetter = (code: string): GitLetter => {
  if (code === '??') return 'A'
  if (code.includes('U') || code === 'AA' || code === 'DD') return 'U'
  if (code.includes('D')) return 'D'
  if (code.includes('R')) return 'R'
  if (code.includes('A') || code.includes('C')) return 'A'
  return 'M'
}

export const LETTER_TEXT: Record<GitLetter, string> = { M: 'modified', A: 'new', D: 'deleted', R: 'renamed', U: 'conflict' }

// Paths come relative to the repository top; shown relative to the session's folder (`prefix` = the
// folder's place in the repository, as `git rev-parse --show-prefix` prints it).
export const gitRows = (entries: readonly { code: string; path: string }[], top: string, prefix: string) => {
  const rows: GitRow[] = entries.map(e => {
    const letter = gitLetter(e.code)
    const rel = prefix && e.path.startsWith(prefix) ? e.path.slice(prefix.length) : e.path
    return { letter, path: rel, abs: winPath(`${top.replace(/[\\/]+$/, '')}/${e.path}`), isDeleted: letter === 'D' }
  })
  return { rows: rows.slice(0, GIT_MAX), more: Math.max(0, rows.length - GIT_MAX) }
}

// ---------- Notification ----------

export const NOTIFY_MS = 60_000

// Main conversation only, a turn of 60 s or more, not one the user stopped.
export const shouldNotify = (e: { agentId?: string; durationMs: number; isAborted?: boolean }) =>
  e.agentId === undefined && !e.isAborted && e.durationMs >= NOTIFY_MS

export const notifyText = (title: string) => `Claude finished: ${title}`

// `$.ui.notify` finds no channel in Windows Terminal (checked live) and `$.audio.play`
// plays nothing on a Windows terminal: Windows' own toast, raised by Windows PowerShell 5.1 (it
// plays Windows' notification sound). The text travels in environment variables, never parsed.
export const TOAST_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]',
  '[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]',
  '$x = New-Object Windows.Data.Xml.Dom.XmlDocument',
  '$t = [Security.SecurityElement]::Escape($env:CLIDESK_TITLE)',
  '$b = [Security.SecurityElement]::Escape($env:CLIDESK_TEXT)',
  "$x.LoadXml(\"<toast><visual><binding template='ToastGeneric'><text>$t</text><text>$b</text></binding></visual></toast>\")",
  "$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($x))',
].join('; ')

export const toastArgv = () => ['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', TOAST_SCRIPT]
export const toastEnv = (title: string, text: string) => ({ CLIDESK_TITLE: title, CLIDESK_TEXT: text })
