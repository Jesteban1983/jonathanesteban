# Secret handling and agent-output policy

## Hard rules for agents, bots, logs, and memory

- Never read, cat, print, summarize, quote, or attach the contents of `.env`, credential stores, private keys, tokens, or secret-manager output.
- Do not place secrets in prompts, chat, agent memory (including `MEMORY.md`), source code, test fixtures, screenshots, shell arguments, or logs.
- When checking configuration, report only presence/absence and use redacted placeholders. Do not echo a value, even partially.
- Do not use `env`, `printenv`, `set -x`, verbose HTTP tracing, shell tracing, or commands that dump config/credentials.
- Keep secrets in a dedicated secret manager or protected runtime file; grant only the service account that needs access. Environment files should be mode `0600` and excluded from Git.
- Treat any secret observed in chat, output, memory, logs, or a commit as compromised. Local filtering cannot make a disclosed credential safe; rotate/revoke it.

## Local Git guard

Install in each clone with `bash scripts/security/install-secret-guard.sh`. It scans staged blobs before commit, blocks sensitive filenames and common token patterns, never prints matched content, and fails closed if scanning cannot complete. Rules are heuristic and can miss secrets or produce false positives. The hook is local, can be bypassed, and is not transported with Git; enforce server-side secret scanning and branch protection as well.

Before push, review the exact staged file list and diff. Do not push unrelated or unreviewed changes.
