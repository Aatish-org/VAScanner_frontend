import { useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001";

const ENDPOINTS = {
    analyzeStack: {
        label: "POST /api/analyze-stack",
        path: "/api/analyze-stack",
        payloadKey: "stack"
    },
    newsScan: {
        label: "POST /api/news/scan",
        path: "/api/news/scan",
        payloadKey: "techStack"
    }
};

const EMPTY_RESULT = {
    success: false,
    inputStack: [],
    threatsFound: 0,
    vulnerabilities: []
};

const SEVERITY_META = {
    CRITICAL: { label: "Critical", color: "var(--accent-red)" },
    HIGH: { label: "High", color: "var(--accent-orange)" },
    MEDIUM: { label: "Medium", color: "var(--accent-yellow)" },
    LOW: { label: "Low", color: "var(--accent-blue)" },
    SAFE: { label: "Safe", color: "var(--accent-green)" }
};

function normalizeTechStack(rawValue) {
    return rawValue
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean)
        .filter((item, index, array) => array.findIndex((value) => value.toLowerCase() === item.toLowerCase()) === index);
}

function normalizeRisk(risk) {
    return String(risk ?? "").trim().toUpperCase() || "UNKNOWN";
}

function formatDate(created) {
    if (!created) return "Unknown";

    const parsed = new Date(created);
    return Number.isNaN(parsed.getTime()) ? String(created) : parsed.toLocaleString();
}

