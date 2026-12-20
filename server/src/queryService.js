const { validateAndPrepare } = require("./sqlSafety");
const pool = require("./db");

const schemaDescription = [
  "games(game_id, name, release_year, platform_id, genre_id, publisher_id)",
  "sales(game_id, na_sales, eu_sales, jp_sales, other_sales, global_sales)",
  "platforms(platform_id, name)",
  "genres(genre_id, name)",
  "publishers(publisher_id, name)",
].join("\n");

function fallbackPlan(question) {
  const normalized = question.toLowerCase();
  const limitMatch = normalized.match(/\btop\s+(\d{1,3})\b/);
  const limit = limitMatch ? Math.min(Number(limitMatch[1]), 100) : 10;

  if (/\b(top|highest|best[- ]selling|most popular)\b/.test(normalized) && /\b(game|games|title)\b/.test(normalized)) {
    return {
      sql: `SELECT g.name AS game, p.name AS platform, s.global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        INNER JOIN platforms p ON p.platform_id = g.platform_id
        ORDER BY s.global_sales DESC
        LIMIT ?`,
      params: [limit],
    };
  }
  if (/\b(genre|genres)\b/.test(normalized) && /\b(most|highest|top|popular|sales)\b/.test(normalized)) {
    return {
      sql: `SELECT ge.name AS genre, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        INNER JOIN genres ge ON ge.genre_id = g.genre_id
        GROUP BY ge.genre_id, ge.name
        ORDER BY global_sales DESC
        LIMIT ?`,
      params: [limit],
    };
  }
  if (/\b(platform|platforms|console|console[s]?)\b/.test(normalized) && /\b(best|top|most|highest|sales|perform)\b/.test(normalized)) {
    return {
      sql: `SELECT p.name AS platform, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        INNER JOIN platforms p ON p.platform_id = g.platform_id
        GROUP BY p.platform_id, p.name
        ORDER BY global_sales DESC
        LIMIT ?`,
      params: [limit],
    };
  }
  if (/\b(publisher|publishers)\b/.test(normalized) && /\b(best|top|most|highest|sales)\b/.test(normalized)) {
    return {
      sql: `SELECT pub.name AS publisher, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        INNER JOIN publishers pub ON pub.publisher_id = g.publisher_id
        GROUP BY pub.publisher_id, pub.name
        ORDER BY global_sales DESC
        LIMIT ?`,
      params: [limit],
    };
  }
  if (/\b(compare|comparison|regional|region|north america|japan|europe)\b/.test(normalized) && /\b(sales|compare|comparison)\b/.test(normalized)) {
    return {
      sql: `SELECT ROUND(SUM(na_sales), 2) AS na_sales,
          ROUND(SUM(eu_sales), 2) AS eu_sales,
          ROUND(SUM(jp_sales), 2) AS jp_sales,
          ROUND(SUM(other_sales), 2) AS other_sales
        FROM sales`,
      params: [],
    };
  }
  if (/\b(year|yearly|annual|trend|trends)\b/.test(normalized) && /\b(sales|highest|trend|trends|year)\b/.test(normalized)) {
    return {
      sql: `SELECT g.release_year AS year, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        WHERE g.release_year IS NOT NULL
        GROUP BY g.release_year
        ORDER BY global_sales DESC
        LIMIT ?`,
      params: [limit],
    };
  }
  if (/\b(how many|count)\b/.test(normalized) && /\b(game|games)\b/.test(normalized)) {
    const genreMatch = normalized.match(/\b(?:in|belong to|from)\s+(?:the\s+)?([a-z -]+?)\s+genre\b/);
    if (genreMatch) {
      return {
        sql: `SELECT ge.name AS genre, COUNT(*) AS game_count
          FROM games g
          INNER JOIN genres ge ON ge.genre_id = g.genre_id
          WHERE LOWER(ge.name) = LOWER(?)
          GROUP BY ge.genre_id, ge.name
          LIMIT ?`,
        params: [genreMatch[1].trim(), 100],
      };
    }
    if (/\b(?:all|total|overall|dataset)\b/.test(normalized)) {
      return {
        sql: "SELECT COUNT(*) AS game_count FROM games",
        params: [],
      };
    }
    return null;
  }
  return null;
}

