const test = require("node:test");
const assert = require("node:assert/strict");
const { answerQuestion, fallbackPlan, summarizeResults } = require("../src/queryService");
const { validateAndPrepare } = require("../src/sqlSafety");

const supportedQuestions = [
  "Which game has the highest global sales?",
  "Show the top 10 best-selling games",
  "Which genre has the most sales?",
  "Which platform performed best?",
  "Which publisher has the highest sales?",
  "Compare sales in Japan and North America",
  "Which year had the highest sales?",
  "How many games belong to the action genre?",
];

test("fallback SQL templates cover supported sample questions and pass validation", () => {
  for (const question of supportedQuestions) {
    const plan = fallbackPlan(question);
    assert.ok(plan, `Expected a fallback for: ${question}`);
    assert.doesNotThrow(() => validateAndPrepare(plan.sql, plan.params));
  }
});

test("genre-count fallback binds the requested genre as a parameter", () => {
  const plan = fallbackPlan("How many games belong to the action genre?");
  assert.deepEqual(plan.params, ["action", 100]);
  assert.match(plan.sql, /LOWER\(ge\.name\) = LOWER\(\?\)/);
});

test("does not mistake filtered game-count questions for the overall game count", () => {
  assert.equal(fallbackPlan("How many games are on PlayStation?"), null);
});

test("counts all games only when the question explicitly asks for a total", () => {
  const plan = fallbackPlan("How many games are in the dataset in total?");
  assert.equal(plan.sql, "SELECT COUNT(*) AS game_count FROM games");
});

test("summarizes only values present in the database result rows", () => {
  assert.match(
    summarizeResults([{ game: "Example", platform: "Console", global_sales: 12.5 }]),
    /Example \(Console\).*12\.5 million/
  );
  assert.equal(summarizeResults([]), "No matching records were found in the database.");
});

test("politely rejects unrelated questions when the AI service is not configured", async () => {
  const originalKey = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  try {
    const result = await answerQuestion("What is the weather tomorrow?");
    assert.equal(result.unsupported, true);
    assert.match(result.answer, /video game sales/i);
  } finally {
    if (originalKey === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = originalKey;
  }
});
