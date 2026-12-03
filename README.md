# CLIdesk

### Claude Desktop in the CLI!

> A Claude Code plugin for the CLI, displaying a pane inside your terminal to:
> - view your sessions in a blink
> - manage them: rename, assign to a group, close, see the URLs of their answers and the files changed in their folder

https://github.com/user-attachments/assets/a431cdf0-2944-49c7-ac58-4e4f381fd406

| Your open sessions, by group | A session's links and changed files |
|---|---|
| ![The CLIdesk pane: open Claude Code sessions in two groups and No group](docs/sessions.png) | ![The CLIdesk pane: one session unfolded, with the links of its answers and the files changed in its folder](docs/session-details.png) |
| **Assign a session to a group** | **Rename a session (in CLIdesk only)** |
| ![The Move to list under a session: its groups, No group and New group](docs/move-to-group.png) | ![The Name field under a session, with a new name typed](docs/rename.png) |
| **Close a waiting session, after a confirmation** | **Settings** |
| ![The close question under a session, with Yes, close and Cancel](docs/close.png) | ![The settings page: background, where a session opens, RAM line](docs/settings.png) |

Windows only. Terminal only: it lists the Claude Code sessions running in a terminal, not the Claude desktop app's.

CLIdesk is an independent project, not affiliated with or endorsed by Anthropic.

## Install

In Claude Code (version 2.1.275 or later):

```
/plugin install clidesk --marketplace AyS-0908/clidesk
```

Or from a terminal:

```
claude plugin marketplace add AyS-0908/clidesk
claude plugin install clidesk@clidesk
```

Then start a NEW Claude Code session in Windows Terminal (a running session keeps the plugins it started with) and type `/clidesk`.

To update: `claude plugin marketplace update clidesk`, then `claude plugin update clidesk@clidesk`, then a new session.

Requirements: Windows with Windows Terminal (`wt`), Claude Code, Windows PowerShell 5.1 (built into Windows), and `git` for the changed files.

## What it does

- `/clidesk` opens or closes the pane; the button « ▤ CliDesk · n » above the prompt does the same (n = open terminal sessions). `/clidesk links` or `/clidesk files` opens it with this session's links and files unfolded. `/panneau` is a second name for `/clidesk`.
- The pane lists only the terminal sessions that are running now, in the groups you make, then « No group », then a line « Other Claude programs » with their memory. An old conversation is reopened with Claude Code's own `claude --resume`.
- Each session shows a mark (✓ this session, ● working, ○ waiting), its title, and a grey line: model and effort (« O5.5·H », read from the end of its history file, so a session may not show it), memory, prompt-cache time, last activity.
- Per session (what you type in a CLIdesk field stays in the pane; when it cannot, a line under the field says so):
  - ✎ gives it a name shown in CLIdesk only (Claude's own `/rename` renames it in Claude).
  - 🗉 keeps a plain-text note, saved as you type; its first line shows in grey under the session; it stays after the terminal closes and comes back with `claude --resume`; emptying it deletes it.
  - ↗ opens a copy of the conversation: split right, left, down or up, a new tab or a new window.
  - ≡ unfolds the links found in its answers (web pages open in your default browser) and the files git sees changed in its folder.
  - 🗀 files it into a group, or a new one.
  - ✕ closes a waiting session, after a confirmation in the pane.
- Groups fold. A group's « + » starts a new session in the folder of its newest session; a group with no open session shows « (0) » and ✕, which deletes it (its closed sessions go back to « No group »).
- ⚙ settings: background (White, Cream, Green or Dark), where ↗ and « + » open (ask each time, or always one place), the RAM line shown or hidden, and a short user guide.
- A Windows notification when an answer that took 60 seconds or more ends.
- Claude Code caps a docked pane at 45% of the terminal's width; the font is Windows Terminal's own (Settings › your profile › Appearance).

## Safety

- Only folders and document types (PDF, text, images, office files…) open directly; anything else, programs and scripts included, is shown selected in Explorer, never run.
- A session is closed only after « Yes, close » in the pane, and only if it is still the same waiting session.
- CLIdesk never writes Claude Code's own files; its own data (groups, names, notes, folds, settings) sits in its plugin store.

## What it reads

CLIdesk reads, read-only, files that Claude Code keeps under its config folder (`%USERPROFILE%\.claude` by default): the session files of running sessions (`sessions\*.json`) and the conversation history files (`projects\**\*.jsonl`). Their formats are not documented and a Claude Code update may change them: a part that cannot be read says so in the pane and the rest keeps working.

It also runs `tasklist` and Windows PowerShell (memory, opening a link, the notification), `git status` in a session's folder, `wt` to open a session, and `taskkill` when you confirm a close.

Optional: if the `desktop-gauge` plugin is installed, CLIdesk reads its store file (read-only) for the prompt-cache minutes.

## Develop

```
git clone https://github.com/AyS-0908/clidesk
cd clidesk
claude plugin validate .
claude plugin validate clidesk
claude plugin test clidesk
```

The three checks need no sign-in; the tests run on a mocked file system.

Editor type checks only: `clidesk/tsconfig.json` extends `clidesk/.claude-plugin/types/` (git-ignored), type files that Claude Code writes there. The three checks above do not need them.

## Contributing

Bug reports, ideas and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT, see `LICENSE`.
