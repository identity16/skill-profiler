# Codex agreement check

Measures how often skill-profiler's read rule for Codex agrees with Codex's own implicit-skill detector (`detect_implicit_skill_invocation_for_command`), over the commands in your own Codex sessions. Not part of the package; run it when Codex's detector changes.

1. Build the oracle — a thin wrapper around Codex's detector at a release tag (Rust toolchain needed). Copy `codex-rs/Cargo.lock` from the same tag next to `Cargo.toml` first; unpinned dependencies do not build.
   ```
   cargo build --release --manifest-path oracle/Cargo.toml
   ```
2. Extract commands and run both rules:
   ```
   node extract.mjs > extracted.jsonl
   oracle/target/release/codex-skill-oracle < extracted.jsonl > oracle.jsonl
   node compare.mjs extracted.jsonl oracle.jsonl
   ```

`compare.mjs` prints the tally, then every command where the two disagree. Record the result in `ARCHITECTURE.md`.
