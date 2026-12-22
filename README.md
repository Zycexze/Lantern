# Lantern

**Lantern is a lightweight SSH session manager for Windows.** Connect to multiple Linux hosts, switch between terminals, edit remote files, and run Codex or Claude Code where your projects live. When you restart your PC or lose your connection, Lantern tries to reattach to your running tmux sessions.

## Why Lantern?

Imagine you have four tmux sessions on one server. Codex is working in one, Claude Code in another, a test suite is running in the third, and the fourth is streaming logs. Your laptop restarts. Everything is still running on the server, but you have to open four terminals, log in, look up the session names, and run `tmux attach` for each one. If an AI tool has exited, you also have to find the right conversation in its history.

Here's how that workflow looks in Lantern.

1. **Connect once.** Pick a host, select all four sessions, and click **Open 4 sessions** (開啟 4 個工作). Tabs using the same SSH alias and port share a connection, so you usually authenticate once.
2. **Arrange your workspace.** Put the tests next to the logs, pin the tab you're working in, and give it a descriptive name. Your original tmux session names stay intact.
3. **Pick up where you left off.** Close Lantern with those tabs open. The next time you launch it, Lantern restores the tab order, split layout, and active tab. After any required authentication, it reattaches to the sessions that are still running.

![Lantern's tmux picker showing four unselected sessions — data, logs, api, and web](docs/images/tmux.png)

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

Version **1.0.0** is an unsigned build for Windows 11 x64. It requires .NET Framework 4.8, the WebView2 Runtime, and the Windows OpenSSH Client.

[Code signing policy](#code-signing-policy) · [Privacy policy](PRIVACY.md) · [MIT license](LICENSE)

To build from source, install Git and run the following commands in **PowerShell 7**. The first build downloads dependencies and verifies their checksums.

```powershell
git clone https://github.com/Zycexze/Lantern.git
cd Lantern
.\build.ps1
.\bin\Lantern.exe
```

[Download Lantern for Windows x64](https://github.com/Zycexze/Lantern/releases/latest/download/Lantern-Windows-x64.zip), extract the entire archive and run `Lantern\Lantern.exe`. Keep `Transport.exe`, `mux.py`, the DLLs, and the `ui` folder alongside the executable.

### 2. Choose a host and connection mode

Go to **Hosts** (主機管理) → **SSH Config** and select an existing alias, or choose **New connection** (新增連線) and enter an alias or `user@host`. On first connection, verify the host key fingerprint and follow the authentication prompts in the terminal.

| Mode | Best for | Remote requirements | Shared login | After a disconnect |
| --- | --- | --- | --- | --- |
| tmux session (tmux 工作) | Long-running development, tests, and AI tools | Linux, Python 3.6+, tmux | Yes | Reattach to surviving sessions |
| SSH terminal (SSH 終端) | Quick commands and file editing | Linux, Python 3.6+ | Yes | Start a new shell |
| Native SSH (原生 SSH) | Devices with only SSH available | SSH server | No | Log in again |

The shared modes run the bundled Python relay on the remote host over SSH. They require no background service installation or additional listening port. Native SSH uses a separate OpenSSH connection and does not provide the file explorer, AI integration, or host metrics.

### 3. Create or attach to tmux sessions

**Create on a connected host.** Click **New tmux** (新增 tmux) on the Hosts page, use the + button by the tabs, or press **Ctrl + Shift + T**. The picker defaults to the current shared connection. Choose a host, type a session name, and press Enter to create and open it. You can also open a plain SSH shell or browse existing sessions from the same picker.

**Start tmux from a shell.** Run `tmux new -s work` or attach to an existing session inside a shared SSH terminal. Lantern checks the remote terminal device against tmux clients about every three seconds. When a match is found, the current tab takes the session name and can reconnect to it. Detach back to the original shell to return to shell mode. Other remote sessions are available in the session picker without cluttering the sidebar. This requires the default tmux socket and access to Linux process information. Native SSH and additional SSH hops inside the terminal are outside the shared connection.


Click **tmux** next to the host and select the sessions you want. The picker starts with no sessions selected, including after a rescan. You can select individual sessions or explicitly select all unattached sessions. Selecting an attached session shares that terminal with other clients. You can also enter a name to create a new session.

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

Press **Ctrl + Shift + E** or click the folder icon to toggle the explorer on the right side of the workspace. Open a file to edit it above the terminal, then drag either divider to adjust the layout. Close the editor to give the terminal its full height again.

Each SSH tab remembers its directory, filter, open file, selection, scroll position, and panel dimensions. Switching tabs or hiding the explorer keeps edits in memory. An orange dot marks unsaved changes. Restarting Lantern reloads the file from the remote host when you return to that session. Save before quitting. The workspace stores paths and view settings locally, without saving drafts or remote file contents.

The first time you open the explorer, it follows the current shell or active tmux pane. Use the terminal icon above the file list to jump to the terminal's working directory again. If Lantern cannot determine the directory, it opens your remote home directory. The path bar accepts absolute paths and paths beginning with `~/`.

Markdown opens as a formatted document. Use **Source** (原始碼) and **Preview** (預覽) to switch views without changing the file. Preview uses your current edits. JSON is indented for display, CSV and TSV open as tables, and PNG, JPEG, GIF, WebP and BMP images open read-only. Markdown previews display embedded HTML as text and do not fetch external images.

![Lantern with README.md above the terminal and the remote file explorer on the right](docs/images/files.png)

- **Upload** files or whole folders from Windows File Explorer. Drop them on the current view or a highlighted subfolder. Lantern preserves nested and empty folders. An existing name blocks that item, including the entire subtree of a conflicting folder. Completed items remain if you cancel a batch.
- **Manage files** in the right pane. Filter names, create files and folders, or hover over a file to reveal the download button. Press **Ctrl + S** to save or **Esc** to focus the terminal without closing the editor.
- **Delete** a file, symbolic link, or folder with the trash icon or the Delete key on a focused row. For folders, review the host, full path, item counts, and total size. **Confirming permanently deletes the entire tree.** Lantern checks the tree again before deletion, skips following symbolic links, and blocks deletion if the open file inside has unsaved edits. Deletion cannot be undone and a failure may leave a partially deleted folder.
- **Transfer large files** in 512 KiB chunks with progress and cancellation. There is no fixed transfer size cap. Make sure the destination has enough free space. An interrupted connection may leave a hidden .lantern-*.part file on the remote host.
- Edit one UTF-8 document up to **8 MiB** at a time. Larger files can still be uploaded and downloaded. Lantern reads up to 3,000 entries per directory and displays 300 matches at a time.
- Creating or uploading a file never overwrites an existing name. Files with mixed line endings, symbolic links, and files with multiple hard links open read-only. Binary files can be downloaded.
- Lantern checks the remote file version before saving. If another process changed the file or the connection dropped, copy your edits before reopening the file.
- Saving replaces the original file with a temporary file in the same directory, so you need write access to that directory. Lantern preserves ownership and ordinary permission bits. ACLs, extended attributes, and special permission bits may be lost.

## Keyboard and mouse shortcuts

With **Copy on selection** (選取即複製) enabled in Preferences, drag to select text and release to copy it to the Windows clipboard. Press **Ctrl + V** to paste it into the active terminal. This also works in detached windows and when tmux enables mouse tracking. Ordinary clicks still go to the remote application. Hold **Alt** while dragging to send a drag to the remote application, for example to resize a tmux pane.

| Shortcut | Action |
| --- | --- |
| Ctrl + Shift + K or Ctrl + Shift + P | Search hosts and sessions. Press Enter to open the first match. |
| Ctrl + Shift + T | Create a tmux session on a connected host or open another SSH shell |
| Ctrl + Tab | Switch between the two most recent tabs |
| Pencil on the active tab or double-click the tab | Rename the tab in place. Enter saves, Esc cancels, and clearing the name restores the original. The remote tmux name stays unchanged. |
| F2 | Edit the display name, notes, and pin status |
| Ctrl + C / Ctrl + V | Copy selected text or paste. With no selection, Ctrl + C interrupts the running command. |
| Shift + Enter / Ctrl + Enter | Insert a newline in a multiline prompt. Lantern sends a bracketed line feed when supported, otherwise Ctrl + J. Some shells interpret Ctrl + J as submit. |
| Ctrl + Shift + C / Ctrl + Shift + V | Copy or paste in the terminal |
| Right-click in the terminal | Copy the selection, or paste if nothing is selected |
| Ctrl + F | Search terminal history or the open document |
| Ctrl + Shift + E | Toggle the remote file explorer |
| Ctrl + Mouse wheel | Adjust terminal font size |
| Ctrl + Click a URL | Open the link in the default browser |
| F11 / Esc | Enter or leave focus mode |

Connection indicators use **green** for connected, **amber** for connecting or waiting to retry, **red** for a failed connection or missing session, and **gray** for paused or detached. Lantern samples host metrics every three seconds by default. You can turn monitoring off in **Preferences** (偏好設定).

**Select across screens.** With copy on selection enabled, keep the left mouse button down and scroll up or down to extend or shorten the selection. Release to copy. For tmux on a shared SSH connection, Lantern requests up to 1,000 lines of available pane history on demand and shows a temporary plain-text view. Wait for the view to scroll before releasing. Zoom a split tmux pane first. Native SSH and applications without tmux history can only use locally available scrollback.

## Arrange terminals

Choose **三欄** for three equal columns or **三列** for three equal rows. For a narrow pane beside a wider one, hold Shift while dragging a tab to an edge. Dividers also snap at one third and two thirds.

Open **Split** (分割畫面) to arrange two terminals side by side (左右), stack them (上下), or tile four terminals (四宮格). Presets use the current tab and visible panes first, fill remaining slots from the tab strip and preserve tab order. Hover over a preset to see which sessions it will use.

Drag a tab or a pane title over the terminal area. The amber outline previews where it will land. Drop near an edge to split a pane or at the outer edge to split the whole workspace. With at least three terminals in the arrangement, you can drop in a corner for a quarter layout. Drag an existing pane onto the center of another to swap them. Press Esc to cancel.

Drag the divider to resize, double-click it to balance the two sides, or double-click a pane title to zoom and restore. Drag outside the main window to open a connected session in a separate window on the target monitor.

## Connection diagnostics

Click **連線診斷** in the bottom-right corner of a terminal to see the current tab's connection history. Each automatic retry and successful reattachment has its own timestamp. When a shared connection ends, Lantern records the most recent probe latency, consecutive unanswered probes and the number of affected channels when available.

Shared sessions use the existing heartbeat, normally sent every three seconds. A probe counts as unanswered after three seconds. Round-trip time includes scheduling and remote processing. A busy server can delay replies even on a healthy network. An SSH timeout or reset alone cannot identify where the fault occurred.

The report distinguishes local stops, remote session exits and recognized OpenSSH errors. An unclassified disconnect appears as **原因未明**. Native SSH tabs have no shared heartbeat or separate diagnostic output, so they provide fewer details.

Lantern retains the last 300 events across tabs in the encrypted workspace. Entries use a session ID and structured event fields. They exclude raw console output, credentials, hostnames and terminal commands. Use **清除此分頁紀錄** to clear the current tab's history.

## Code signing policy

Lantern v1.0.0 is unsigned. We are applying to the SignPath Foundation. Approval is pending and no release has been signed through the program. The following credit will apply only to releases signed through it.

> Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

[Zycexze](https://github.com/Zycexze) is the sole committer, reviewer and signing approver. The maintainer reviews outside contributions and must manually approve each signing request after verifying its source revision and Windows CI results. Signing requires MFA for repository and SignPath access. Only Lantern.exe and Transport.exe built from this repository through GitHub Actions are eligible. Third-party binaries retain their original signatures and licenses.

See the [privacy policy](PRIVACY.md) for data handling and removal instructions. Lantern's own source is available under the [MIT license](LICENSE).

## SSH configuration and privacy

- **Local integrity checks.** Lantern checks runtime files against a SHA-256 manifest embedded in the main executable before opening the workspace. Keep the files from one build together. If verification fails, extract a fresh copy from a trusted release into a new folder. Close the app before rebuilding or replacing files.
- **Local transport.** Lantern checks the connected helper process against the one it launched. The helper checks the pipe server PID before reading SSH arguments. These checks assume a trusted main executable and Windows account. See the [security plan](docs/security-plan.md) for scope and limitations.

- **Host import.** Lantern saves selected aliases and leaves your SSH config unchanged. The importer skips wildcard, negated, and duplicate host entries. It supports relative `Include` paths within `.ssh`. Your local OpenSSH client resolves the actual connection settings.
- **Authentication.** Lantern does not store or replay SSH passwords. Restarting the app, losing a connection, or changing the alias or port may require authentication again. Jump hosts, key passphrases, and multi-factor authentication may add prompts.
- **Workspace migration.** Lantern protects workspace.dat and its backup under %LOCALAPPDATA%\Lantern using Windows DPAPI for the current account. It verifies encrypted copies before removing plaintext workspace files. Keep a secure backup before upgrading. Older releases cannot read this format. Avoid alternating between versions. Disk snapshots and browser storage remnants may still contain earlier data.
- **Locking.** Open Preferences → 安全性 to enable Windows Hello or an idle timer. Both are off by default. Locking hides terminal windows and blocks interactive actions while retaining SSH connections. Transfers may be interrupted. Unlock with configured Windows Hello or lock Windows with Win + L and sign back in.
- **Terminal input.** The default paste confirmation covers multiline text and control characters. Remote notification hook changes require confirmation in a native Windows dialog.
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
