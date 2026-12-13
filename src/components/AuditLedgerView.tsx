"use client";

import React, { useState } from "react";
import { 
  ShieldCheck, 
  CheckCircle2, 
  Search, 
  RotateCcw,
  Sliders,
  Bot,
  UserCheck
} from "lucide-react";
import { IntegrityAudit, Transaction } from "@/lib/engine";

interface AuditLedgerViewProps {
  audit: IntegrityAudit & {
    saga?: {
      reservedOrders: number;
      confirmedOrders: number;
      expiredOrders: number;
      cancelledOrders: number;
      expectedRedisStock: number;
      actualRedisStock: number;
      drift: number;
    };
  };
  transactions: Transaction[];
  onReset: (stock?: number) => void;
  isResetting: boolean;
}

export function AuditLedgerView({
  audit,
  transactions,
  onReset,
  isResetting,
}: AuditLedgerViewProps) {
  const [filter, setFilter] = useState<"ALL" | "SUCCESS" | "OUT_OF_STOCK" | "RATE_LIMITED">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [targetStock, setTargetStock] = useState(100);

  const filteredTransactions = transactions.filter((tx) => {
    if (filter !== "ALL" && tx.status !== filter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        tx.orderId.toLowerCase().includes(q) ||
        tx.userName.toLowerCase().includes(q) ||
        (tx.ip && tx.ip.includes(q))
      );
    }
    return true;
  });

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "20px 16px" }}>
      {/* Mathematical Audit Proof Banner */}
      <div className="glass-panel" style={{
        padding: 28,
        marginBottom: 28,
        border: audit.isHealthy
          ? "1px solid rgba(16, 185, 129, 0.4)"
          : "1px solid rgba(244, 63, 94, 0.4)",
        background: audit.isHealthy
          ? "radial-gradient(ellipse at top left, rgba(16, 185, 129, 0.12) 0%, rgba(15, 23, 42, 0.8) 60%)"
          : "radial-gradient(ellipse at top left, rgba(244, 63, 94, 0.12) 0%, rgba(15, 23, 42, 0.8) 60%)"
      }}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 16
        }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{
                background: audit.isHealthy ? "rgba(16, 185, 129, 0.2)" : "rgba(244, 63, 94, 0.2)",
                padding: 10,
                borderRadius: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}>
                <ShieldCheck size={28} color={audit.isHealthy ? "#10b981" : "#f43f5e"} />
              </div>
              <div>
                <h3 style={{ fontSize: "1.35rem", fontWeight: 800 }}>
                  Mathematical Integrity &amp; Zero-Oversell Audit
                </h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginTop: 2 }}>
                  Continuous real-time verification of inventory conservation across concurrent workers.
                </p>
              </div>
            </div>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 9999,
            fontWeight: 800,
            fontSize: "0.85rem",
          }} className={audit.isHealthy ? "badge-neon-emerald" : "badge-neon-rose"}>
            <CheckCircle2 size={18} />
            <span>{audit.isHealthy ? "AUDIT PASSED: ZERO DISCREPANCY" : "AUDIT FAILED"}</span>
          </div>
        </div>

        {/* Audit Equation Breakdown */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 16,
          marginTop: 24,
          paddingTop: 20,
          borderTop: "1px solid var(--border-subtle)"
        }}>
          <div style={{ background: "rgba(0, 0, 0, 0.3)", padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", textTransform: "uppercase" }}>
              Total Initial Stock
            </div>
            <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, color: "#ffffff", marginTop: 4 }}>
              {audit.totalStock}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>
              Target inventory pool
            </div>
          </div>

          <div style={{ background: "rgba(0, 0, 0, 0.3)", padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", textTransform: "uppercase" }}>
              Units Sold (Committed)
            </div>
            <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--accent-emerald)", marginTop: 4 }}>
              {audit.soldStock}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>
              Orders successfully claimed
            </div>
          </div>

          <div style={{ background: "rgba(0, 0, 0, 0.3)", padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", textTransform: "uppercase" }}>
              Available Stock Remaining
            </div>
            <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--accent-cyan)", marginTop: 4 }}>
              {audit.availableStock}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 2 }}>
              In-memory balance
            </div>
          </div>

          <div style={{ background: "rgba(0, 0, 0, 0.3)", padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--text-dim)", textTransform: "uppercase" }}>
              Oversold Units (Race Condition)
            </div>
            <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--accent-emerald)", marginTop: 4 }}>
              {audit.oversoldCount}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--accent-emerald)", marginTop: 2 }}>
              Strictly 0 (Atomic Redis Lua / Mutex)
            </div>
          </div>
        </div>

        {audit.saga && (
          <div className="mono" style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 12,
            marginTop: 14,
            fontSize: "0.78rem"
          }}>
            <div style={{ background: "rgba(6,182,212,0.08)", padding: 10, borderRadius: 8 }}>
              RESERVED (600s Hold): <strong>{audit.saga.reservedOrders}</strong>
            </div>
            <div style={{ background: "rgba(16,185,129,0.08)", padding: 10, borderRadius: 8 }}>
              CONFIRMED (Paid): <strong>{audit.saga.confirmedOrders}</strong>
            </div>
            <div style={{ background: "rgba(245,158,11,0.08)", padding: 10, borderRadius: 8 }}>
              EXPIRED (TTL Reclaimed): <strong>{audit.saga.expiredOrders}</strong>
            </div>
            <div style={{ background: "rgba(244,63,94,0.08)", padding: 10, borderRadius: 8 }}>
              CANCELLED: <strong>{audit.saga.cancelledOrders}</strong>
            </div>
            <div style={{ background: "rgba(99,102,241,0.1)", padding: 10, borderRadius: 8 }}>
              DB-Redis Drift: <strong>{audit.saga.drift}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Engine Controls & Reset Bar */}
      <div className="glass-panel" style={{ padding: 22, marginBottom: 28 }}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sliders size={20} color="var(--accent-cyan)" />
            <div>
              <h4 style={{ fontSize: "1rem", fontWeight: 700 }}>Engine Re-Initialization</h4>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                Reset the flash drop state and configure inventory size for new stress tests.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: "0.8rem", color: "var(--text-dim)" }}>Stock:</span>
              {[50, 100, 250, 500].map((s) => (
                <button
                  key={s}
                  onClick={() => setTargetStock(s)}
                  className="glass-pill"
                  style={{
                    padding: "4px 10px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    color: targetStock === s ? "var(--accent-cyan)" : "var(--text-muted)",
                    background: targetStock === s ? "rgba(6, 182, 212, 0.2)" : "transparent",
                    borderColor: targetStock === s ? "var(--accent-cyan)" : "rgba(255, 255, 255, 0.08)"
                  }}
                >
                  {s}
                </button>
              ))}
            </div>

            <button
              onClick={() => onReset(targetStock)}
              disabled={isResetting}
              className="btn-cyber-primary"
              style={{
                padding: "8px 18px",
                fontSize: "0.85rem",
                display: "flex",
                alignItems: "center",
                gap: 8
              }}
            >
              <RotateCcw size={16} />
              Reset with {targetStock} Units
            </button>
          </div>
        </div>
      </div>

      {/* Transaction Ledger Table */}
      <div className="glass-panel" style={{ padding: 24 }}>
        {/* Table Toolbar */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 18,
          flexWrap: "wrap",
          gap: 14
        }}>
          <div>
            <h4 style={{ fontSize: "1.1rem", fontWeight: 700 }}>
              Transaction Ledger Feed ({transactions.length} recorded)
            </h4>
            <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: 2 }}>
              Real-time audit log of atomic decrement calls and bot rejections.
            </p>
          </div>

          {/* Search & Filter */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {/* Status Filter Buttons */}
            <div style={{
              display: "flex",
              gap: 4,
              background: "rgba(0, 0, 0, 0.3)",
              padding: 3,
              borderRadius: 10,
              border: "1px solid var(--border-subtle)"
            }}>
              {(["ALL", "SUCCESS", "OUT_OF_STOCK", "RATE_LIMITED"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 8,
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    border: "none",
                    background: filter === tab ? "rgba(255, 255, 255, 0.1)" : "transparent",
                    color: filter === tab ? "#ffffff" : "var(--text-muted)"
                  }}
                >
                  {tab === "ALL" ? "All" : tab === "SUCCESS" ? "Success" : tab === "OUT_OF_STOCK" ? "Sold Out" : "Rate Limited"}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div style={{ position: "relative" }}>
              <input
                type="text"
                placeholder="Search order or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: "6px 12px 6px 32px",
                  borderRadius: 10,
                  background: "rgba(0, 0, 0, 0.3)",
                  border: "1px solid var(--border-subtle)",
                  color: "#ffffff",
                  fontSize: "0.8rem",
                  outline: "none"
                }}
              />
              <Search size={14} color="var(--text-dim)" style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)"
              }} />
            </div>
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{
            width: "100%",
            borderCollapse: "collapse",
            textAlign: "left",
            fontSize: "0.82rem"
          }}>
            <thead>
              <tr style={{
                borderBottom: "1px solid var(--border-subtle)",
                color: "var(--text-dim)",
                fontSize: "0.75rem",
                textTransform: "uppercase"
              }}>
                <th style={{ padding: "10px 12px" }}>Status</th>
                <th style={{ padding: "10px 12px" }}>Order Token</th>
                <th style={{ padding: "10px 12px" }}>User / Client</th>
                <th style={{ padding: "10px 12px" }}>Type</th>
                <th style={{ padding: "10px 12px" }}>Latency</th>
                <th style={{ padding: "10px 12px" }}>Stock Balance</th>
                <th style={{ padding: "10px 12px" }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "32px 0", color: "var(--text-dim)" }}>
                    No transactions match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredTransactions.slice(0, 50).map((tx) => (
                  <tr
                    key={tx.id}
                    style={{
                      borderBottom: "1px solid rgba(255, 255, 255, 0.03)",
                      transition: "background 0.15s"
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255, 255, 255, 0.02)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    {/* Status Badge */}
                    <td style={{ padding: "10px 12px" }}>
                      <span
                        className={`mono ${
                          tx.status === "SUCCESS"
                            ? "badge-neon-emerald"
                            : tx.status === "RATE_LIMITED"
                            ? "badge-neon-amber"
                            : "badge-neon-rose"
                        }`}
                        style={{
                          padding: "3px 8px",
                          borderRadius: 6,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                        }}
                      >
                        {tx.status}
                      </span>
                    </td>

                    {/* Order Token */}
                    <td className="mono" style={{ padding: "10px 12px", color: "var(--accent-cyan)", fontWeight: 600 }}>
                      {tx.orderId}
                    </td>

                    {/* User */}
                    <td style={{ padding: "10px 12px", fontWeight: 600 }}>
                      {tx.userName}
                    </td>

                    {/* Type */}
                    <td style={{ padding: "10px 12px" }}>
                      <span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: "0.75rem",
                        color: tx.userType === "BOT" ? "var(--accent-amber)" : "var(--accent-emerald)"
                      }}>
                        {tx.userType === "BOT" ? <Bot size={13} /> : <UserCheck size={13} />}
                        {tx.userType}
                      </span>
                    </td>

                    {/* Latency */}
                    <td className="mono" style={{ padding: "10px 12px", color: "var(--text-muted)" }}>
                      {tx.latencyMs}ms
                    </td>

                    {/* Balance */}
                    <td className="mono" style={{ padding: "10px 12px", fontWeight: 700, color: tx.remainingStock > 0 ? "var(--accent-emerald)" : "var(--accent-rose)" }}>
                      {tx.remainingStock} left
                    </td>

                    {/* Timestamp */}
                    <td style={{ padding: "10px 12px", color: "var(--text-dim)", fontSize: "0.75rem" }}>
                      {new Date(tx.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
