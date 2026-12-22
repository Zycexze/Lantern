# Security

Use **Security → Report a vulnerability** on GitHub if available. Otherwise open an issue asking the maintainer for a private channel without describing the issue publicly.

Include the Lantern version, Windows version, connection mode and a short description using fictional hosts. Never include private keys, credentials, SSH configuration, transcripts, workspace files or identifying screenshots.

Use trusted builds and verify server identities. Lantern is unsigned. A checksum is useful only when compared with a trusted reference.

Lock Windows when leaving the workstation. A locked Lantern window keeps SSH connections alive. Close Lantern to disconnect. Remote tmux jobs can continue. Report unexpected access to your administrator.

See the [security plan](docs/security-plan.md) for the current isolation boundaries.
