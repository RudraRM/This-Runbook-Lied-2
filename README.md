# This Runbook Lied

A desktop app (macOS Apple Silicon + Intel, Windows, Linux). Upload an IT runbook with an incident ticket and the app will:

1. **Examine** it: pull out the ticket, the problem, and every command.
2. **Find the lie**: check each step against the machine it runs on (missing commands, wrong paths). Any mismatch is the state **404 This Runbook Lied**.
3. **Plan a fix**: swap in corrected commands where it can (`ifconfig` to `ip addr`, `service x y` to `systemctl y x`, near-match file paths, and so on). High-risk commands start unchecked.
4. **Ask for approval**, then run only the approved steps, stopping at the first failure.
5. **Summarize** the session.

Supported runbook syntax: fenced code blocks, lines starting with `$ `, and numbered or bulleted `` `commands` ``. Try `samples/sample-runbook.md`.

## Download
Go to **Releases**, download the zip for your system, unzip, double-click.
- macOS: right-click the app, then **Open** the first time (the app is not notarized).
- Windows: if SmartScreen appears, choose **More info**, then **Run anyway**.
- Linux: run `This Runbook Lied` inside the unzipped folder.

## Build (on GitHub, not your computer)
Actions tab, **Build apps**, **Run workflow**. Zips appear as artifacts. Push a tag like `v1.0.0` to publish them as a Release.
