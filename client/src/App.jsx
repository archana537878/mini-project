import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  CircleHelp,
  Database,
  Gamepad2,
  LoaderCircle,
  MessageSquareText,
  Send,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const suggestedQuestions = [
  "Which game has the highest global sales?",
  "Show the top 10 best-selling games",
  "Which genre has the most sales?",
  "Compare sales in Japan and North America",
  "Which platform performed best?",
  "Which year had the highest sales?",
  "How many games belong to the action genre?",
];

const chartColors = ["#9b7aff", "#50d6d4", "#70a8ff", "#f0b968", "#ec7db2", "#7dcca3", "#9aa7ff", "#df8d6c"];
const API_BASE = import.meta.env.VITE_API_BASE || "";

async function getApiData(url, options) {
  const response = await fetch(`${API_BASE}${url}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.answer || "The request could not be completed.");
  return data;
}

function formatNumber(value, digits = 0) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString(undefined, { maximumFractionDigits: digits })
    : "—";
}

function formatColumn(name) {
  return String(name)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function DatabaseBadge({ health }) {
  const ready = health?.database === "connected" && health?.datasetLoaded;
  const connected = health?.database === "connected";
  return (
    <div className={`connection-badge ${ready ? "is-ready" : ""}`}>
      <span className="connection-dot" />
      {ready ? "LIVE DATA" : connected ? "DATASET NOT IMPORTED" : "DATABASE NOT CONNECTED"}
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((item) => (
        <div key={item.dataKey}>
          <span style={{ background: item.color }} />
          {formatColumn(item.dataKey)}: {formatNumber(item.value, 2)}
          {String(item.dataKey).includes("sales") ? "M" : ""}
        </div>
      ))}
    </div>
  );
}

function ResultChart({ rows }) {
  if (!rows?.length) return null;
  const first = rows[0];
  const regionalKeys = ["na_sales", "eu_sales", "jp_sales", "other_sales"];
  const isRegional = regionalKeys.every((key) => first[key] !== undefined);
  if (isRegional) {
    const data = [
      { region: "North America", sales: first.na_sales },
      { region: "Europe", sales: first.eu_sales },
      { region: "Japan", sales: first.jp_sales },
      { region: "Other", sales: first.other_sales },
    ];
    return (
      <div className="answer-chart">
        <div className="chart-title"><span>REGIONAL COMPARISON</span><small>Sales · millions of units</small></div>
        <div className="answer-chart-frame">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#292a35" vertical={false} />
              <XAxis dataKey="region" stroke="#828391" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
              <YAxis stroke="#828391" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="sales" name="sales" fill="#50d6d4" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  if (rows.length < 2) return null;
  const labelKey = ["game", "genre", "platform", "publisher", "year"].find((key) => first[key] !== undefined)
    || Object.keys(first).find((key) => typeof first[key] === "string");
  const valueKey = ["global_sales", "total_sales", "game_count"].find((key) => first[key] !== undefined)
    || Object.keys(first).find((key) => typeof first[key] === "number");
  if (!labelKey || !valueKey) return null;
  const rankedRows = rows.slice(0, 10);
  return (
    <div className="answer-chart">
      <div className="chart-title"><span>RESULT VISUALIZATION</span><small>{formatColumn(valueKey)}{valueKey.includes("sales") ? " · millions" : ""}</small></div>
      <div className="answer-chart-frame">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rankedRows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="#292a35" horizontal={false} />
            <XAxis type="number" stroke="#828391" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
            <YAxis type="category" dataKey={labelKey} width={110} stroke="#828391" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
            <Tooltip content={<ChartTooltip />} />
            <Bar dataKey={valueKey} fill="#9b7aff" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ResultsTable({ rows }) {
  if (!rows?.length) return <div className="empty-results">No matching records were returned.</div>;
  const columns = Object.keys(rows[0]);
  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead><tr>{columns.map((column) => <th key={column}>{formatColumn(column)}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${index}-${String(row[columns[0]])}`}>
              {columns.map((column) => (
                <td key={column}>
                  {typeof row[column] === "number" && column.includes("sales")
                    ? `${formatNumber(row[column], 2)}M`
                    : typeof row[column] === "number"
                      ? formatNumber(row[column], 2)
                      : row[column] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AnswerCard({ answer }) {
  const [sqlOpen, setSqlOpen] = useState(false);
  if (answer.error) {
    return <div className="answer-error"><CircleHelp size={17} /><span>{answer.error}</span></div>;
  }
  return (
    <article className="answer-card">
      <div className="answer-heading"><span className="answer-avatar"><Sparkles size={15} /></span><div><strong>GAMEPULSE AI</strong><small>DATABASE ANSWER</small></div></div>
      <p className="direct-answer">{answer.answer}</p>
      <p className="answer-explanation">{answer.explanation}</p>
      {Array.isArray(answer.rows) && (
        <>
          <div className="result-section-title"><span>ACTUAL DATABASE RESULTS</span><small>{answer.rows.length} row{answer.rows.length === 1 ? "" : "s"}</small></div>
          <ResultsTable rows={answer.rows} />
          {answer.rows.length > 0 && <ResultChart rows={answer.rows} />}
        </>
      )}
      <section className="learn-sql">
        <div className="learn-heading"><span><Sparkles size={14} /> UNDERSTAND THE SQL</span><small>Plain-English breakdown</small></div>
        <ul>{answer.sqlLessons?.map((lesson, index) => <li key={index}><Check size={13} />{lesson}</li>)}</ul>
      </section>
      <div className="sql-disclosure">
        <button type="button" onClick={() => setSqlOpen(!sqlOpen)} aria-expanded={sqlOpen}>
          <code>SQL QUERY USED</code><ChevronDown size={15} className={sqlOpen ? "rotate" : ""} />
        </button>
        {sqlOpen && (
          <div className="sql-code">
            <pre>{answer.sql}</pre>
            {answer.parameters?.length > 0 && <small>Bound parameters: {JSON.stringify(answer.parameters)}</small>}
          </div>
        )}
      </div>
    </article>
  );
}

function StatCard({ label, value, suffix, icon: Icon, accent }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${accent}`}><Icon size={17} /></div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}<small>{suffix}</small></div>
      <div className="stat-caption"><span className="live-mark" /> FROM MYSQL</div>
    </div>
  );
}

function ChartCard({ title, eyebrow, children, className = "" }) {
  return (
    <section className={`chart-card ${className}`}>
      <div className="chart-card-heading"><div><span>{eyebrow}</span><h3>{title}</h3></div><BarChart3 size={16} /></div>
      {children}
    </section>
  );
}

export default function App() {
  const [page, setPage] = useState("ask");
  const [health, setHealth] = useState(null);
  const [overview, setOverview] = useState(null);
  const [question, setQuestion] = useState("");
  const [conversation, setConversation] = useState([]);
  const [asking, setAsking] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const conversationEnd = useRef(null);

  useEffect(() => {
    getApiData("/api/health")
      .then(setHealth)
      .catch(() => setHealth({ database: "unavailable", datasetLoaded: false }));
  }, []);

  useEffect(() => {
    if (page !== "dashboard" || overview || loadingDashboard || dashboardError) return;
    setLoadingDashboard(true);
    setDashboardError("");
    getApiData("/api/analytics/overview")
      .then(setOverview)
      .catch((error) => setDashboardError(error.message))
      .finally(() => setLoadingDashboard(false));
  }, [page, overview, loadingDashboard, dashboardError]);

  useEffect(() => {
    conversationEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [conversation, asking]);

  async function askQuestion(text = question) {
    const cleanQuestion = text.trim();
    if (!cleanQuestion || asking) return;
    setPage("ask");
    setQuestion("");
    setAsking(true);
    setConversation((items) => [...items, { question: cleanQuestion, pending: true }]);
    try {
      const answer = await getApiData("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: cleanQuestion }),
      });
      setConversation((items) => items.map((item, index) =>
        index === items.length - 1 ? { question: cleanQuestion, answer } : item
      ));
    } catch (error) {
      setConversation((items) => items.map((item, index) =>
        index === items.length - 1 ? { question: cleanQuestion, answer: { error: error.message } } : item
      ));
    } finally {
      setAsking(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      askQuestion();
    }
  }

  const regionData = overview?.regions ? [
    { region: "North America", sales: overview.regions.na_sales },
    { region: "Europe", sales: overview.regions.eu_sales },
    { region: "Japan", sales: overview.regions.jp_sales },
    { region: "Other", sales: overview.regions.other_sales },
  ] : [];
  const totals = overview?.totals;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage("ask"); }} aria-label="GAMEPULSE AI home">
          <span className="brand-mark"><Activity size={19} strokeWidth={2.5} /></span>
          <span>GAMEPULSE<span className="brand-ai"> AI</span></span>
        </a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={`nav-item ${page === "ask" ? "active" : ""}`} onClick={() => setPage("ask")}><MessageSquareText size={17} /> Ask your data</button>
          <button className={`nav-item ${page === "dashboard" ? "active" : ""}`} onClick={() => setPage("dashboard")}><BarChart3 size={17} /> Analytics dashboard</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="data-status"><span className={`status-dot ${health?.database === "connected" && health.datasetLoaded ? "connected" : ""}`} />
            {!health ? "Checking database connection…" : health.database !== "connected" ? "Database connection unavailable" : health.datasetLoaded ? "MySQL connected · dataset ready" : "Connected · import the Kaggle CSV to begin"}
          </div>
          <div className="sidebar-foot"><Database size={14} /> VIDEO GAME SALES DATASET</div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{page === "ask" ? "Ask your data" : "Analytics dashboard"}</strong></div>
          <DatabaseBadge health={health} />
        </header>

        {page === "ask" ? (
          <div className={`ask-page ${conversation.length ? "has-conversation" : ""}`}>
            {!conversation.length ? (
              <div className="hero">
                <div className="eyebrow"><Sparkles size={14} /> YOUR DATA, IN PLAIN ENGLISH</div>
                <h1>Every answer is<br /><span>in the data.</span></h1>
                <p>Ask anything about video game sales. Get real answers from the database, with a clear explanation and the SQL behind it.</p>
                <div className="question-box">
                  <label className="sr-only" htmlFor="question">Ask a question about video game sales</label>
                  <textarea id="question" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={handleComposerKeyDown} placeholder="Ask a question about video game sales…" rows="2" maxLength={500} />
                  <div className="composer-footer">
                    <span><Database size={14} /> Grounded in real Kaggle sales data</span>
                    <button type="button" onClick={() => askQuestion()} disabled={!question.trim() || asking}><span>{asking ? "Thinking…" : "Ask GAMEPULSE"}</span>{asking ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />}</button>
                  </div>
                </div>
                <div className="suggestions">
                  <div className="suggestions-title">NOT SURE WHERE TO START? <span>TRY ASKING</span></div>
                  <div className="suggestion-list">
                    {suggestedQuestions.map((sample) => (
                      <button className="suggestion" type="button" key={sample} onClick={() => askQuestion(sample)} disabled={asking}>{sample}<span>↗</span></button>
                    ))}
                  </div>
                </div>
                <div className="hero-proof"><span><Check size={13} /> Real database answers</span><span><Check size={13} /> No SQL knowledge needed</span><span><Check size={13} /> Learn as you go</span></div>
              </div>
            ) : (
              <>
                <div className="conversation-header"><div><span className="eyebrow"><Sparkles size={13} /> ASK YOUR DATA</span><h2>Your sales analysis</h2></div><button className="new-chat" onClick={() => setConversation([])}>New question <span>+</span></button></div>
                <div className="conversation-list">
                  {conversation.map((item, index) => (
                    <div className="conversation-turn" key={`${index}-${item.question}`}>
                      <div className="user-question"><span className="user-avatar">YOU</span><p>{item.question}</p></div>
                      {item.pending ? <div className="thinking"><LoaderCircle size={16} className="spin" /> Querying the sales database…</div> : <AnswerCard answer={item.answer} />}
                    </div>
                  ))}
                  <div ref={conversationEnd} />
                </div>
                <div className="sticky-composer">
                  <textarea aria-label="Ask another question" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={handleComposerKeyDown} placeholder="Ask a follow-up about video game sales…" rows="1" maxLength={500} />
                  <button type="button" onClick={() => askQuestion()} disabled={!question.trim() || asking} aria-label="Send question">{asking ? <LoaderCircle size={17} className="spin" /> : <Send size={17} />}</button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="dashboard-page">
            <div className="dashboard-heading">
              <div><div className="eyebrow"><BarChart3 size={13} /> LIVE DATA OVERVIEW</div><h1>Sales <span>dashboard</span></h1><p>Every metric below is calculated directly from your MySQL dataset.</p></div>
              <button className="ask-from-dashboard" onClick={() => setPage("ask")}><MessageSquareText size={15} /> Ask a question</button>
            </div>
            {dashboardError && <div className="dashboard-error"><CircleHelp size={17} /><span>{dashboardError}</span><button type="button" onClick={() => { setOverview(null); setDashboardError(""); }}>Retry</button></div>}
            {loadingDashboard && !overview && <div className="dashboard-loading"><LoaderCircle size={20} className="spin" /> Loading analytics from MySQL…</div>}
            {totals && (
              <>
                <div className="stats-grid">
                  <StatCard label="Total games" value={formatNumber(totals.total_games)} suffix="" icon={Gamepad2} accent="violet" />
                  <StatCard label="Global sales" value={formatNumber(totals.total_global_sales, 2)} suffix="M" icon={ArrowUpRight} accent="cyan" />
                  <StatCard label="Platforms" value={formatNumber(totals.total_platforms)} suffix="" icon={BarChart3} accent="blue" />
                  <StatCard label="Genres" value={formatNumber(totals.total_genres)} suffix="" icon={Activity} accent="gold" />
                  <StatCard label="Publishers" value={formatNumber(totals.total_publishers)} suffix="" icon={Trophy} accent="pink" />
                </div>
                <div className="dashboard-grid">
                  <ChartCard title="Global sales by genre" eyebrow="GENRE ANALYSIS">
                    <div className="dashboard-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.genres} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
                          <CartesianGrid stroke="#292a35" vertical={false} />
                          <XAxis dataKey="genre" stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <YAxis stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <Tooltip content={<ChartTooltip />} />
                          <Bar dataKey="global_sales" fill="#9b7aff" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </ChartCard>
                  <ChartCard title="Top platforms" eyebrow="PLATFORM ANALYSIS">
                    <div className="dashboard-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.platforms.slice(0, 7)} layout="vertical" margin={{ top: 8, right: 14, bottom: 0, left: 8 }}>
                          <CartesianGrid stroke="#292a35" horizontal={false} />
                          <XAxis type="number" stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <YAxis type="category" dataKey="platform" width={55} stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <Tooltip content={<ChartTooltip />} />
                          <Bar dataKey="global_sales" fill="#50d6d4" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </ChartCard>
                  <ChartCard title="Regional sales" eyebrow="MARKET COMPARISON">
                    <div className="region-chart">
                      <div className="region-donut">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={regionData} dataKey="sales" nameKey="region" innerRadius="60%" outerRadius="84%" paddingAngle={3} stroke="none">
                              {regionData.map((entry, index) => <Cell key={entry.region} fill={chartColors[index]} />)}
                            </Pie>
                            <Tooltip content={<ChartTooltip />} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="donut-label"><strong>{formatNumber(totals.total_global_sales, 1)}M</strong><small>TOTAL</small></div>
                      </div>
                      <div className="region-legend">
                        {regionData.map((item, index) => (
                          <div key={item.region}><span style={{ background: chartColors[index] }} />{item.region}<strong>{formatNumber(item.sales, 2)}M</strong></div>
                        ))}
                      </div>
                    </div>
                  </ChartCard>
                  <ChartCard title="Global sales by year" eyebrow="YEARLY TREND">
                    <div className="dashboard-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={overview.salesByYear} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
                          <defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#70a8ff" stopOpacity={0.28} /><stop offset="95%" stopColor="#70a8ff" stopOpacity={0} /></linearGradient></defs>
                          <CartesianGrid stroke="#292a35" vertical={false} />
                          <XAxis dataKey="year" stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <YAxis stroke="#858694" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                          <Tooltip content={<ChartTooltip />} />
                          <Area type="monotone" dataKey="global_sales" stroke="#70a8ff" fill="url(#salesFill)" strokeWidth={2} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </ChartCard>
                  <ChartCard title="Top-selling games" eyebrow="GLOBAL LEADERS" className="top-games-card">
                    <div className="top-game-list">
                      {overview.topGames.map((game, index) => (
                        <div className="top-game-row" key={`${game.game}-${game.platform}-${index}`}>
                          <span className="rank-number">{String(index + 1).padStart(2, "0")}</span>
                          <div className="game-title"><strong>{game.game}</strong><small>{game.platform}</small></div>
                          <div className="game-sales">{formatNumber(game.global_sales, 2)}M<small>UNITS</small></div>
                          {index === 0 ? <Trophy size={14} className="winner-icon" /> : <ArrowDownRight size={14} className="rank-icon" />}
                        </div>
                      ))}
                      {!overview.topGames.length && <div className="empty-results">No game sales were found.</div>}
                    </div>
                  </ChartCard>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
