const fs = require("node:fs");
const path = require("node:path");
const csv = require("csv-parser");
const mysql = require("mysql2/promise");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../server/.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env.import") });

const csvInput = process.argv[2] || process.env.VGSALES_CSV || "./data/vgsales.csv";
const csvPath = path.isAbsolute(csvInput)
  ? csvInput
  : path.resolve(__dirname, "..", csvInput);
const batchSize = 400;
const requiredColumns = [
  "name",
  "platform",
  "year",
  "genre",
  "publisher",
  "na_sales",
  "eu_sales",
  "jp_sales",
  "other_sales",
  "global_sales",
];

function readCsv(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    const input = fs.createReadStream(filePath);
    const parser = csv();
    input.on("error", reject);
    parser
      .on("data", (row) => rows.push(row))
      .on("error", reject)
      .on("end", () => resolve(rows));
    input.pipe(parser);
  });
}

function normalizeRow(source, index) {
  const row = Object.fromEntries(
    Object.entries(source).map(([key, value]) => [
      key.trim().replace(/^\uFEFF/, "").toLowerCase(),
      typeof value === "string" ? value.trim() : value,
    ])
  );
  const sourceLine = index + 2;

  if (!row.name || !row.platform) {
    throw new Error(`CSV line ${sourceLine} is missing a game name or platform.`);
  }

  const year =
    row.year && row.year.toUpperCase() !== "N/A" ? Number(row.year) : null;
  if (year !== null && (!Number.isInteger(year) || year < 0 || year > 9999)) {
    throw new Error(`CSV line ${sourceLine} has an invalid year.`);
  }

  const sales = {};
  for (const column of ["na_sales", "eu_sales", "jp_sales", "other_sales", "global_sales"]) {
    const amount = Number(row[column]);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error(`CSV line ${sourceLine} has an invalid ${column} value.`);
    }
    sales[column] = amount;
  }

  return {
    name: row.name,
    platform: row.platform,
    year,
    genre: row.genre || null,
    publisher: row.publisher || null,
    sales,
  };
}

function chunks(items, size) {
  const result = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

async function insertNames(connection, table, idColumn, names) {
  for (const batch of chunks([...names], batchSize)) {
    const placeholders = batch.map(() => "(?)").join(", ");
    await connection.execute(
      `INSERT IGNORE INTO ${table} (name) VALUES ${placeholders}`,
      batch
    );
  }

  const [rows] = await connection.query(`SELECT ${idColumn}, name FROM ${table}`);
  return new Map(rows.map((item) => [item.name.toLocaleLowerCase("en-US"), item[idColumn]]));
}

async function insertRows(connection, table, columns, rows) {
  for (const batch of chunks(rows, batchSize)) {
    const rowPlaceholders = `(${columns.map(() => "?").join(", ")})`;
    const placeholders = batch.map(() => rowPlaceholders).join(", ");
    const values = batch.flatMap((row) => columns.map((column) => row[column]));
    await connection.execute(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${placeholders}`,
      values
    );
  }
}

async function main() {
  if (!fs.existsSync(csvPath)) {
    throw new Error(
      `CSV not found at ${csvPath}. Download vgsales.csv from Kaggle or pass its path as an argument.`
    );
  }

  const sourceRows = await readCsv(csvPath);
  if (sourceRows.length === 0) {
    throw new Error("The CSV is empty.");
  }
  const headerNames = new Set(
    Object.keys(sourceRows[0]).map((header) => header.trim().toLowerCase())
  );
  const missingColumns = requiredColumns.filter((column) => !headerNames.has(column));
  if (missingColumns.length > 0) {
    throw new Error(`CSV is missing required columns: ${missingColumns.join(", ")}.`);
  }
  const rows = sourceRows.map(normalizeRow);

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.IMPORT_DB_USER || process.env.DB_USER,
    password: process.env.IMPORT_DB_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "gamepulse",
    ssl: process.env.DB_SSL_CA
      ? {
          ca: fs.readFileSync(
            path.resolve(process.cwd(), process.env.DB_SSL_CA)
          ),
        }
      : undefined,
    multipleStatements: false,
  });

  try {
    await connection.beginTransaction();
    await connection.execute("DELETE FROM sales");
    await connection.execute("DELETE FROM games");
    await connection.execute("DELETE FROM genres");
    await connection.execute("DELETE FROM platforms");
    await connection.execute("DELETE FROM publishers");
    const [[settings]] = await connection.query(
      "SELECT @@auto_increment_increment AS step"
    );
    const autoIncrementStep = Number(settings.step);

    const platforms = await insertNames(
      connection,
      "platforms",
      "platform_id",
      new Set(rows.map((row) => row.platform))
    );
    const genres = await insertNames(
      connection,
      "genres",
      "genre_id",
      new Set(rows.flatMap((row) => (row.genre ? [row.genre] : [])))
    );
    const publishers = await insertNames(
      connection,
      "publishers",
      "publisher_id",
      new Set(rows.flatMap((row) => (row.publisher ? [row.publisher] : [])))
    );

    for (const row of rows) {
      row.platformId = platforms.get(row.platform.toLocaleLowerCase("en-US"));
      row.genreId = row.genre
        ? genres.get(row.genre.toLocaleLowerCase("en-US"))
        : null;
      row.publisherId = row.publisher
        ? publishers.get(row.publisher.toLocaleLowerCase("en-US"))
        : null;
      if (!row.platformId || (row.genre && !row.genreId) || (row.publisher && !row.publisherId)) {
        throw new Error(`Could not resolve a lookup value for game "${row.name}".`);
      }
    }

    for (const batch of chunks(rows, batchSize)) {
      const placeholders = batch.map(() => "(?, ?, ?, ?, ?)").join(", ");
      const values = batch.flatMap((row) => [
        row.name,
        row.year,
        row.platformId,
        row.genreId,
        row.publisherId,
      ]);
      const [gameInsert] = await connection.execute(
        `INSERT INTO games (name, release_year, platform_id, genre_id, publisher_id) VALUES ${placeholders}`,
        values
      );
      const salesRows = batch.map((row, index) => ({
        game_id: gameInsert.insertId + index * autoIncrementStep,
        na_sales: row.sales.na_sales,
        eu_sales: row.sales.eu_sales,
        jp_sales: row.sales.jp_sales,
        other_sales: row.sales.other_sales,
        global_sales: row.sales.global_sales,
      }));
      await insertRows(connection, "sales", [
        "game_id",
        "na_sales",
        "eu_sales",
        "jp_sales",
        "other_sales",
        "global_sales",
      ], salesRows);
    }

    await connection.commit();
    console.log(`Imported ${rows.length} source rows from ${csvPath}.`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Import failed: ${error.message}`);
  process.exitCode = 1;
});
