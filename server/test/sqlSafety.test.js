const test = require("node:test");
const assert = require("node:assert/strict");
const { validateAndPrepare } = require("../src/sqlSafety");

test("allows a qualified aggregate query over dataset tables", () => {
  const result = validateAndPrepare(
    `SELECT ge.name AS genre, SUM(s.global_sales) AS global_sales
     FROM games g
     INNER JOIN sales s ON s.game_id = g.game_id
     INNER JOIN genres ge ON ge.genre_id = g.genre_id
     GROUP BY ge.genre_id, ge.name
     ORDER BY global_sales DESC
     LIMIT 10`
  );
  assert.match(result.sql, /LIMIT 10$/);
});

test("adds a bounded limit to an otherwise unbounded SELECT", () => {
  const result = validateAndPrepare("SELECT COUNT(*) AS game_count FROM games");
  assert.match(result.sql, /LIMIT 100$/);
});

test("allows bound filter and limit values", () => {
  const result = validateAndPrepare(
    "SELECT g.name FROM games g WHERE LOWER(g.name) = LOWER(?) LIMIT ?",
    ["Example", 10]
  );
  assert.deepEqual(result.params, ["Example", 10]);
});

test("rejects non-SELECT and multiple statements", () => {
  assert.throws(() => validateAndPrepare("DELETE FROM games"), /SELECT/);
  assert.throws(
    () => validateAndPrepare("SELECT name FROM games; DELETE FROM games"),
    /SELECT|syntax/
  );
});

test("rejects exports, locks, non-dataset tables, and unknown columns", () => {
  assert.throws(
    () => validateAndPrepare("SELECT name FROM games INTO OUTFILE '/tmp/games.csv'"),
    /Exporting/
  );
  assert.throws(() => validateAndPrepare("SELECT name FROM games FOR UPDATE"), /locking/);
  assert.throws(() => validateAndPrepare("SELECT user FROM mysql.user"), /dataset tables/);
  assert.throws(() => validateAndPrepare("SELECT g.secret FROM games g"), /not available/);
});

test("rejects unqualified ambiguous columns and dangerous functions", () => {
  assert.throws(
    () => validateAndPrepare("SELECT name FROM games g JOIN genres ge ON ge.genre_id = g.genre_id"),
    /qualified/
  );
  assert.throws(() => validateAndPrepare("SELECT SLEEP(5) FROM games"), /function is not allowed/);
});

test("rejects comments and session-variable assignments", () => {
  assert.throws(() => validateAndPrepare("SELECT name FROM games -- comment"), /comments/);
  assert.throws(
    () => validateAndPrepare("SELECT /*+ SET_VAR(max_execution_time=0) */ name FROM games"),
    /comments/
  );
  assert.throws(() => validateAndPrepare("SELECT @result := 1 FROM games"), /expression/);
  assert.doesNotThrow(() => validateAndPrepare("SELECT name FROM games WHERE name = 'Duke -- Nukem'"));
});

test("caps the number of returned rows", () => {
  assert.throws(() => validateAndPrepare("SELECT name FROM games LIMIT 101"), /between 1 and 100/);
  assert.throws(() => validateAndPrepare("SELECT name FROM games LIMIT ?", [0]), /between 1 and 100/);
});
