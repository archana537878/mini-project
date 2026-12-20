const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "gamepulse",
  ssl: process.env.DB_SSL_CA
    ? { ca: fs.readFileSync(path.resolve(process.cwd(), process.env.DB_SSL_CA)) }
    : undefined,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 5000,
  decimalNumbers: true,
  multipleStatements: false,
});

module.exports = pool;
