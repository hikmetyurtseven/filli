<div align="center">

<img src="ui/public/filli.svg" alt="Filli Logo" width="84" height="84" />

# Filli — Modern Universal SQL Manager

**Manage 7 SQL database engines from a single fast, soft, security-hardened desktop app powered by a native Rust (`Tokio` + `Axum`) backend and React UI.**

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/%F0%9F%87%B9%F0%9F%87%B7%20T%C3%BCrk%C3%A7e-T%C3%BCrk%C3%A7e%20Oku-1e293b?style=for-the-badge" alt="Türkçe" /></a>
  &nbsp;
  <a href="README.en.md"><img src="https://img.shields.io/badge/%F0%9F%87%AC%F0%9F%87%A7%20English-Active-2563eb?style=for-the-badge" alt="English" /></a>
</p>

<p>
  <a href="https://github.com/hikmetyurtseven/filli/releases/latest"><img src="https://img.shields.io/badge/release-v1.0.6-2563eb?style=flat-square" alt="v1.0.6" /></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Backend-Rust%20(Tokio%20%2B%20Axum)-orange?style=flat-square&logo=rust" alt="Rust" /></a>
  <a href="https://github.com/MarkShawn2020/gemiui"><img src="https://img.shields.io/badge/UI-React%20%2B%20gemiui-3b82f6?style=flat-square&logo=react" alt="React + gemiui" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-64748b?style=flat-square" alt="Windows & Linux" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" alt="MIT License" /></a>
</p>

