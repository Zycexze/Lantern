# Lantern privacy policy

Lantern has no project-operated analytics service. It connects to hosts you configure through Windows OpenSSH. Restoring sessions can reconnect automatically. Terminal input, commands, remote file contents and optional monitoring requests travel over those connections. Your SSH configuration may specify additional systems such as jump hosts.

## On this computer

Lantern keeps workspace data such as host aliases, tab names, notes, preferences and connection diagnostics under `%LOCALAPPDATA%\Lantern`. Windows DPAPI protects the workspace and its backup for your Windows account. This protection does not cover downloaded files, the clipboard, notifications or all WebView2 profile data. Lantern does not save SSH passwords. OpenSSH manages its own configuration, keys and host records.

## On remote hosts

Host monitoring reads system metrics. AI session detection reads process and session metadata to identify conversations. Optional notification hooks save a backup of the affected CLI settings and record status, timestamps, working directories and conversation IDs under `~/.local/state/lantern`. Hook records exclude prompts and command output. Your remote administrator controls access and retention on that host.

## Other services

Windows and WebView2 may send diagnostics according to your system settings. See [Microsoft's privacy statement](https://privacy.microsoft.com/privacystatement). [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) covers project hosting and downloads. If you run Codex or Claude Code, review the applicable terms and privacy policies of [OpenAI](https://openai.com/policies/privacy-policy/) or [Anthropic](https://www.anthropic.com/legal/privacy). Your CLI configuration determines which providers receive requests.

## Uninstall and remove data

1. If you enabled hooks, disable them for each tool on each remote host before removing Lantern. Restart the affected tools. Review any remaining hook records and adjacent `.lantern-backup` files before deleting them.
2. Exit Lantern completely, including the tray icon. Delete the extracted application directory.
3. To erase local workspaces and browser data, back up anything you need and remove `%LOCALAPPDATA%\Lantern`. Manage downloads separately. Removing Lantern leaves your SSH configuration and remote tmux sessions intact.
