# Local Data Analyst

A local-first web application for uploading datasets, exploring them in plain language, inspecting charts and statistics, and generating Python or SQL analysis code with an optional locally hosted **Ollama** model.

Your datasets, accounts, and history stay on your own machine in local SQLite storage and a local `data/uploads/` directory. No cloud accounts, paid APIs, or external network uploads are required.

---

## Key features

### User workspace
- Register, sign in, sign out, upload an optional profile photo, and manage structured profile & analysis preferences
- Upload `.csv`, `.tsv`, `.json`, or `.xlsx` datasets (or load the built-in sample dataset)
- View row/column counts, missing values, duplicates, column types, numeric summary statistics, data preview (with sorting & filtering), and interactive summary charts
- **Data cleaning suggestions:** Automatically detect duplicates, missing values, inconsistent categories, and unusual IQR outliers; preview before/after changes and save a new cleaned copy while preserving the original dataset
- **Interactive visual explorer:** Filter rows, choose X/Y columns and aggregations, and switch between bar, histogram, line, and scatter charts without writing code
- **Dataset comparison:** Compare two datasets to inspect row/column deltas, added/removed rows, changed cell values, and summary statistics shifts
- **Saved analysis projects:** Organize a dataset, notes, saved charts, and analyses into private owner-scoped projects
- **Exportable reports:** Export selected findings, charts, dataset metadata, and notes as a self-contained **HTML** or **PDF** report
- Ask plain-language questions and generate Python or SQL analysis code with explicit **Model & privacy controls** (local-only mode, sample row cap slider, and exact payload disclosure)
- Execute Python snippets in a **hardened sandbox** (AST allowlist, isolated child process, 60s timeout, 512 MB memory limit, blocked host file & network access, and inline chart rendering)
- Search, rename, tag, and link saved analyses in **History** back to datasets and projects

### Administrator console
- Separate administrator sign-in (`/admin`) with distinct visual styling
- Explicit first-run administrator setup flow (no hardcoded or default credentials)
- View system health (Python, SQLite, database and upload directory size) and live local Ollama availability
- Manage user accounts and active/deactivated status (with safeguards preventing self-deactivation or removing the last active admin)
- Configure safe app-level settings (self-registration toggle, max upload size, Ollama URL, default model, sample row cap sent to Ollama, optional sign-in notice)
- Review an auditable log of authentication, dataset metadata, and admin actions
- **Strict privacy boundary:** admin views show only account metadata and counts—never uploaded dataset contents, raw rows, prompts, or password hashes

### Themes, accessibility, and motion
- Calm light and dark modes with warm neutral surfaces and accessible forest-teal (user) / amber (admin) accents
- Respects system color-scheme preference on first visit and persists manual choices in `localStorage`
- Smooth, brief transitions for user and administrator login/logout, with full `prefers-reduced-motion` support
- Responsive desktop and mobile layout, semantic labels, keyboard navigation, and visible focus rings

---

## Required software

| Dependency | Version | Purpose |
| --- | --- | --- |
| **Python** | 3.10 or newer (tested on 3.14.8) | FastAPI backend, SQLite, pandas/NumPy profiling |
| **Node.js** | 18.18 or newer (tested on 24.21.0) | Building the React/Vite frontend |
| **npm** | 9+ (bundled with Node.js) | Installing frontend packages |
| **SQLite** | Built into Python's `sqlite3` | Local persistent database (no separate server needed) |
| **Ollama** *(optional)* | Latest | Local LLM inference for free-form Q&A and custom code generation |

### Python packages (`requirements.txt`)
- `fastapi==0.143.0` — REST API & static SPA serving
- `uvicorn==0.54.0` — ASGI server
- `pydantic==2.14.0` — Request validation
- `python-dotenv==1.2.4` — Environment file loading
- `python-multipart==0.0.32` — Multipart file uploads
- `pandas==3.0.6` — Dataset parsing and summary statistics
- `numpy==2.5.3` — Histograms and numeric calculations
- `openpyxl==3.1.5` — Excel (`.xlsx`) support
- `httpx==0.28.1` — Local Ollama HTTP client
- `reportlab==5.0.1` — PDF report generation
- `pytest==9.1.1` — Automated verification tests

### Frontend packages (`frontend/package.json`)
- `react` (`^18.3.1`), `react-dom` (`^18.3.1`)
- `vite` (`^6.0.7`), `@vitejs/plugin-react` (`^4.3.4`)

---

## Setup instructions

### 1. Configure environment (optional)
Copy the example environment file to `.env` if you want to customize ports, paths, or Ollama defaults:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

No secrets are required in `.env`. Keep `APP_HOST=127.0.0.1` for local-only access.