function useAnimatedCount(target, duration = 720) {
    const [value, setValue] = useState(target);

    useEffect(() => {
        let rafId = 0;
        const start = performance.now();
        const from = value;

        const step = (now) => {
            const progress = Math.min((now - start) / duration, 1);
            const nextValue = Math.round(from + (target - from) * progress);
            setValue(nextValue);

            if (progress < 1) {
                rafId = requestAnimationFrame(step);
            }
        };

        rafId = requestAnimationFrame(step);

        return () => cancelAnimationFrame(rafId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target, duration]);

    return value;
}

function App() {
    const [techStack, setTechStack] = useState("React, Node.js, PostgreSQL");
    const [selectedEndpoint, setSelectedEndpoint] = useState("analyzeStack");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState(EMPTY_RESULT);
    const [submittedStack, setSubmittedStack] = useState([]);
    const [lastRequestUrl, setLastRequestUrl] = useState("");
    const [news, setNews] = useState([]);
    const [newsError, setNewsError] = useState("");
    const [newsLoading, setNewsLoading] = useState(true);
    const [activeNewsItem, setActiveNewsItem] = useState(null);
    const [resultsVisible, setResultsVisible] = useState(false);

    const parsedStack = useMemo(() => normalizeTechStack(techStack), [techStack]);
    const endpoint = ENDPOINTS[selectedEndpoint];
    const newsColumns = useMemo(() => [
        news.filter((_, index) => index % 3 === 0),
        news.filter((_, index) => index % 3 === 1),
        news.filter((_, index) => index % 3 === 2)
    ], [news]);
    const visibleVulnerabilities = useMemo(() => result.vulnerabilities.slice(0, 3), [result.vulnerabilities]);
    const severityCounts = useMemo(() => {
        return result.vulnerabilities.reduce((accumulator, vulnerability) => {
            const risk = normalizeRisk(vulnerability?.risk);
            if (accumulator[risk] !== undefined) {
                accumulator[risk] += 1;
            }
            return accumulator;
        }, { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, SAFE: 0 });
    }, [result.vulnerabilities]);
    const severityTotal = Object.values(severityCounts).reduce((sum, count) => sum + count, 0);
    const animatedThreats = useAnimatedCount(result.threatsFound);
    const animatedInputCount = useAnimatedCount(submittedStack.length > 0 ? submittedStack.length : parsedStack.length);
    const animatedCritical = useAnimatedCount(severityCounts.CRITICAL);
    const animatedHigh = useAnimatedCount(severityCounts.HIGH);
    const animatedMedium = useAnimatedCount(severityCounts.MEDIUM);
    const animatedLow = useAnimatedCount(severityCounts.LOW);
    const animatedSafe = useAnimatedCount(severityCounts.SAFE);
    const severityLegend = [
        { key: "CRITICAL", count: animatedCritical },
        { key: "HIGH", count: animatedHigh },
        { key: "MEDIUM", count: animatedMedium },
        { key: "LOW", count: animatedLow },
        { key: "SAFE", count: animatedSafe }
    ];

    const donutGradient = useMemo(() => {
        if (severityTotal === 0) {
            return "conic-gradient(rgba(148, 163, 184, 0.18) 0deg 360deg)";
        }

        let currentAngle = 0;
        const segments = severityLegend.map(({ key }) => {
            const count = severityCounts[key] ?? 0;
            const segmentAngle = count === 0 ? 0 : (count / severityTotal) * 360;
            const start = currentAngle;
            const end = currentAngle + segmentAngle;
            currentAngle = end;
            return `${SEVERITY_META[key].color} ${start}deg ${end}deg`;
        });

        return `conic-gradient(${segments.join(", ")})`;
    }, [severityCounts, severityLegend, severityTotal]);

    useEffect(() => {
        let active = true;

        fetch(`${API_BASE_URL}/api/news`)
            .then((response) => response.json())
            .then((data) => {
                if (!active) return;

                const items = Array.isArray(data)
                    ? data
                    : Array.isArray(data?.news)
                        ? data.news
                        : Array.isArray(data?.articles)
                            ? data.articles
                            : Array.isArray(data?.data)
                                ? data.data
                                : [];

                setNews(items.slice(0, 5));
                setNewsError("");
            })
            .catch(() => {
                if (!active) return;
                setNews([]);
                setNewsError("News feed unavailable.");
            })
            .finally(() => {
                if (active) setNewsLoading(false);
            });

        return () => {
            active = false;
        };
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (parsedStack.length === 0) {
            setError("Please enter at least one technology before testing the endpoint.");
            setResult(EMPTY_RESULT);
            return;
        }

        setLoading(true);
        setError("");
        setLastRequestUrl("");
        setResultsVisible(false);

        const requestUrl = `${API_BASE_URL}${endpoint.path}`;

        try {
            const response = await fetch(requestUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ [endpoint.payloadKey]: parsedStack })
            });

            const data = await response.json().catch(() => null);

            if (!response.ok) {
                setError(data?.message || `Request failed with status ${response.status}.`);
                setResult(EMPTY_RESULT);
                setSubmittedStack([]);
                return;
            }

            if (!data || typeof data !== "object") {
                setError("The server returned an invalid response.");
                setResult(EMPTY_RESULT);
                setSubmittedStack([]);
                return;
            }

            const vulnerabilities = Array.isArray(data.vulnerabilities) ? data.vulnerabilities : [];

            setSubmittedStack(Array.isArray(data.inputStack) && data.inputStack.length > 0 ? data.inputStack : parsedStack);
            setResult({
                success: Boolean(data.success),
                inputStack: Array.isArray(data.inputStack) ? data.inputStack : parsedStack,
                threatsFound: typeof data.threatsFound === "number" ? data.threatsFound : vulnerabilities.length,
                vulnerabilities
            });
            setLastRequestUrl(requestUrl);
            setResultsVisible(true);
        } catch (fetchError) {
            setError(fetchError instanceof Error ? fetchError.message : "An unexpected error occurred.");
            setResult(EMPTY_RESULT);
            setSubmittedStack([]);
            setResultsVisible(false);
        } finally {
            setLoading(false);
        }
    };

    const riskCounts = useMemo(() => {
        return result.vulnerabilities.reduce(
            (accumulator, vulnerability) => {
                const risk = normalizeRisk(vulnerability?.risk);
                if (risk === "CRITICAL") accumulator.critical += 1;
                else if (risk === "MEDIUM") accumulator.medium += 1;
                else if (risk === "LOW") accumulator.low += 1;
                else if (risk === "SAFE") accumulator.safe += 1;
                else accumulator.unknown += 1;
                return accumulator;
            },
            { critical: 0, medium: 0, low: 0, safe: 0, unknown: 0 }
        );
    }, [result.vulnerabilities]);

    return (
        <main className="tester-shell">
            <header className="topbar">
                <div>
                    <p className="eyebrow">API vulnerability tester</p>
                    <h1>Quick stack scan</h1>
                </div>
                <div className="topbar-metrics">
                    <span>{parsedStack.length} tech items</span>
                    <span>{result.threatsFound} threats</span>
                </div>
            </header>

            <section className="content-grid">
                <div className="left-column">
                    <form className="panel form-panel" onSubmit={handleSubmit}>
                    <div className="panel-header">
                        <div>
                            <p className="panel-kicker">Request builder</p>
                            <h2>Configure and submit</h2>
                        </div>
                        <span className={`status-pill ${loading ? "busy" : "ready"}`}>{loading ? "Sending" : "Ready"}</span>
                    </div>

                    <label className="field-group">
                        <span className="field-label">Tech stack</span>
                        <textarea
                            className="stack-input"
                            value={techStack}
                            onChange={(event) => setTechStack(event.target.value)}
                            placeholder="React, Node.js, PostgreSQL\nExpress\nRedis"
                            rows={8}
                        />
                    </label>

                    <div className="field-group">
                        <span className="field-label">Endpoint to test</span>
                        <select
                            className="endpoint-select"
                            value={selectedEndpoint}
                            onChange={(event) => setSelectedEndpoint(event.target.value)}
                        >
                            <option value="analyzeStack">{ENDPOINTS.analyzeStack.label}</option>
                            <option value="newsScan">{ENDPOINTS.newsScan.label}</option>
                        </select>
                        <p className="field-hint">
                            Payload: <code>{`{ ${endpoint.payloadKey}: [...] }`}</code>
                        </p>
                    </div>

                    <div className="preview-box">
                        <div>
                            <span className="preview-label">Parsed technologies</span>
                            <p className="preview-value">{parsedStack.length > 0 ? parsedStack.join(", ") : "No technologies detected"}</p>
                        </div>
                        <div>
                            <span className="preview-label">Endpoint URL</span>
                            <p className="preview-value monospace">{API_BASE_URL}{endpoint.path}</p>
                        </div>
                    </div>

                    <button className="submit-btn" type="submit" disabled={loading || parsedStack.length === 0}>
                        {loading ? "Testing endpoint..." : "Submit request"}
                    </button>

                    {error && <p className="error-banner">{error}</p>}
                    </form>

                    <section className="panel news-panel">
                        <div className="panel-header">
                            <div>
                                <p className="panel-kicker">Threat intelligence feed</p>
                                <h2>Live cyber intelligence</h2>
                            </div>
                            <span className="status-pill neutral">Live</span>
                        </div>

                        {newsLoading ? (
                            <p className="muted-copy">Loading news…</p>
                        ) : newsError ? (
                            <p className="error-banner compact">{newsError}</p>
                        ) : news.length > 0 ? (
                            <div className="news-columns-wrapper">
                                {newsColumns.map((column, columnIndex) => (
                                    <div key={columnIndex} className={`news-column ${columnIndex === 1 ? "column-up" : "column-down"}`}>
                                        <div className="news-column-inner">
                                            {[...column, ...column].map((item, itemIndex) => {
                                                const title = item?.title || "Untitled news item";
                                                const description = item?.description || "No description available.";
                                                return (
                                                    <article key={`${columnIndex}-${item?.id ?? title}-${itemIndex}`} className="news-card">
                                                        <div className="news-card-top">
                                                            <span className="news-badge">Intel</span>
                                                            {item?.source && <span className="news-source-mini">{item.source}</span>}
                                                        </div>
                                                        <h3>{title}</h3>
                                                        <p className="news-preview">{description}</p>
                                                        <div className="news-card-actions">
                                                            <button type="button" className="read-more-btn" onClick={() => setActiveNewsItem(item)}>
                                                                Read More
                                                            </button>
                                                            {item?.url && (
                                                                <a className="news-link" href={item.url} target="_blank" rel="noreferrer">
                                                                    Open Source →
                                                                </a>
                                                            )}
                                                        </div>
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="muted-copy">No news available.</p>
                        )}
                    </section>
                </div>

                <aside className="sidebar">
                    <section className={`panel results-panel ${resultsVisible ? "results-visible" : ""}`} aria-live="polite">
                        <div className="panel-header">
                            <div>
                                <p className="panel-kicker">Response viewer</p>
                                <h2>Vulnerability results</h2>
                            </div>
                            <span className={`status-pill ${result.success ? "success" : "neutral"}`}>{result.success ? "Success" : "Waiting"}</span>
                        </div>

                        <div className="primary-metrics">
                            <article className="stat-card stat-card-hero">
                                <span className="stat-value stat-value-xl">{animatedThreats}</span>
                                <span className="stat-label">Threats Found</span>
                            </article>

                            <article className="stat-card stat-card-chart">
                                <div className="donut-chart" style={{ background: donutGradient }}>
                                    <div className="donut-hole">
                                        <span className="donut-count">{severityTotal}</span>
                                        <span className="donut-copy">Findings</span>
                                    </div>
                                </div>
                                <div className="donut-legend">
                                    {severityLegend.map(({ key, count }) => (
                                        <div key={key} className="legend-item">
                                            <span className={`legend-dot legend-${key.toLowerCase()}`}></span>
                                            <span>{SEVERITY_META[key].label}</span>
                                            <strong>{count}</strong>
                                        </div>
                                    ))}
                                </div>
                            </article>
                        </div>

                        <div className="summary-grid compact-grid improved-summary">
                            <div className="summary-card">
                                <span className="summary-value">{animatedInputCount}</span>
                                <span className="summary-label">Input Stack</span>
                            </div>
                            <div className="summary-card">
                                <span className="summary-value critical-text">{animatedCritical}</span>
                                <span className="summary-label">Critical</span>
                            </div>
                            <div className="summary-card">
                                <span className="summary-value medium-text">{animatedHigh}</span>
                                <span className="summary-label">High</span>
                            </div>
                            <div className="summary-card">
                                <span className="summary-value low-text">{animatedMedium}</span>
                                <span className="summary-label">Medium</span>
                            </div>
                            <div className="summary-card">
                                <span className="summary-value safe-text">{animatedLow}</span>
                                <span className="summary-label">Low</span>
                            </div>
                            <div className="summary-card">
                                <span className="summary-value safe-text">{animatedSafe}</span>
                                <span className="summary-label">Safe</span>
                            </div>
                        </div>

                        <div className="endpoint-grid">
                            <article className="endpoint-card">
                                <span className="endpoint-icon">🎯</span>
                                <div>
                                    <span className="meta-label">Endpoint</span>
                                    <p>{endpoint.label}</p>
                                </div>
                            </article>
                            <article className="endpoint-card">
                                <span className="endpoint-icon">🔗</span>
                                <div>
                                    <span className="meta-label">Request URL</span>
                                    <p className="monospace endpoint-url">{lastRequestUrl || `${API_BASE_URL}${endpoint.path}`}</p>
                                </div>
                            </article>
                        </div>

                        {visibleVulnerabilities.length > 0 ? (
                            <div className="vulnerability-list">
                                {visibleVulnerabilities.map((vulnerability, index) => {
                                    const risk = normalizeRisk(vulnerability?.risk);
                                    const tags = Array.isArray(vulnerability?.tags) ? vulnerability.tags : [];
                                    const matchedTech = Array.isArray(vulnerability?.matchedTech)
                                        ? vulnerability.matchedTech
                                        : vulnerability?.matchedTech
                                            ? [vulnerability.matchedTech]
                                            : [];

                                    return (
                                        <article key={vulnerability?.id ?? `${vulnerability?.title ?? "vulnerability"}-${index}`} className="vulnerability-card">
                                            <div className="vulnerability-header">
                                                <div>
                                                    <span className="vulnerability-id">{vulnerability?.id ?? `#${index + 1}`}</span>
                                                    <h3>{vulnerability?.title || "Untitled vulnerability"}</h3>
                                                </div>
                                                <span className={`risk-badge risk-${risk.toLowerCase()}`}>{risk}</span>
                                            </div>

                                            <p className="vulnerability-description">{vulnerability?.description || "No description provided."}</p>

                                            <div className="vulnerability-grid">
                                                <div>
                                                    <span className="detail-label">Score</span>
                                                    <strong>{vulnerability?.score ?? "N/A"}</strong>
                                                </div>
                                                <div>
                                                    <span className="detail-label">Created</span>
                                                    <strong>{formatDate(vulnerability?.created)}</strong>
                                                </div>
                                            </div>

                                            <div className="chip-group">
                                                <div>
                                                    <span className="detail-label">Matched tech</span>
                                                    <div className="chip-list">
                                                        {matchedTech.length > 0 ? matchedTech.map((tech) => (
                                                            <span key={`${vulnerability?.id ?? index}-tech-${tech}`} className="chip">{tech}</span>
                                                        )) : <span className="chip muted">None</span>}
                                                    </div>
                                                </div>

                                                <div>
                                                    <span className="detail-label">Tags</span>
                                                    <div className="chip-list">
                                                        {tags.length > 0 ? tags.map((tag) => (
                                                            <span key={`${vulnerability?.id ?? index}-tag-${tag}`} className="chip">{tag}</span>
                                                        )) : <span className="chip muted">None</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        </article>
                                    );
                                })}
                                {result.vulnerabilities.length > 3 && <p className="muted-copy center">Showing first 3 vulnerabilities.</p>}
                            </div>
                        ) : (
                            <div className="empty-state">
                                <div className="empty-icon">🛡️</div>
                                <h3>No vulnerabilities yet</h3>
                                <p>
                                    Run a test to see the formatted vulnerability response from <span className="monospace">{endpoint.path}</span>.
                                </p>
                            </div>
                        )}
                    </section>
                </aside>
            </section>

            {activeNewsItem && (
                <div className="modal-backdrop" role="presentation" onClick={() => setActiveNewsItem(null)}>
                    <div className="news-modal" role="dialog" aria-modal="true" aria-label="Threat intelligence details" onClick={(event) => event.stopPropagation()}>
                        <div className="panel-header modal-header">
                            <div>
                                <p className="panel-kicker">Threat intelligence detail</p>
                                <h2>{activeNewsItem.title || "Untitled news item"}</h2>
                            </div>
                            <button type="button" className="close-btn" onClick={() => setActiveNewsItem(null)} aria-label="Close modal">
                                ×
                            </button>
                        </div>

                        <p className="modal-description">{activeNewsItem.description || "No description available."}</p>

                        <div className="modal-meta-grid">
                            {activeNewsItem.source && (
                                <div className="modal-meta-card">
                                    <span className="meta-label">Source</span>
                                    <p>{activeNewsItem.source}</p>
                                </div>
                            )}
                            {activeNewsItem.url && (
                                <div className="modal-meta-card">
                                    <span className="meta-label">Original story</span>
                                    <a href={activeNewsItem.url} target="_blank" rel="noreferrer">
                                        Open article →
                                    </a>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}

export default App;