async function requestSqlFromModel(question) {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Convert the user's question into exactly one read-only MySQL SELECT query. The only tables and columns are:\n${schemaDescription}\nJoin keys are games.game_id = sales.game_id, games.platform_id = platforms.platform_id, games.genre_id = genres.genre_id, and games.publisher_id = publishers.publisher_id. Sales are in millions of units. Use table aliases and qualify columns when ambiguous. Alias result columns as game, genre, platform, publisher, year, global_sales, or game_count when relevant. Never use subqueries, CTEs, UNION, comments, locking clauses, INTO, or functions other than COUNT, SUM, AVG, MIN, MAX, ROUND, LOWER, UPPER, COALESCE, and IFNULL. Use at most 100 rows. Return JSON only: {"supported":true,"sql":"..."} or {"supported":false,"sql":null}. Do not answer with results or invent values.`,
        },
        { role: "user", content: question },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM service returned HTTP ${response.status}.`);
  }
  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("LLM service returned an empty SQL response.");
  }
  const plan = JSON.parse(content);
  if (plan.supported === false) return { unsupported: true };
  if (plan.supported !== true || typeof plan.sql !== "string") {
    throw new Error("LLM service returned an invalid SQL plan.");
  }
  return { sql: plan.sql, params: [] };
}

function teachSql(sql) {
  const lessons = [
    "SELECT chooses which information to show from the database.",
  ];
  if (/\bJOIN\b/i.test(sql)) {
    lessons.push("JOIN connects related tables, such as a game's title with its sales.");
  }
  if (/\bGROUP\s+BY\b/i.test(sql)) {
    lessons.push("GROUP BY collects matching rows into groups before calculating a result.");
  }
  if (/\bWHERE\b/i.test(sql)) {
    lessons.push("WHERE filters the source rows so only records matching the question are included.");
  }
  if (/\bSUM\s*\(/i.test(sql)) {
    lessons.push("SUM adds the sales values in each group.");
  }
  if (/\bAVG\s*\(/i.test(sql)) {
    lessons.push("AVG calculates the average value for each group.");
  }
  if (/\bCOUNT\s*\(/i.test(sql)) {
    lessons.push("COUNT tells you how many matching records there are.");
  }
  if (/\bORDER\s+BY\b/i.test(sql)) {
    lessons.push("ORDER BY sorts the results so the biggest or smallest values can be found.");
  }
  if (/\bLIMIT\b/i.test(sql)) {
    lessons.push("LIMIT keeps the result to a manageable number of rows.");
  }
  return lessons;
}

function summarizeResults(rows) {
  if (rows.length === 0) return "No matching records were found in the database.";
  if (rows[0].game_count !== undefined && rows[0].genre) {
    return `The database found ${rows[0].game_count} games in the ${rows[0].genre} genre.`;
  }
  if (rows[0].game_count !== undefined) {
    return `The database found ${rows[0].game_count} game records.`;
  }
  const first = rows[0];
  const label = first.game ?? first.name ?? first.title ?? first.genre ?? first.platform ?? first.publisher ?? first.year;
  if (label !== undefined && first.global_sales !== undefined) {
    const platform = first.platform ? ` (${first.platform})` : "";
    return `${label}${platform} leads the results with ${first.global_sales} million in global sales.`;
  }
  const regions = [
    ["North America", first.na_sales],
    ["Europe", first.eu_sales],
    ["Japan", first.jp_sales],
    ["Other regions", first.other_sales],
  ].filter(([, value]) => value !== undefined);
  if (regions.length > 0) {
    const leader = regions.reduce((best, region) => (region[1] > best[1] ? region : best));
    return `Among the compared regions, ${leader[0]} has the highest total at ${leader[1]} million units.`;
  }
  const [column, value] = Object.entries(first)[0] || [];
  return `${rows.length} database result${rows.length === 1 ? "" : "s"} returned. First result: ${column} = ${value}.`;
}

async function answerQuestion(question) {
  let plan;
  let source = "ai";
  try {
    plan = await requestSqlFromModel(question);
  } catch (error) {
    console.warn(`AI SQL generation unavailable: ${error.message}`);
    plan = null;
  }

  if (plan?.unsupported) {
    return {
      unsupported: true,
      answer: "I can answer questions about video game sales in this dataset. Try asking about games, sales, genres, platforms, publishers, regions, or years.",
    };
  }
  if (!plan) {
    plan = fallbackPlan(question);
    source = "template";
  }
  if (!plan) {
    return {
      unsupported: true,
      answer: "I can answer questions about this video game sales dataset. Try asking about games, sales, genres, platforms, publishers, regions, or years. For questions outside the built-in templates, configure the server-side LLM_API_KEY to enable broader natural-language queries.",
    };
  }

  const validated = validateAndPrepare(plan.sql, plan.params || []);
  const [rows] = await pool.execute({ sql: validated.sql, timeout: 8000 }, validated.params);
  return {
    unsupported: false,
    answer: summarizeResults(rows),
    explanation: "This answer is based on the rows returned by the MySQL database.",
    sql: validated.sql,
    parameters: validated.params,
    rows,
    sqlLessons: teachSql(validated.sql),
    source,
  };
}

module.exports = { answerQuestion, fallbackPlan, summarizeResults };