### 2. Install dependencies & build the frontend

#### Windows (PowerShell)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

Set-Location frontend
npm.cmd install
npm.cmd run build
Set-Location ..
```
> Note: If PowerShell blocks `npm` script execution, use `npm.cmd` as shown above.

#### macOS / Linux
```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

cd frontend
npm install
npm run build
cd ..
```

### 3. Run the application

#### Windows (PowerShell)
```powershell
.\start.ps1
```
Or manually:
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

#### macOS / Linux
```bash
./start.sh
```
Or manually:
```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000** in your browser.

---

## First-run administrator setup

1. The first time you open `http://127.0.0.1:8000`, the app detects that no administrator exists and opens the **Initial setup** screen.
2. Create your administrator account with a strong password (at least 8 characters, including letters and at least one number or symbol).
3. Once created, the setup flow locks permanently. Future admin sign-ins use **http://127.0.0.1:8000/admin**.
4. Regular users sign in or register at **http://127.0.0.1:8000/** (unless self-registration is disabled in Admin Settings).

---

## Optional: Setting up local Ollama

The app works without Ollama using built-in dataset summaries, charts, and starter Python/SQL code templates. For free-form Q&A and tailored code generation:

1. **Install Ollama:**
   - **Windows:** Download from https://ollama.com/download and run the installer.
   - **macOS:** Download from https://ollama.com/download or run `brew install ollama`.
   - **Linux:** Run `curl -fsSL https://ollama.com/install.sh | sh`.
2. **Start Ollama** (if it is not already running as a background service):
   ```bash
   ollama serve
   ```
3. **Download a local model** (example):
   ```bash
   ollama pull llama3.2
   ```
4. Confirm `OLLAMA_URL` in `.env` or Admin Settings matches `http://localhost:11434` and the model name matches an installed model.

---

## Development mode (optional)

For frontend hot-reloading while editing React files:

1. Set `DEV_CORS_ENABLED=true` in `.env`.
2. Terminal 1 (backend): `python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000`
3. Terminal 2 (frontend): `cd frontend && npm run dev` (or `npm.cmd run dev` on Windows)
4. Open `http://localhost:5173`.

---

## Security & privacy behavior

- **Password hashing:** Salted `scrypt` via Python's standard library (`hashlib.scrypt`, verified with `hmac.compare_digest`). No plaintext passwords are stored or returned.
- **Sessions:** Cryptographically random opaque tokens stored only as SHA-256 hashes in SQLite, sent via `HttpOnly`, `SameSite=Lax` cookies. Set `COOKIE_SECURE=true` if serving behind HTTPS.
- **CSRF protection:** State-changing API requests require the custom `X-Requested-With: LocalDataAnalyst` header in addition to `SameSite=Lax` cookies.
- **Authorization:** Every protected endpoint enforces authentication and role/ownership on the backend (`user_id` scoping for datasets and history; `role == 'admin'` and admin portal session for `/api/admin/*`).
- **Rate limiting:** Temporary in-memory lockout after repeated failed login attempts per IP and email.
- **Untrusted input & code safety:** Dataset files are validated by extension and size limit, stored under random UUID filenames, and never executed. Model-generated code is strictly displayed as text for review and download.
- **Local data disclosure:** Uploaded files are never sent to external cloud services. When Ollama is connected, prompts, schema metadata, summary statistics, and (if checked) up to the configured sample row cap are sent only to the configured local Ollama URL.

---

## Running tests

```bash
python -m pytest -v
```

---

## Troubleshooting

- **`Frontend build not found`:** Run `npm install && npm run build` inside `frontend/` and restart the server.
- **`npm.ps1 cannot be loaded` on Windows:** Use `npm.cmd` instead of `npm` in PowerShell.
- **Ollama shows unavailable:** Make sure Ollama is installed, `ollama serve` is running, and at least one model is pulled (`ollama list`). Check that `OLLAMA_URL` is reachable on `http://localhost:11434`.
- **Upload rejected as too large:** Increase the limit in **Admin → App Settings → Max upload size (MB)** (up to 50 MB).
- **Excel upload fails:** Confirm `openpyxl` is installed (`python -m pip install openpyxl`) and the file is a valid `.xlsx` workbook.

---

## Known limitations

- Single-machine local deployment design using SQLite and an in-memory login rate limiter (not intended as a multi-node internet-facing SaaS without a reverse proxy, TLS, and persistent rate limiting).
- Excel parsing reads the first worksheet only.
- Very large datasets (tens of millions of rows) are not supported; files are capped at 1–50 MB (configurable by admin).
- In this verification environment, Ollama was not installed locally; live LLM generation responses should be verified after installing Ollama and pulling a model on your machine.
