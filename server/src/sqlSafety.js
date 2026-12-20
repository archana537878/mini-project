const { Parser } = require("node-sql-parser");

const parser = new Parser();
const schema = {
  games: new Set([
    "game_id",
    "name",
    "release_year",
    "platform_id",
    "genre_id",
    "publisher_id",
  ]),
  sales: new Set([
    "game_id",
    "na_sales",
    "eu_sales",
    "jp_sales",
    "other_sales",
    "global_sales",
  ]),
  platforms: new Set(["platform_id", "name"]),
  genres: new Set(["genre_id", "name"]),
  publishers: new Set(["publisher_id", "name"]),
};
const allowedAggregates = new Set(["COUNT", "SUM", "AVG", "MIN", "MAX"]);
const allowedFunctions = new Set(["ROUND", "LOWER", "UPPER", "COALESCE", "IFNULL"]);

function fail(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

function getFunctionName(name) {
  if (typeof name === "string") return name.toUpperCase();
  return name?.name?.[0]?.value?.toUpperCase() || "";
}

function containsSqlComment(sql) {
  let quote = null;
  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    if (quote) {
      if (character === "\\" && quote !== "`") {
        index += 1;
      } else if (character === quote) {
        if (sql[index + 1] === quote) index += 1;
        else quote = null;
      }
      continue;
    }

    if (character === "'" || character === '"' || character === "`") {
      quote = character;
    } else if (
      character === "#" ||
      (character === "/" && sql[index + 1] === "*") ||
      (character === "-" && sql[index + 1] === "-")
    ) {
      return true;
    }
  }
  return false;
}

function validateAndPrepare(sql, params = []) {
  if (typeof sql !== "string" || sql.trim().length === 0 || sql.length > 5000) {
    fail("The generated SQL query is empty or too long.");
  }
  if (!Array.isArray(params)) {
    fail("Query parameters must be provided as an array.");
  }
  if (containsSqlComment(sql)) {
    fail("SQL comments are not allowed.");
  }

  let ast;
  try {
    ast = parser.astify(sql.trim().replace(/;+\s*$/, ""), { database: "MySQL" });
  } catch {
    fail("The generated query is not valid MySQL SELECT syntax.");
  }

  if (
    Array.isArray(ast) ||
    ast?.type !== "select" ||
    ast.with ||
    ast._next ||
    ast.set_op
  ) {
    fail("Only one plain SELECT query is allowed.");
  }
  if (ast.into?.position || ast.locking_read || ast.options) {
    fail("Exporting query results and locking reads are not allowed.");
  }
  if (!Array.isArray(ast.from) || ast.from.length === 0 || ast.from.length > 5) {
    fail("The query must read from the GAMEPULSE dataset tables.");
  }

  const aliases = new Map();
  const selectedTables = [];
  for (const [index, source] of ast.from.entries()) {
    if (!source || typeof source.table !== "string") {
      fail("Subqueries and derived tables are not allowed.");
    }
    const table = source.table.toLowerCase();
    if (!Object.hasOwn(schema, table) || (source.db && source.db.toLowerCase() !== (process.env.DB_NAME || "gamepulse").toLowerCase())) {
      fail("The query can only read the GAMEPULSE dataset tables.");
    }
    if (source.join && !["INNER JOIN", "LEFT JOIN"].includes(source.join.toUpperCase())) {
      fail("Only INNER JOIN and LEFT JOIN are allowed.");
    }
    if (index > 0 && !source.join) {
      fail("Use an explicit join instead of a comma-separated table list.");
    }
    const alias = (source.as || table).toLowerCase();
    if (aliases.has(alias)) {
      fail("The query contains duplicate table aliases.");
    }
    aliases.set(alias, table);
    selectedTables.push(table);
  }

  let placeholders = 0;
  function inspect(value) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(inspect);
      return;
    }

    if (value.type === "select" && value !== ast) {
      fail("Subqueries are not allowed.");
    }
    if (value.type === "origin" && value.value === "?") {
      placeholders += 1;
    }
    if (value.type === "column_ref") {
      const column = String(value.column).toLowerCase();
      if (column !== "*") {
        if (value.table) {
          const table = aliases.get(String(value.table).toLowerCase());
          if (!table || !schema[table].has(column)) {
            fail(`Column "${value.column}" is not available in the selected dataset tables.`);
          }
        } else {
          const matches = selectedTables.filter((table) => schema[table].has(column));
          if (matches.length !== 1) {
            fail(`Column "${value.column}" must be qualified with a table alias.`);
          }
        }
      } else if (value.table && !aliases.has(String(value.table).toLowerCase())) {
        fail(`Table alias "${value.table}" is not available.`);
      }
    }
    if (
      value.type === "aggr_func" &&
      !allowedAggregates.has(String(value.name).toUpperCase())
    ) {
      fail("That aggregate function is not allowed.");
    }
    if (
      value.type === "function" &&
      !allowedFunctions.has(getFunctionName(value.name))
    ) {
      fail("That SQL function is not allowed.");
    }
    if (
      value.type === "window_func" ||
      value.type === "window" ||
      value.type === "regexp" ||
      value.type === "variable" ||
      value.type === "var" ||
      value.type === "assignment" ||
      value.type === "assign"
    ) {
      fail("That SQL expression is not allowed.");
    }
    if (
      value.type === "binary_expr" &&
      [":=", "<=>"].includes(String(value.operator).toLowerCase())
    ) {
      fail("That SQL operator is not allowed.");
    }
    Object.values(value).forEach(inspect);
  }
  inspect(ast);

  if (placeholders !== params.length) {
    fail("The query parameters do not match the SQL placeholders.");
  }

  let preparedSql = sql.trim().replace(/;+\s*$/, "");
  if (ast.limit) {
    const limitValues = ast.limit.value || [];
    if (limitValues.length !== 1) {
      fail("Only a single bounded LIMIT value is allowed.");
    }
    const limit = limitValues[0];
    if (limit.type === "origin" && limit.value === "?") {
      const boundLimit = Number(params[params.length - 1]);
      if (!Number.isInteger(boundLimit) || boundLimit < 1 || boundLimit > 100) {
        fail("The requested row limit must be between 1 and 100.");
      }
    } else {
      const numericLimit = Number(limit.value);
      if (!Number.isInteger(numericLimit) || numericLimit < 1 || numericLimit > 100) {
        fail("The requested row limit must be between 1 and 100.");
      }
    }
  } else {
    preparedSql += " LIMIT 100";
  }

  return { sql: preparedSql, params };
}

module.exports = { validateAndPrepare };
