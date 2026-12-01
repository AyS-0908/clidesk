# Contributing to CLIdesk

Thank you for your interest in CLIdesk: bug reports, ideas and fixes are welcome.

CLIdesk runs on Windows only. It is an independent project, not affiliated with or endorsed by Anthropic.

Issues are the place for every question, report and proposal: there is no other contact channel.

## Report a bug

Open an issue with:

- your Windows version, your Claude Code version (`claude --version`) and the CLIdesk version (shown in the pane's title);
- the steps that lead to the problem, what you expected and what you saw;
- a screenshot of the pane if it helps (hide anything private first: folder names, conversation titles).

## Propose a change

- For anything bigger than a small fix, open an issue first, so we can agree on the idea before you spend time on code.
- A pull request needs:
  - Windows, with Windows Terminal and Claude Code;
  - `claude plugin test clidesk` green;
  - `claude plugin validate .` and `claude plugin validate clidesk` passing.
- The plugin lives in `clidesk/`; the README's « Develop » section gives the commands. CI runs the same three checks on a Windows runner; for a first contribution, it starts once a maintainer has looked at your changes and approved the run.

## How a change is brought in

This repository is published from a maintainer's working copy, where every release goes through extra checks. So pull requests are not merged with GitHub's button. Instead:

1. A maintainer reviews your pull request and may ask for changes.
2. Once it is accepted, the maintainer applies your change in that working copy, runs the tests and checks again, and publishes it in a commit that credits you as co-author (a `Co-authored-by:` line).
3. Your pull request is then closed with a thank-you that names that commit.

GitHub will show your pull request as « Closed », not « Merged »: that is only how this repository works, and the commit still carries your name. An idea accepted from an issue is built the same way.

Thank you for helping make CLIdesk better.
