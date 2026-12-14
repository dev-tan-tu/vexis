<p align="center">
  <img src="build/icon.png" alt="Vexis logo" width="128" height="128" />
</p>

<h1 align="center">Vexis</h1>

<p align="center">
  <strong>A unified desktop workspace for Claude Code, OpenAI Codex, Google Antigravity, and Muse AI.</strong><br />
  Built on <a href="https://shanflow.dev">ShanFlow</a> — hand real work to multiple coding agents side by side and stay focused while they run.
</p>

---

## About & Origin

**Vexis** is a customized, four-engine evolution built on top of **[ShanFlow](https://shanflow.dev)** (originally created by Mai Hữu Lợi at [thebigseadev/shanflow](https://github.com/thebigseadev/shanflow)). It preserves ShanFlow's calm, local-first desktop architecture and existing session/data compatibility while unifying **four AI coding engines** — **Claude Code**, **Codex**, **Antigravity**, and **Muse AI** — under a single cohesive brand and workflow.

## What it does

Vexis runs **Claude Code**, **OpenAI Codex**, **Google Antigravity**, and **Muse AI** with your own sign-in, side by side in one desktop app.

- **Four engines, one workspace.** Pick Claude Code, Codex, Antigravity (`agy`), or Muse AI (`muse acp` / Muse2API bridge) per session. Sessions can message one another, spawn nested sessions, and register additional ACP-compatible CLI agents via declarative JSON packs.
- **Organized the way work is.** Projects, sessions, nested sessions, git worktrees, and groups live in one sidebar, with fast full-text search across every transcript.
- **Review before you trust.** The Changes panel shows every edit with git diffs, history, and commits right next to the thread. Shadow git checkpoints let you snapshot, diff, and safely restore workspace files.
- **Panels where you want them.** Open Changes, Files, Terminal, or Browser panels as a popover, side dock, full screen, or separate window.
- **Smart Run & Side Chats.** Launch project dev servers and test commands directly from Vexis so agents can inspect live output, and open side chats beside any thread without interrupting ongoing work.
- **Multi-engine Limits & Insights.** Track live plan quotas, token usage, and per-engine cost dashboards across Claude, ChatGPT/Codex, Antigravity, and Muse2API accounts.
- **Rules Sync & Web Companion.** Sync instruction rules across Claude, Codex, Muse, Antigravity, and Cursor, and approve permissions or reply to running sessions from the built-in authenticated **Vexis Companion** web UI.
- **⌘K for everything.** One command palette for every navigation, panel, and session action.
- **Seamless ShanFlow & CLI history.** Existing ShanFlow data (`ShanFlow` user data directory), Claude Code sessions, and Codex threads carry over automatically.

## Direct to your providers — no middleman server

Your code, prompts, and credentials go directly to the provider you choose (Anthropic, OpenAI, Google, or your configured Muse / Muse2API endpoint), exactly as when running their CLIs directly. Vexis does not proxy your code, prompts, file names, or paths through any third-party Vexis or ShanFlow server.

## Setup Muse AI (via Muse2API)

The recommended way to use **Muse AI** in Vexis (chat, coding, image & video generation with inline share-link playback, and no desktop VPN required) is through **[Muse2API](https://github.com/www222fff/muse2api)**:

1. **Install the `muse` CLI** on your machine (or open **Settings ⚙️ → Muse → Copy install cmd** inside Vexis).
2. **Prepare your Muse2API Base URL & API Key (`m2a-...`):**
   - **Self-hosted (`www222fff/muse2api`):** Run `muse2api` on your machine, VPS, or Android LinuxBox. On first launch it auto-generates an API key (`m2a-...`) in `<MUSE2API_DATA_DIR>/api_key` (or you can set your own via `MUSE2API_API_KEY` in `.env` / `config.env`). Open `http://<host>:<port>/admin` with that key to sign in your Muse web accounts into the pool.
   - **Shared server:** Ask your server admin for the Muse2API `/v1` Base URL and API key.
3. **Connect Muse2API in Vexis:**
   - Open **Settings ⚙️ → Muse → Muse2API (Recommended — No VPN)**.
   - Toggle **Enable Muse2API** on.
   - **Muse2API Base URL:** enter your Muse2API endpoint ending in `/v1` (for example, `https://your-muse2api-domain/v1` or `http://127.0.0.1:18610/v1`) and click **Save**.
   - **Muse2API Key:** paste your `m2a-...` key and click **Save key** (stored encrypted in your OS Keychain).
   - **Models:** keep `muse-spark-1.3, muse-spark-1.2, muse-ember` (or customize as needed).
4. **Start using Muse:** Click **+ New session → Muse**. Vexis automatically bridges the native `muse acp` harness to your Muse2API server, renders generated images and videos inline without bloating local disk, and displays live pool health in the composer **Quota** pill.

## Building from source

Requires **Node.js 20.19+** and at least one supported engine CLI installed and signed in (Claude Code, Codex, Google `agy`, or Muse).

```sh
npm install
npm run dev           # run Vexis from source
npm run build:plain   # typecheck + production bundle without V8 bytecode compilation
npm run build         # typecheck + production bundle with V8 bytecode compilation into out/
npm run test:upgrades # run unit tests
```

### Packaging

```sh
npm run dist:shanflow     # macOS unpacked app (Vexis.app) in release/shanflow/
npm run dmg:shanflow      # macOS DMG + ZIP in release/shanflow/
npm run exe:shanflow      # Windows x64 NSIS installer in release/shanflow/
npm run appimage          # Linux AppImage in release/shanflow/
```

> **Note:** `npm run build` compiles the main process to V8 bytecode using Electron, so it requires a desktop session (not a headless SSH shell) and targets the host CPU architecture. On Linux, Codex must be installed manually and credential storage requires a system keyring (such as GNOME Keyring or KWallet).

## Credits & Licence

Vexis is built upon **[ShanFlow](https://shanflow.dev)** by **Mai Hữu Lợi** and remains governed by the [PolyForm Strict License 1.0.0](LICENSE.md):

- You may read, build, and run the source for personal, non-commercial use.
- Some components retain their own licences; see [LICENSE.md](LICENSE.md) and `build/THIRD-PARTY-NOTICES.txt`.
- Upstream issues and contributions to ShanFlow belong at [thebigseadev/shanflow](https://github.com/thebigseadev/shanflow).

The **ShanFlow** name and logo belong to their original author. The **Claude**, **Codex**, **Antigravity**, and **Muse AI** names and logos are trademarks of Anthropic PBC, OpenAI, Google, and Meta respectively and are not licensed here.

Required Notice: Copyright 2026 Mai Hữu Lợi
