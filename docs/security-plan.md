# Lantern security plan

## Scope and assumptions

The protected assets are authenticated SSH sessions, remote files, terminal input, local workspace metadata and release artifacts. An authenticated session can perform operations allowed by its remote account. Separate hosts share the desktop UI process, and tabs on one endpoint can share a login. Treat remote bytes and on-disk application files as separate trust boundaries.

This is a defensive design review. No live systems were probed. Ordinary feature development continues alongside these changes.

## Current status in 0.11.0

The build embeds an inventory of runtime files. The app validates this inventory before creating the workspace UI. The Windows named pipe uses a local-user ACL and process identity checks. Each login process tree belongs to a separate Windows job with termination on close. The shared relay lowers its integrity level after launching OpenSSH. OpenSSH retains normal account access. The main UI still interprets session data for all hosts. This is partial separation, not a full AppContainer sandbox.

The host application checks the active download channel, selects the local destination, confirms notification hook changes against the login endpoint and prompts before multiline terminal paste by default. The Windows session lock hides primary and detached views. Idle locking and Hello are opt-in. Users can sign back into Windows to unlock when Hello is unavailable.

Workspace data, preferences, diagnostics and backups use per-user DPAPI. Legacy files are migrated on first use. The window rectangle and WebView2's browser profile are outside that protection. Recovery is local to the Windows account. Keep a secure pre-upgrade backup if a downgrade is required.

CI runs checks with read-only repository permissions. Manual runs can upload a short-lived build artifact for review. The workflow cannot publish a release. Paid signing is deferred.

## Priorities and acceptance criteria

1. **Application files and local IPC.** Bind a fixed set of helper, relay, UI and dependency files to the build. Refuse startup on a mismatch before opening a workspace or starting SSH. Keep validated files read-only for the app lifetime. Check the OS-reported named pipe peer against the launched helper and check the server PID from the helper. Do not send executable paths over the pipe. Test a valid build, mismatched and missing files, peer rejection and normal reconnects.
2. **Release identity (deferred).** If a trusted signing identity is available, sign the helper before computing its digest, then sign and timestamp the main executable. Keep signing credentials outside the repository. An embedded digest list alone assumes the main executable is trusted.
3. **Runtime separation.** Scope native operations to the active endpoint and evaluate process isolation for remote parsing. Verify isolation with two simulated hosts, including file transfers, cancellation, detached tabs and reconnects. Measure tab-switch latency and memory before rollout.
4. **Local privacy and workstation policy.** Plan a reversible migration for workspace metadata and backups using Windows user-scoped storage protection. Test recovery, logout, lock and unlock without losing drafts. Keep session lock and paste policies compatible with ordinary terminal workflows.

## Limits

Process IDs establish which local process owns a pipe endpoint, not publisher identity. These checks cannot protect a fully compromised Windows account, a replaced main binary, a compromised build system, or a hostile remote administrator. Startup validation runs after the OS and CLR load the executable. Do not treat it as a substitute for OS application control or code signing.

## Release gates

Run the guard suite and isolated WebView2 workflow tests. Exercise terminal input, clipboard, shared login, transfer, detached windows, restart and reconnect. Verify the packaged file set and hashes. Validate Windows signing separately before claiming a signed release. Keep production hostnames, secrets and workspace files out of tests and published artifacts.

## References

- [Windows named pipe client PID](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getnamedpipeclientprocessid)
- [Windows named pipe server PID](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getnamedpipeserverprocessid)
- [Microsoft Authenticode](https://learn.microsoft.com/en-us/windows-hardware/drivers/install/authenticode)
