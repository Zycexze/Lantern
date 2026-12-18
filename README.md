# Lantern

**Lantern is a lightweight SSH session manager for Windows.** Connect to multiple Linux hosts, switch between terminals, edit remote files, and run Codex or Claude Code where your projects live. When you restart your PC or lose your connection, Lantern tries to reattach to your running tmux sessions.

## Why Lantern?

Imagine you have four tmux sessions on one server. Codex is working in one, Claude Code in another, a test suite is running in the third, and the fourth is streaming logs. Your laptop restarts. Everything is still running on the server, but you have to open four terminals, log in, look up the session names, and run `tmux attach` for each one. If an AI tool has exited, you also have to find the right conversation in its history.

Here's how that workflow looks in Lantern.

1. **Connect once.** Pick a host, select all four sessions, and click **Open 4 sessions** (開啟 4 個工作). Tabs using the same SSH alias and port share a connection, so you usually authenticate once.
2. **Arrange your workspace.** Put the tests next to the logs, pin the tab you're working in, and give it a descriptive name. Your original tmux session names stay intact.
3. **Pick up where you left off.** Close Lantern with those tabs open. The next time you launch it, Lantern restores the tab order, split layout, and active tab. After any required authentication, it reattaches to the sessions that are still running.

![Lantern's tmux picker with four sessions selected — data, logs, api, and web](docs/images/tmux.png)

*The screenshots use simulated hosts and sample data. The current interface is in Traditional Chinese.*

**tmux keeps processes running on the server. Lantern remembers which sessions to reconnect to.** You can also use Lantern without tmux for a quick SSH shell. If that shell disconnects, reopening the tab starts a new shell.

## Features

| Task | What Lantern does |
| --- | --- |
| Manage multiple hosts | Import aliases from `~/.ssh/config` in batches, star favorite hosts, and search recent connections. |
| Reconnect to your work | Discover existing tmux sessions, create new ones, and retry dropped connections. Use **Reconnect all** (全部接回) to retry manually. |
| Work across terminals | Split tabs horizontally or vertically across hosts, resize panes, double-click a pane title to zoom, or drag a tab into a separate window. |
| Resume AI conversations | Detect the active Codex or Claude Code conversation. If the tool exits, use the captured conversation ID to resume in a new tmux session. |
| Edit remote files | Browse from the terminal's working directory, filter names, create files and folders, edit text, and transfer files. |
| Monitor hosts | Check round-trip latency, CPU, memory, network traffic, and NVIDIA GPU usage when available. |

## Quick start

### 1. Run Lantern on Windows

Version **0.6.2** is an unsigned Windows 11 x64 prototype. It requires .NET Framework 4.8, the WebView2 Runtime, and the Windows OpenSSH Client.

To build from source, install Git and run the following commands in **PowerShell 7**. The first build downloads dependencies and verifies their checksums.

```powershell
git clone https://github.com/Zycexze/Lantern.git
cd Lantern
.\build.ps1
.\bin\Lantern.exe
```

If you already have `Lantern-Windows-x64.zip`, extract the entire archive and run `Lantern\Lantern.exe`. Keep `Transport.exe`, `mux.py`, the DLLs, and the `ui` folder alongside the executable.

### 2. Choose a host and connection mode

Go to **Hosts** (主機管理) → **SSH Config** and select an existing alias, or choose **New connection** (新增連線) and enter an alias or `user@host`. On first connection, verify the host key fingerprint and follow the authentication prompts in the terminal.

| Mode | Best for | Remote requirements | Shared login | After a disconnect |
| --- | --- | --- | --- | --- |
| tmux session (tmux 工作) | Long-running development, tests, and AI tools | Linux, Python 3.6+, tmux | Yes | Reattach to surviving sessions |
| SSH terminal (SSH 終端) | Quick commands and file editing | Linux, Python 3.6+ | Yes | Start a new shell |
| Native SSH (原生 SSH) | Devices with only SSH available | SSH server | No | Log in again |

The shared modes run the bundled Python relay on the remote host over SSH. They require no background service installation or additional listening port. Native SSH uses a separate OpenSSH connection and does not provide the file explorer, AI integration, or host metrics.

### 3. Attach to existing tmux sessions

Click **tmux** next to the host and select the sessions you want. Lantern leaves sessions with other clients attached unchecked by default. Selecting one shares that terminal with the other clients. You can also enter a name to create a new session.

- **To reconnect next time**, leave the tabs open and close the entire app.
- **To stop reconnecting to one session**, close its tab. The remote tmux session stays available for manual attachment.
- **To take a temporary break**, pause a session in the sidebar. Reconnect all skips paused sessions.

Lantern scans the default tmux socket only. If the server restarts, a session is deleted, or the host terminates processes on logout, rescan to see which sessions remain. Switching sessions inside tmux does not change the session Lantern associates with the tab.

## Codex and Claude Code

Start the CLI in your remote terminal as usual. Right-click the tab and choose **AI monitoring and recovery** (AI 監控與恢復) to see the detected tool, working directory, and conversation ID.

| Situation | How to continue |
| --- | --- |
| The tool is still running in tmux | Reattach to the original session. You can continue without running a resume command. |
| The tool exited and Lantern captured its conversation ID | Check the directory and ID, then select **Resume in new tmux** (在新 tmux 恢復此對話). Lantern runs `codex resume` or `claude --resume` with that ID. |
| Lantern cannot verify the ID | Choose the conversation manually in the CLI's history. Lantern won't guess based on the most recent file in the directory. |

Automatic detection checks the foreground Linux processes, Claude's process records, and the names of open conversation files. For tmux, Lantern follows the active pane of each session. Detection works without hooks, but depends on the CLI version and remote permissions. Resuming requires the conversation history to remain on the host and the CLI, tmux, and Python 3 to be on the SSH login's `PATH`.

<details>
<summary>Optional notifications for task completion, failures, and permission requests</summary>

Open **AI monitoring and recovery → Advanced** (進階) and enable hooks for the tool you use. After confirmation, Lantern backs up the remote settings and merges its hooks into the existing configuration. Restart the affected CLI. In Codex, use `/hooks` to review and trust the hooks. Lantern never approves commands on your behalf.

- Default configuration paths are `~/.codex/hooks.json` and `~/.claude/settings.json`. Lantern respects `CODEX_HOME` and `CLAUDE_CONFIG_DIR` from the SSH login environment. The adjacent `.lantern-backup` file holds only the version before the latest change.
- Lantern stores the event script and latest status under `~/.local/state/lantern` on the remote host. Records include the tool, conversation ID, directory, state, and timestamps. They exclude prompts and tool output.
- The sidebar shows the latest event. Background tasks can trigger Windows notifications. Brief transitions may be missed between updates.
- Turning off automatic detection stops Lantern from reading events. To remove the hooks, select **Disable** (停用) under Advanced. The script and existing records remain on the host.

Supported events vary by version. See [Codex hooks](https://developers.openai.com/codex/hooks/) and [Claude Code hooks](https://code.claude.com/docs/en/hooks).

</details>

## Remote file explorer

Press **Ctrl + Shift + E** or click the folder icon to open the working directory of the current shell or active tmux pane. If Lantern cannot determine the directory, it opens your remote home directory. The path bar accepts absolute paths and paths beginning with `~/`.

![Lantern's remote file explorer with a directory listing on the left and README.md open in the editor on the right](docs/images/files.png)

Filter filenames, create files and folders, or upload a file from the left pane. Hover over a file to reveal its download button. Press **Ctrl + S** to save or **Esc** to return to the terminal.

- Edit one UTF-8 document at a time. Reads, saves, uploads, and downloads are limited to **512 KiB per file**. Lantern reads up to 3,000 entries per directory and displays 300 matches at a time.
- Creating or uploading a file never overwrites an existing name. Files with mixed line endings, symbolic links, and files with multiple hard links open read-only. Binary files can be downloaded.
- Lantern checks the remote file version before saving. If another process changed the file or the connection dropped, copy your edits before reopening the file.
- Saving replaces the original file with a temporary file in the same directory, so you need write access to that directory. Lantern preserves ownership and ordinary permission bits. ACLs, extended attributes, and special permission bits may be lost.

## Keyboard and mouse shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + K or Ctrl + Shift + P | Search hosts and sessions. Press Enter to open the first match. |
| Ctrl + Tab | Switch between the two most recent tabs |
| F2 or double-click a tab | Edit the display name, notes, and pin status |
| Ctrl + C / Ctrl + V | Copy selected text or paste. With no selection, Ctrl + C interrupts the running command. |
| Ctrl + Shift + C / Ctrl + Shift + V | Copy or paste in the terminal |
| Right-click in the terminal | Copy the selection, or paste if nothing is selected |
| Ctrl + F | Search terminal history or the open document |
| Ctrl + Shift + E | Open the remote file explorer |
| Ctrl + Mouse wheel | Adjust terminal font size |
| Ctrl + Click a URL | Open the link in the default browser |
| F11 / Esc | Enter or leave focus mode |

Connection indicators use **green** for connected, **amber** for connecting or waiting to retry, **red** for a failed connection or missing session, and **gray** for paused or detached. Lantern samples host metrics every three seconds by default. You can turn monitoring off in **Preferences** (偏好設定).

## SSH configuration and privacy

- **Host import.** Lantern saves selected aliases and leaves your SSH config unchanged. The importer skips wildcard, negated, and duplicate host entries. It supports relative `Include` paths within `.ssh`. Your local OpenSSH client resolves the actual connection settings.
- **Authentication.** Lantern does not store or replay SSH passwords. Restarting the app, losing a connection, or changing the alias or port may require authentication again. Jump hosts, key passphrases, and multi-factor authentication may add prompts.
- **Local workspace.** `%LOCALAPPDATA%\Lantern\workspace.json` and its backup, `workspace.json.bak`, may contain host aliases, session names, notes, paths, and conversation IDs. Keep these files private and avoid putting secrets in notes.
- **Test data.** The repository's [sample SSH config](tests/fixtures/config) contains fictional entries for parser tests. Keep your own SSH config and private keys outside the project directory.

## Development and testing

After building the app, run these commands from the repository root.

| Command | Purpose |
| --- | --- |
| `.\tests\run.ps1` | Test startup, tabs, split panes, reconnection, Zhuyin input, clipboard shortcuts, and file explorer behavior with a separate profile and simulated SSH hosts |
| `python tests/monitor_test.py` | Test conversation detection, hooks, file operations, and save conflicts using temporary files and simulated processes |
| `.\package.ps1` | Rebuild and create `Lantern-Windows-x64.zip` |

Most tests use local simulations. Real-world Linux and tmux configurations, AI CLI versions, Microsoft Zhuyin candidate selection, network changes, and sustained heavy workloads still need validation.

Further reading in Traditional Chinese — [Feasibility study](Lantern-Feasibility.md) · [Product and technical specification](Lantern-Spec.md)
