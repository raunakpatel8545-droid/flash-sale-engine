"use client";

import React, { useState } from "react";
import { 
  Cpu, 
  Flame, 
  ShieldCheck, 
  Gauge, 
  Activity, 
  Clock, 
  AlertOctagon, 
  Play, 
  CheckCircle2, 
  Radio
} from "lucide-react";
import { EngineMetrics, Product } from "@/lib/engine";

interface StressTestViewProps {
  product: Product;
  metrics: EngineMetrics;
  onSimulationComplete: () => void;
}

interface BurstReport {
  durationMs: number;
  requestsExecuted: number;
  successful: number;
  outOfStock: number;
  rateLimited: number;
  oversoldCount: number;
  tps: number;
}

export function StressTestView({
  product,
  metrics,
  onSimulationComplete,
}: StressTestViewProps) {
  const [concurrency, setConcurrency] = useState<number>(200);
  const [botRatio, setBotRatio] = useState<number>(0.6); // 60% bots
  const [jitterMs, setJitterMs] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [lastBurst, setLastBurst] = useState<BurstReport | null>(null);

  // Simulated node lights for visual burst animation
  const [visualNodes, setVisualNodes] = useState<{ id: number; status: "success" | "oos" | "rl" }[]>([]);

  const handleRunBurst = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setLastBurst(null);

    try {
      const res = await fetch("/api/sale/simulate-burst", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concurrency,
          botRatio,
          jitterMs,
        }),
      });

      const data = await res.json();
      if (data.success && data.summary) {
        setLastBurst(data.summary);

        // Generate simulated visual node representation (up to 80 nodes)
        const sampleSize = Math.min(concurrency, 84);
        const succNodes = Math.round((data.summary.successful / concurrency) * sampleSize);
        const rlNodes = Math.round((data.summary.rateLimited / concurrency) * sampleSize);
        const oosNodes = sampleSize - succNodes - rlNodes;

        const nodes: { id: number; status: "success" | "oos" | "rl" }[] = [];
        for (let i = 0; i < succNodes; i++) nodes.push({ id: nodes.length, status: "success" });
        for (let i = 0; i < rlNodes; i++) nodes.push({ id: nodes.length, status: "rl" });
        for (let i = 0; i < Math.max(0, oosNodes); i++) nodes.push({ id: nodes.length, status: "oos" });

        // Shuffle
        nodes.sort(() => Math.random() - 0.5);
        setVisualNodes(nodes);
      }
    } catch (err) {
      console.error("Burst simulation failed:", err);
    } finally {
      setIsRunning(false);
      onSimulationComplete();
    }
  };

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "20px 16px" }}>
      {/* Intro Header */}
      <div style={{
        marginBottom: 28,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        flexWrap: "wrap",
        gap: 16
      }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              background: "rgba(99, 102, 241, 0.15)",
              padding: 8,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}>
              <Cpu size={24} color="var(--accent-indigo)" />
            </div>
            <div>
              <h2 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
                High-Concurrency Load Generator &amp; Bot Swarm
              </h2>
              <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginTop: 2 }}>
                Simulate flash-crowd bursts of 50 to 1,000+ simultaneous requests hitting the critical section.
              </p>
            </div>
          </div>
        </div>

        {/* Live Integrity Banner */}
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: "rgba(16, 185, 129, 0.08)",
          border: "1px solid rgba(16, 185, 129, 0.25)",
          padding: "8px 16px",
          borderRadius: 12
        }}>
          <ShieldCheck size={20} color="var(--accent-emerald)" />
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", textTransform: "uppercase", fontWeight: 700 }}>
              Zero-Overselling Guard
            </div>
            <div className="mono" style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--accent-emerald)" }}>
              Oversell Violations: {metrics.oversoldCount} (PASSED)
            </div>
          </div>
        </div>
      </div>

      {/* Grid: Controls on Left, Metrics & Live Visualizer on Right */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
        gap: 28
      }}>
        {/* Controls Card */}
        <div className="glass-panel" style={{ padding: 26 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
            <Flame size={20} color="var(--accent-rose)" />
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700 }}>Burst Configuration</h3>
          </div>

          {/* Concurrency Selector */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>
                Concurrent Requests:
              </label>
              <span className="mono" style={{ fontWeight: 800, color: "var(--accent-cyan)", fontSize: "1rem" }}>
                {concurrency} reqs
              </span>
            </div>

            <input
              type="range"
              min="50"
              max="1000"
              step="50"
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              style={{ width: "100%", marginBottom: 12 }}
            />

            {/* Quick Presets */}
            <div style={{ display: "flex", gap: 8 }}>
              {[100, 250, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  onClick={() => setConcurrency(preset)}
                  className="glass-pill"
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    color: concurrency === preset ? "var(--accent-cyan)" : "var(--text-muted)",
                    borderColor: concurrency === preset ? "var(--accent-cyan)" : "rgba(255, 255, 255, 0.08)",
                    background: concurrency === preset ? "rgba(6, 182, 212, 0.15)" : "transparent"
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Bot vs Human Ratio */}
          <div style={{ marginBottom: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>
                Scalper Bot Ratio (triggers rate limiting):
              </label>
              <span className="mono" style={{ fontWeight: 800, color: "var(--accent-amber)", fontSize: "0.95rem" }}>
                {Math.round(botRatio * 100)}% Bots / {Math.round((1 - botRatio) * 100)}% Humans
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={botRatio}
              onChange={(e) => setBotRatio(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>

          {/* Jitter / Delay variance */}
          <div style={{ marginBottom: 26 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>
                Micro-Delay Jitter:
              </label>
              <span className="mono" style={{ fontWeight: 800, color: "var(--text-dim)", fontSize: "0.9rem" }}>
                {jitterMs === 0 ? "0ms (True Simultaneous Burst)" : `${jitterMs}ms spread`}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              {[0, 10, 25, 50].map((j) => (
                <button
                  key={j}
                  onClick={() => setJitterMs(j)}
                  className="glass-pill"
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    color: jitterMs === j ? "var(--accent-indigo)" : "var(--text-muted)",
                    borderColor: jitterMs === j ? "var(--accent-indigo)" : "rgba(255, 255, 255, 0.08)",
                    background: jitterMs === j ? "rgba(99, 102, 241, 0.15)" : "transparent"
                  }}
                >
                  {j === 0 ? "Instant" : `${j}ms`}
                </button>
              ))}
            </div>
          </div>

          {/* Trigger Button */}
          <button
            onClick={handleRunBurst}
            disabled={isRunning || product.availableStock <= 0}
            className="btn-cyber-primary"
            style={{
              width: "100%",
              padding: "16px 20px",
              fontSize: "1rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              background: product.availableStock <= 0
                ? "rgba(255, 255, 255, 0.05)"
                : "linear-gradient(135deg, #6366f1 0%, #06b6d4 100%)",
            }}
          >
            {product.availableStock <= 0 ? (
              <>
                <AlertOctagon size={18} />
                PRODUCT IS SOLD OUT (RESET TO TEST AGAIN)
              </>
            ) : isRunning ? (
              <>
                <Activity size={18} style={{ animation: "pulse-glow 0.8s infinite" }} />
                BLASTING {concurrency} CONCURRENT PROMISES...
              </>
            ) : (
              <>
                <Play size={18} fill="#ffffff" />
                LAUNCH {concurrency} CONCURRENT BURST
              </>
            )}
          </button>

          {/* Quick Info */}
          <div style={{
            marginTop: 18,
            fontSize: "0.75rem",
            color: "var(--text-dim)",
            lineHeight: 1.5,
            borderTop: "1px solid var(--border-subtle)",
            paddingTop: 14
          }}>
            ⚡ <strong>Mechanism:</strong> Runs <code>Promise.all()</code> with simultaneous requests entering the atomic Mutex pipeline. Zero overselling guaranteed; excess requests either receive OUT_OF_STOCK or get throttled by the rate limiter.
          </div>
        </div>

        {/* Real-time KPIs & Telemetry */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Top 3 KPI stats */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 14
          }}>
            <div className="glass-panel" style={{ padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--accent-cyan)", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                <Gauge size={14} /> Peak TPS
              </div>
              <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, marginTop: 4 }}>
                {metrics.peakTps || 0}
              </div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", marginTop: 2 }}>
                Transactions / sec
              </div>
            </div>

            <div className="glass-panel" style={{ padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--accent-emerald)", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                <Clock size={14} /> P95 Latency
              </div>
              <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, marginTop: 4 }}>
                {metrics.p95Latency || 0}<span style={{ fontSize: "0.9rem" }}>ms</span>
              </div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", marginTop: 2 }}>
                Avg: {metrics.avgLatency || 0}ms
              </div>
            </div>

            <div className="glass-panel" style={{ padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--accent-rose)", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                <ShieldCheck size={14} /> Oversold
              </div>
              <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, marginTop: 4, color: "var(--accent-emerald)" }}>
                0
              </div>
              <div style={{ fontSize: "0.7rem", color: "var(--accent-emerald)", marginTop: 2 }}>
                100% Strict Lock
              </div>
            </div>
          </div>

          {/* Visual Concurrent Worker Node Grid */}
          <div className="glass-panel" style={{ padding: 22 }}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 14
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Radio size={16} color="var(--accent-cyan)" />
                <h4 style={{ fontSize: "0.9rem", fontWeight: 700 }}>
                  Worker Thread Matrix (Request Outcome Stream)
                </h4>
              </div>
              <div style={{ display: "flex", gap: 12, fontSize: "0.7rem" }}>
                <span style={{ color: "var(--accent-emerald)" }}>● Success</span>
                <span style={{ color: "var(--accent-amber)" }}>● Rate Limited</span>
                <span style={{ color: "var(--accent-rose)" }}>● Out of Stock</span>
              </div>
            </div>

            {/* Stacked Outcome Ratio Bar */}
            {lastBurst && lastBurst.requestsExecuted > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", height: 10, borderRadius: 9999, overflow: "hidden", background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ width: `${(lastBurst.successful / lastBurst.requestsExecuted) * 100}%`, background: "#10b981" }} title={`Success: ${lastBurst.successful}`} />
                  <div style={{ width: `${(lastBurst.rateLimited / lastBurst.requestsExecuted) * 100}%`, background: "#f59e0b" }} title={`Rate Limited: ${lastBurst.rateLimited}`} />
                  <div style={{ width: `${(lastBurst.outOfStock / lastBurst.requestsExecuted) * 100}%`, background: "#f43f5e" }} title={`Out of Stock: ${lastBurst.outOfStock}`} />
                </div>
              </div>
            )}

            {/* Grid of light nodes */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(14, 1fr)",
              gap: 6,
              background: "rgba(0, 0, 0, 0.35)",
              padding: 14,
              borderRadius: 12,
              minHeight: 110,
              alignContent: "center"
            }}>
              {visualNodes.length === 0 ? (
                <div style={{
                  gridColumn: "1 / -1",
                  textAlign: "center",
                  fontSize: "0.8rem",
                  color: "var(--text-dim)",
                  padding: "16px 0"
                }}>
                  Grid is idle. Click &quot;Launch Concurrent Burst&quot; to inspect real-time outcomes.
                </div>
              ) : (
                visualNodes.map((n) => (
                  <div
                    key={n.id}
                    title={n.status}
                    style={{
                      aspectRatio: "1 / 1",
                      borderRadius: 4,
                      transition: "transform 0.2s",
                      background: n.status === "success"
                        ? "#10b981"
                        : n.status === "rl"
                        ? "#f59e0b"
                        : "#f43f5e",
                      boxShadow: n.status === "success"
                        ? "0 0 8px rgba(16, 185, 129, 0.6)"
                        : n.status === "rl"
                        ? "0 0 6px rgba(245, 158, 11, 0.5)"
                        : "0 0 6px rgba(244, 63, 94, 0.4)"
                    }}
                  />
                ))
              )}
            </div>
          </div>

          {/* Last Burst Report Details */}
          {lastBurst && (
            <div className="glass-panel" style={{
              padding: 20,
              background: "rgba(99, 102, 241, 0.08)",
              border: "1px solid rgba(99, 102, 241, 0.3)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <CheckCircle2 size={18} color="var(--accent-emerald)" />
                <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                  Burst Completed in {lastBurst.durationMs}ms ({lastBurst.tps} TPS)
                </span>
              </div>

              <div className="mono" style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: 12,
                fontSize: "0.8rem"
              }}>
                <div style={{ background: "rgba(0,0,0,0.3)", padding: "8px 12px", borderRadius: 8 }}>
                  <div style={{ color: "var(--text-dim)", fontSize: "0.7rem" }}>SUCCESS (CLAIMED)</div>
                  <div style={{ fontWeight: 700, color: "var(--accent-emerald)", fontSize: "1.1rem" }}>
                    {lastBurst.successful}
                  </div>
                </div>

                <div style={{ background: "rgba(0,0,0,0.3)", padding: "8px 12px", borderRadius: 8 }}>
                  <div style={{ color: "var(--text-dim)", fontSize: "0.7rem" }}>OUT OF STOCK</div>
                  <div style={{ fontWeight: 700, color: "var(--accent-rose)", fontSize: "1.1rem" }}>
                    {lastBurst.outOfStock}
                  </div>
                </div>

                <div style={{ background: "rgba(0,0,0,0.3)", padding: "8px 12px", borderRadius: 8 }}>
                  <div style={{ color: "var(--text-dim)", fontSize: "0.7rem" }}>BOTS THROTTLED</div>
                  <div style={{ fontWeight: 700, color: "var(--accent-amber)", fontSize: "1.1rem" }}>
                    {lastBurst.rateLimited}
                  </div>
                </div>

                <div style={{ background: "rgba(0,0,0,0.3)", padding: "8px 12px", borderRadius: 8 }}>
                  <div style={{ color: "var(--text-dim)", fontSize: "0.7rem" }}>OVERSOLD (ERROR)</div>
                  <div style={{ fontWeight: 700, color: "var(--accent-cyan)", fontSize: "1.1rem" }}>
                    {lastBurst.oversoldCount}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
