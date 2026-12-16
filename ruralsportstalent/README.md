# Sports Talent Discovery Platform

A full-stack web application built with **HTML, CSS, and Vanilla JavaScript** on the frontend, connected to a **Python, Flask, and SQLite** REST API backend. All athletes, coaches, shortlists, and trial invitations are persisted centrally in SQLite rather than browser `localStorage`.

---

## Project Description

The **Sports Talent Discovery Platform** is an interactive, responsive web dashboard designed to bridge the gap between talented local and grassroots athletes and certified sports coaches, talent scouts, and academies. Athletes can register personal, sports, and performance profiles, showcase achievements and highlight clips, and respond to trial invitations—while coaches and scouts can register separately, search and filter emerging athletes across nine sports categories, shortlist promising talent, and issue trial invitations persisted in SQLite.

---

## Application Architecture

```text
ruralsportstalent/
├── index.html                  # Multi-view dashboard, forms, directories, modals, loading/error banners
├── style.css                   # Responsive dark-navy/white/green/orange styling
├── script.js                   # Frontend logic, validation, and Fetch API calls to Flask backend
├── README.md                   # Full-stack documentation and setup instructions
└── backend/
    ├── app.py                  # Flask REST API routes, validation, CORS, and JSON error handling
    ├── database.py             # SQLite connection helper, schema initializer, and ID/email helpers
    ├── schema.sql              # SQLite database schema (tables, foreign keys, constraints, indexes)
    ├── requirements.txt        # Python dependencies (Flask, Flask-CORS)
    └── sports_talent.db        # Auto-created SQLite database file (created on first backend run)
```

---

## Technologies Used

### Frontend Technologies
- **HTML5:** Semantic dashboard shell, multi-view layout, accessible modals, native form inputs, and inline SVG sports icons.
- **CSS3:** Custom properties (`--navy-*`, `--green-*`, `--orange-*`), CSS Grid, Flexbox, sticky topbar, mobile drawer, loading spinners, and status banners.
- **Vanilla JavaScript (ES6+):** Modular IIFE architecture, client-side validation, `FileReader` / `URL.createObjectURL` media previews, and `fetch()` REST API communication configured via `API_BASE_URL` (`http://127.0.0.1:5000`).

### Backend Technologies
- **Python 3**
- **Flask (`>=3.0.0`):** Lightweight REST API server with JSON responses and centralized HTTP/database error handling.
- **Flask-CORS (`>=5.0.0`):** Cross-Origin Resource Sharing support so the frontend and backend can run on separate local ports.
- **SQLite (`sqlite3`):** Python's built-in relational database engine with parameterized SQL queries and `PRAGMA foreign_keys = ON`.

---

## Database Information

The SQLite database (`backend/sports_talent.db`) is created automatically when the backend starts for the first time using `backend/schema.sql`, starting with empty tables (no hardcoded sample records).

| Table Name | Primary Key | Foreign Keys / Relationships | Purpose |
| --- | --- | --- | --- |
| `athletes` | `id` (`ATH-1001`, ...) | — | Athlete personal, sports, performance, and media metadata |
| `coaches` | `id` (`COA-2001`, ...) | — | Coach personal, certification, academy, and preference details |
| `shortlists` | `id` (Auto-increment) | `coach_id -> coaches(id) ON DELETE CASCADE`, `athlete_id -> athletes(id) ON DELETE CASCADE` | Unique coach-to-athlete shortlist associations |
| `trial_invitations` | `id` (`INV-3001`, ...) | `athlete_id -> athletes(id) ON DELETE CASCADE`, `coach_id -> coaches(id) ON DELETE CASCADE` | Coach trial invitations and athlete responses (`Pending`, `Accepted`, `Rejected`) |

Deleting an athlete or coach in SQLite automatically cascades and removes their linked `shortlists` and `trial_invitations` records to preserve referential consistency.

---

## API Communication Flow

1. **Startup & Read (`GET`)**: When the application loads (`init()`), `script.js` calls `loadAllDataFromBackend()`, issuing parallel `fetch()` requests to:
   - `GET /api/athletes`
   - `GET /api/coaches`
   - `GET /api/shortlists`
   - `GET /api/trial-invitations`
   A loading banner (`#apiLoadingBanner`) is displayed while fetching. If the backend is unreachable, `#apiErrorBanner` displays an error message with a **Retry** button.
2. **Create (`POST`)**: Submitting the Athlete Registration form, Coach Registration form, Shortlist toggle, or Trial Invitation form disables the submit control to prevent duplicate requests, sends JSON via `POST` to `/api/athletes`, `/api/coaches`, `/api/shortlists`, or `/api/trial-invitations`, and refreshes the UI from SQLite on success.
3. **Update (`PUT`)**: Editing an Athlete/Coach profile or clicking **Accept** / **Reject** on a trial invitation sends a `PUT` request to `/api/athletes/<id>`, `/api/coaches/<id>`, or `/api/trial-invitations/<id>`, then refreshes the affected views and shows a confirmation toast.
4. **Delete (`DELETE`)**: Deleting an Athlete or Coach opens a confirmation modal (`#confirmModal`), sends `DELETE /api/athletes/<id>` or `DELETE /api/coaches/<id>`, and reloads all entities from the backend so cascaded removals in `shortlists` and `trial_invitations` are reflected immediately. Unshortlisting sends `DELETE /api/shortlists?coachId=...&athleteId=...`.
5. **Health Check**: `GET /api/health` verifies the Flask server is running and executes `SELECT 1` to confirm SQLite database connectivity.

