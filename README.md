# GAMEPULSE AI

Ask questions about the Kaggle Video Game Sales dataset in plain English. GAMEPULSE AI converts questions to guarded read-only SQL, runs them against MySQL, and displays the actual results with beginner-friendly explanations.

## Project layout

- `client/` — React + Vite frontend.
- `server/` — Node.js + Express API and MySQL connector.
- `database/schema.sql` — normalized MySQL schema.
- `database/import_vgsales.js` — transactional importer for the original Kaggle CSV.
- `data/` — local dataset directory (not committed).

## Setup

Use Node.js 20+ and MySQL 8.

1. Download `vgsales.csv` from the [Video Game Sales Kaggle dataset](https://www.kaggle.com/datasets/gregorut/videogamesales) and place it at `data/vgsales.csv`. The dataset is not bundled or recreated here.
2. Create the database tables with a MySQL 8 client:

   ```sh
   mysql -u root -p < database/schema.sql
   ```

3. Install project dependencies and configure the server:

   ```sh
   npm install
   copy .env.example server/.env
   copy .env.import.example .env.import
   ```

   Set `DB_USER` and `DB_PASSWORD` in `server/.env` to a MySQL account with **SELECT-only** access. For importing, copy `.env.import.example` to `.env.import` and set a separate account with write access. Keep the importer credentials out of `server/.env`. The CSV path defaults to `data/vgsales.csv`.
4. Import the source data:

   ```sh
   npm run db:import --workspace server
   ```

   The importer checks required headers and values, validates every row, and replaces the current dataset inside one transaction. If a row is invalid or an insert fails, it rolls back rather than leaving a partial import.

   For example, create a read-only app account in MySQL with a strong local password:

   ```sql
   CREATE USER 'gamepulse_app'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
   GRANT SELECT ON gamepulse.* TO 'gamepulse_app'@'localhost';
   ```

   Put those credentials in `server/.env`. The LLM API key is optional; when absent or unavailable, supported questions use validated SQL templates.

5. Start the frontend and API:

   ```sh
   npm run dev
   ```

   Open the Vite URL shown in the terminal (normally `http://localhost:5173`). To enable AI-generated SQL, set `LLM_API_KEY`, and optionally `LLM_MODEL` and `LLM_BASE_URL`, in `server/.env`. The key stays on the server.

## Database model

- `platforms`, `genres`, and `publishers` hold distinct lookup values.
- `games` stores one source release row, including its title, year, and lookup keys.
- `sales` stores that row's regional and global sales, linked one-to-one to `games`.

The source contains repeated game titles across platforms, so `games` represents a title/platform release row rather than forcing titles to be unique. Missing source year, genre, or publisher values remain `NULL`; no replacement records are fabricated.

## Safety and features

- The API uses a MySQL account that should have `SELECT` privileges only.
- Generated SQL is parsed and constrained to one `SELECT` over the five dataset tables, with validated columns/functions and a maximum of 100 rows.
- Question values in built-in templates use bound parameters.
- Dashboard totals, rankings, and charts are queried from MySQL; no analytical sample records are hardcoded.
- Answers include the SQL, returned rows, and explanations of `SELECT`, `JOIN`, `GROUP BY`, `SUM`, `AVG`, sorting, and limits where applicable.
- If MySQL or the dataset is unavailable, the interface reports that state rather than showing substitute analytics.

## GitHub Pages

Run `npm run publish:pages` to build the React frontend for the project URL and copy its static files into the repository root, which is served by GitHub Pages. Commit and push the generated root `index.html` and `assets/` along with the source files. The website URL is `https://archana537878.github.io/mini-project/`.

GitHub Pages cannot run the Express API or MySQL, so public natural-language answers and dashboard data require a separately hosted API and database. Set `VITE_API_BASE` to the public API URL when building the frontend, and configure the backend's `CLIENT_ORIGIN` to the Pages URL. Keep database credentials and the LLM API key on the server.

Run backend tests and build the frontend:

```sh
npm run test --workspace server
npm run build
```
