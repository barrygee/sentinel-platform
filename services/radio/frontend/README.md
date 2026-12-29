# @sentinel/radio

The radio hub's web part. An app has it whenever it runs the hub (`radio` in its
`components`), with or without the SDR section. It provides:

- **The Radios card** of Settings › SDR: every radio, the SDR hosts they come from,
  and adding, editing and removing them.
- **The `receivers` capability**: the list of radios, and starting, stopping and
  reading the decoders (APRS, AIS) that run on them.

Tuning and saved frequencies are not here: they are the `listening` capability,
which the SDR section provides.

It is a Module Federation remote, built into `remotes/radio/`. It imports only
`@sentinel/ui`, `@sentinel/shell-api` and its own files.

```bash
npm run lint -w @sentinel/radio
npm run typecheck -w @sentinel/radio
npm run test:coverage -w @sentinel/radio   # 100% coverage gate
```