[Features](#-key-features) • [Supported SQL Engines](#%EF%B8%8F-supported-sql-engines) • [Security Architecture](#-security-architecture) • [Installation](#-download--installation) • [Shortcuts](#%EF%B8%8F-keyboard-shortcuts) • [Build from Source](#%EF%B8%8F-build-from-source)

</div>

---

## Why Filli?

**Filli** is built as a lightweight, fast, and secure alternative to heavy JVM/Electron database clients. It ships as a single native **Rust** executable, spawns zero background CMD/console windows on Windows, and bundles a **100% offline** multi-dialect SQL debugger, auto-fixer, syntax highlighter, and schema-aware IntelliSense engine.

---

## ✨ Key Features

### 🧠 Smart SQL Editor (100% Offline, Zero API Keys)
- **Industry-Standard Syntax Highlighting:** Colorizes SQL keywords (`SELECT`, `FROM`, `WHERE`), operators, functions, data types, strings, numbers, and `--` / `/* */` comments with **VS Code Dark+/Light+**, **Atom One**, **GitHub**, **Monokai**, **Dracula**, and **Solarized** presets — plus per-token color pickers in Settings.
- **Live 7-Dialect Debugger & One-Click Auto-Fix:** Catches typos (`SLECT`, `FORM`, `WEHRE`), unclosed quotes/parentheses, trailing commas, `= NULL` comparisons, missing `WHERE` warnings on `UPDATE`/`DELETE`, cross-dialect incompatibilities (`LIMIT` ↔ `TOP`, `` `...` `` ↔ `"..."`/`[...]`, `ILIKE` ↔ `LIKE`, `::type` ↔ `CAST()`, `IFNULL`/`COALESCE`/`ISNULL`, `NOW()`/`GETDATE()`, `AUTO_INCREMENT`/`SERIAL`/`IDENTITY`, SQLite `TRUNCATE`, ClickHouse `ENGINE`), and server-side missing table/column errors with closest-match one-click fixes.
- **Context-Aware Autocomplete (`Ctrl+Space`):** Live table and `alias.column` suggestions, engine functions, data types, query snippets, SQL formatter (`Ctrl+Shift+F`), and an interactive **Schema & Syntax Reference** sidebar.
- **Persistent SQL Drafts:** Your SQL editor contents are saved automatically per connection/engine/database inside `fili_data` and restored across tab switches, reloads, and restarts.
- **Full Context Menu Support:** Right-click inside the SQL editor, diagnostics, schema tree, result headers/cells, tables, databases, or connections for Run / Run Selection, `EXPLAIN`, Undo/Redo, Cut/Copy/Paste, Toggle Comment (`Ctrl+/`), Upper/Lowercase, Duplicate Line, CRUD/JOIN/CTE snippets, Fix All, Export `.sql`, and copy rows as JSON/CSV/WHERE clauses.

### 🎨 Soft Modern Design, Liquid Glass & Typography
- **14 Modern Themes:** Featuring frosted translucent **Liquid Glass (Dark & Light)** themes alongside `Filli Night`, `Filli Light`, `Dracula`, `GitHub Light/Dark`, `Nord`, `Catppuccin Mocha`, `Tokyo Night`, `Emerald Cyber`, `Sunset (Rose Pine)`, `Monokai Pro`, and `Deep Ocean`.
- **Bundled & Custom Fonts:** Ships with embedded **Inter**, **Nunito**, **JetBrains Mono**, and **Fira Code** (Latin + Latin-Extended), plus system fonts (`Segoe UI`, `Consolas`, `Cascadia Code`, `Arial`, `Verdana`, `Georgia`, etc.) and custom font family support for both UI and SQL code.
- **Granular Appearance Controls:** 8 accent colors, corner softness, font scale, grid density, left/right sidebar, zebra striping, and vertical cell borders.

### 🌍 Native Multi-Language Support (English & Turkish)
- Instant one-click language switching (`🇬🇧 English` / `🇹🇷 Türkçe`) in the app sidebar, Settings, and the **Windows/Linux Setup Wizard**.
- Selecting English in the Setup Wizard switches the installer UI immediately and configures Filli to launch in English out of the box.

### 🚀 One-Click Local & Remote (SSH) SQL Server Installer
- Install any supported SQL engine locally or on a remote Linux server over SSH with automatic OS/distribution and package manager detection (`apt`, `dnf`, `yum`, `pacman`, `zypper`, `apk`), automatically creating a ready-to-use connection profile.

### 🔔 Automatic Version & Dependency Checks
- Verifies system runtime dependencies and GitHub releases on startup; highlights the **Settings** tab with a pulsing amber badge when an update or dependency is available.

---

## 🗄️ Supported SQL Engines

| SQL Engine | Driver / Protocol | Default Port | TLS Verification | Local & Cloud Compatibility |
| :--- | :--- | :---: | :---: | :--- |
| **PostgreSQL** | `tokio-postgres` + `native-tls` | `5432` | ✅ On by default | Local, Supabase, Neon, RDS, Render |
| **MySQL** | `mysql_async` + `native-tls` | `3306` | ✅ On by default | MySQL 5.7 / 8.0 / 8.4, PlanetScale |
| **MariaDB** | `mysql_async` + `native-tls` | `3306` | ✅ On by default | MariaDB 10.x / 11.x |
| **SQLite** | `rusqlite` (bundled C engine) | — | File-based | `.db`, `.sqlite`, `:memory:` |
| **Microsoft SQL Server** | `tiberius` (TDS 8.0 + TLS) | `1433` | ✅ On by default | SQL Server 2016–2025, Azure SQL |
| **ClickHouse** | HTTP/HTTPS SQL (`reqwest`) | `8123` | ✅ On by default | ClickHouse Cloud & Self-Hosted |
| **CockroachDB** | PostgreSQL wire protocol | `26257` | ✅ On by default | CockroachDB Cloud & Local |

---

## 🔒 Security Architecture

Filli applies defense-in-depth protections for local desktop operation:

- **Authenticated Local API & CSRF/DNS-Rebinding Protection:** Generates a fresh 256-bit cryptographic session token on every launch (`X-Filli-Token` + `HttpOnly; SameSite=Strict` cookie) and strictly enforces `Host`, `Origin`, and `Sec-Fetch-Site` headers.
- **DPAPI Credential Encryption & Strict Permissions:** Stored database passwords on Windows are encrypted with **Windows DPAPI** (`CryptProtectData`); on Linux/Unix, `fili_data` is restricted to `0700` and data/log files to `0600`.
- **TLS Verification Enabled by Default:** All network drivers verify server certificates by default, with an explicit opt-in `allow_invalid_certs` toggle per connection profile for trusted self-signed servers.
- **Mandatory SHA-256 Auto-Update Verification:** The built-in updater refuses to apply any release package unless its SHA-256 digest matches the official `SHA256SUMS.txt` published on GitHub Releases.
- **Zero External Telemetry & Zero API Keys:** The SQL debugger, syntax highlighter, and autocomplete engine run entirely offline on your machine.

---

## 📦 Download & Installation

Grab the latest pre-built binaries from **[GitHub Releases](https://github.com/hikmetyurtseven/filli/releases/latest)** or directly from the `windows-release/` and `linux-release/` directories.

### 🪟 Windows (`windows-release/`)
1. **Installer Wizard (Recommended — Bilingual TR / EN):**
   - Run [`windows-release/Filli-Setup-1.0.6-x86_64.exe`](windows-release/Filli-Setup-1.0.6-x86_64.exe).
   - Click **🇬🇧 EN** or **🇹🇷 TR** in the top-right header; the wizard installs/verifies runtime dependencies (VC++ Runtime, Edge WebView2, OpenSSH), creates shortcuts, and launches Filli directly in your chosen language.
2. **Portable Edition:**
   - Extract [`windows-release/filli-windows-portable-v1.0.6-x86_64.zip`](windows-release/filli-windows-portable-v1.0.6-x86_64.zip).
   - Run `bagimliliklari_yukle.cmd` once if dependencies are needed, then launch `filli.exe`.

### 🐧 Linux (`linux-release/`)
1. **Debian / Ubuntu (`.deb`):**
   ```bash
   sudo apt install ./linux-release/filli_1.0.6_amd64.deb
   ```
2. **Universal Linux Installer (All Distros — EN / TR):**
   ```bash
   chmod +x linux-release/Filli-Installer-1.0.6-x86_64.sh
   sudo ./linux-release/Filli-Installer-1.0.6-x86_64.sh --lang en   # or --lang tr
   ```
3. **Portable Edition:**
   ```bash
   tar -xzf linux-release/filli-linux-portable-v1.0.6-x86_64.tar.gz
   ./bagimliliklari_yukle.sh
   ./filli
   ```

> **Unified Data Directory (`fili_data`):** Both installed and portable editions keep all connection profiles, settings, SQL drafts, local SQLite databases, and logs inside `fili_data/`.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + 1..6` | Switch between main panels |
| `Ctrl + Enter` | Execute SQL query or selected SQL text |
| `Ctrl + Space` | Open context-aware SQL autocomplete |
| `Ctrl + Shift + F` | Format SQL code |
| `Ctrl + /` | Toggle line comments in SQL editor (Shortcuts dialog elsewhere) |
| `Ctrl + Shift + D` | Duplicate active line in SQL editor |
| `Ctrl + N` | New item (Connection / Database / Table / Row) |
| `Ctrl + S` | Commit pending table edits |
| `Ctrl + F` | Focus quick search inside data grid |
| `F5` | Refresh current view |

---

## 🛠️ Build from Source

**Prerequisites:** Rust (stable), Node.js 20+, and on Linux: `build-essential pkg-config libssl-dev`.

```bash
# 1. Build the frontend
cd ui && npm install && npm run build && cd ..

# 2. Build the Rust binary (with embedded UI)
cargo build --release --bin filli

# (Optional) Build the Windows Setup Wizard:
cargo build --release --bin filli_setup --features windows-installer
```

Or run the helper scripts: `.\build.ps1` on Windows, `./build.sh` on Linux/macOS.

---

## 📄 License & Acknowledgements

UI design tokens are adapted from [`MarkShawn2020/gemiui`](https://github.com/MarkShawn2020/gemiui). Released under the **[MIT License](LICENSE)**.
