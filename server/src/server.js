require("dotenv").config();

const cors = require("cors");
const express = require("express");
const pool = require("./db");
const { answerQuestion } = require("./queryService");

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  })
);
app.use(express.json({ limit: "16kb" }));

app.get("/api/health", async (_request, response) => {
  try {
    await pool.execute("SELECT 1");
    const [[dataset]] = await pool.execute("SELECT COUNT(*) AS game_count FROM games");
    response.json({
      api: "ok",
      database: "connected",
      datasetLoaded: dataset.game_count > 0,
    });
  } catch (error) {
    console.error("Health check failed:", error.message || error.code || error);
    response.status(503).json({
      api: "ok",
      database: "unavailable",
      datasetLoaded: false,
      error: "The GAMEPULSE database is unavailable. Check the server's MySQL configuration.",
    });
  }
});

app.get("/api/analytics/overview", async (_request, response) => {
  try {
    const [
      [[totals]],
      [topGames],
      [genres],
      [platforms],
      [regions],
      [salesByYear],
    ] = await Promise.all([
      pool.execute(`SELECT
        COUNT(DISTINCT g.game_id) AS total_games,
        COALESCE(SUM(s.global_sales), 0) AS total_global_sales,
        COUNT(DISTINCT p.platform_id) AS total_platforms,
        COUNT(DISTINCT ge.genre_id) AS total_genres,
        COUNT(DISTINCT pub.publisher_id) AS total_publishers
      FROM games g
      LEFT JOIN sales s ON s.game_id = g.game_id
      LEFT JOIN platforms p ON p.platform_id = g.platform_id
      LEFT JOIN genres ge ON ge.genre_id = g.genre_id
      LEFT JOIN publishers pub ON pub.publisher_id = g.publisher_id`),
      pool.execute(`SELECT g.name AS game, p.name AS platform, s.global_sales
        FROM sales s
        INNER JOIN games g ON g.game_id = s.game_id
        INNER JOIN platforms p ON p.platform_id = g.platform_id
        ORDER BY s.global_sales DESC LIMIT 10`),
      pool.execute(`SELECT ge.name AS genre, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM sales s
        INNER JOIN games g ON g.game_id = s.game_id
        INNER JOIN genres ge ON ge.genre_id = g.genre_id
        GROUP BY ge.genre_id, ge.name ORDER BY global_sales DESC LIMIT 8`),
      pool.execute(`SELECT p.name AS platform, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM sales s
        INNER JOIN games g ON g.game_id = s.game_id
        INNER JOIN platforms p ON p.platform_id = g.platform_id
        GROUP BY p.platform_id, p.name ORDER BY global_sales DESC LIMIT 8`),
      pool.execute(`SELECT
        ROUND(SUM(na_sales), 2) AS na_sales,
        ROUND(SUM(eu_sales), 2) AS eu_sales,
        ROUND(SUM(jp_sales), 2) AS jp_sales,
        ROUND(SUM(other_sales), 2) AS other_sales
        FROM sales`),
      pool.execute(`SELECT g.release_year AS year, ROUND(SUM(s.global_sales), 2) AS global_sales
        FROM games g
        INNER JOIN sales s ON s.game_id = g.game_id
        WHERE g.release_year IS NOT NULL
        GROUP BY g.release_year ORDER BY g.release_year`),
    ]);

    response.json({
      totals,
      topGames,
      genres,
      platforms,
      regions: regions[0] || null,
      salesByYear,
    });
  } catch (error) {
    console.error("Analytics query failed:", error.message || error.code || error);
    response.status(503).json({
      error: "Analytics are unavailable because the database could not be queried.",
    });
  }
});

app.post("/api/ask", async (request, response) => {
  const question = request.body?.question;
  if (typeof question !== "string" || question.trim().length === 0 || question.length > 500) {
    return response.status(400).json({
      error: "Enter a question of up to 500 characters.",
    });
  }

  try {
    const result = await answerQuestion(question.trim());
    response.status(result.unsupported ? 422 : 200).json(result);
  } catch (error) {
    console.error("Question query failed:", error.message || error.code || error);
    const statusCode = error.statusCode || (error.code === "PROTOCOL_SEQUENCE_TIMEOUT" ? 504 : 503);
    response.status(statusCode).json({
      error: statusCode === 400
        ? error.message
        : statusCode === 504
          ? "The database query took too long. Try a more focused question."
          : "The database could not answer this question. Check that MySQL is available and the dataset has been imported.",
    });
  }
});

app.use((error, _request, response, _next) => {
  console.error(`Request error: ${error.message}`);
  response.status(400).json({ error: "The request could not be processed." });
});

app.listen(port, () => {
  console.log(`GAMEPULSE API listening on http://localhost:${port}`);
});