All API URLs are built from the single `API_BASE_URL` constant at the top of `script.js` (default: `http://127.0.0.1:5000`).

---

## Migrating Existing LocalStorage Data (Optional)

Previous frontend-only versions stored records in browser `localStorage` under `stdp_athletes`, `stdp_coaches`, `stdp_shortlists`, and `stdp_trial_invitations`. Upgrading to the backend does **not** delete your browser's existing `localStorage` keys, and the application will **not** overwrite SQLite with frontend sample data.

If you have user-created records saved in `localStorage` from the earlier prototype and want to import them into SQLite without overwriting existing backend records:

1. Start the Flask backend (`python3 backend/app.py`) and open the frontend in the same browser where your `localStorage` data lives.
2. Open **Browser DevTools -> Console** and inspect what is saved locally:
   ```js
   console.log({
     athletes: JSON.parse(localStorage.getItem("stdp_athletes") || "[]"),
     coaches: JSON.parse(localStorage.getItem("stdp_coaches") || "[]"),
     shortlists: JSON.parse(localStorage.getItem("stdp_shortlists") || "[]"),
     invitations: JSON.parse(localStorage.getItem("stdp_trial_invitations") || "[]"),
   });
   ```
3. To migrate non-duplicate records safely (skipping conflicts so existing SQLite records are never overwritten), run the following snippet in the browser console:
   ```js
   (async () => {
     const base = "http://127.0.0.1:5000";
     const postIfNew = async (path, item) => {
       const res = await fetch(base + path, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify(item),
       });
       if (!res.ok && res.status !== 409) {
         console.warn("Skipped", path, item.id || "", await res.json());
       }
     };
     for (const c of JSON.parse(localStorage.getItem("stdp_coaches") || "[]")) await postIfNew("/api/coaches", c);
     for (const a of JSON.parse(localStorage.getItem("stdp_athletes") || "[]")) await postIfNew("/api/athletes", a);
     for (const s of JSON.parse(localStorage.getItem("stdp_shortlists") || "[]")) await postIfNew("/api/shortlists", s);
     for (const i of JSON.parse(localStorage.getItem("stdp_trial_invitations") || "[]")) await postIfNew("/api/trial-invitations", i);
     location.reload();
   })();
   ```
4. Once you confirm your records appear in the UI from SQLite, you may optionally clear the old `stdp_*` keys from `localStorage`.

---

## Installation Instructions

1. Ensure **Python 3** (3.10+ recommended) and `pip3` are installed:
   ```bash
   python3 --version
   pip3 --version
   ```
2. Install the backend Python dependencies:
   ```bash
   pip3 install -r backend/requirements.txt
   ```

---

## How to Start the Backend

From the project root directory (`ruralsportstalent/`):

```bash
python3 backend/app.py
```

The Flask API server starts at `http://127.0.0.1:5000` and automatically creates `backend/sports_talent.db` if it does not yet exist. You can verify it is running by visiting:

```text
http://127.0.0.1:5000/api/health
```

*(To use a different port, set `PORT=5001 python3 backend/app.py` and update `API_BASE_URL` in `script.js` accordingly.)*

---

## How to Start the Frontend

With the backend running, serve the frontend directory with a local static HTTP server (from the project root):

```bash
python3 -m http.server 8000
```

Then open your browser and navigate to:

```text
http://127.0.0.1:8000/index.html
```

*(You can also open `index.html` directly; Flask-CORS allows requests from local origins.)*

---

## How to Test the Application

1. **API Health Check**: Confirm `GET http://127.0.0.1:5000/api/health` returns `{"status": "ok", "database": "connected", ...}`.
2. **Offline / Error Handling Check**: Load `http://127.0.0.1:8000/index.html` with the backend stopped—confirm the error banner and **Retry** button appear, then start the backend and click **Retry**.
3. **Create & Persistence Check**: Register an athlete and a coach via the forms, verify toast notifications and dashboard counts update, then refresh the browser to confirm records reload from SQLite.
4. **Update Check**: Edit an athlete or coach profile, save changes, and verify updates persist after page refresh.
5. **Related Records & Cascade Delete Check**:
   - In **Discover Athletes**, shortlist the athlete for a coach and verify the shortlist count updates.
   - In **Opportunities**, send a trial invitation and click **Accept** to verify status updates to `Accepted`.
   - Delete the athlete (confirm via the modal) and verify the athlete, their shortlist entry, and their trial invitation are all removed cleanly across every view and remain absent after browser refresh.
6. **JavaScript Syntax Check**:
   ```bash
   node --check script.js
   ```
