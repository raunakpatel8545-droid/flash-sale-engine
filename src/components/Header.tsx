"use client";

import React from "react";
import { Zap, ShieldCheck, Cpu, RefreshCw, Lock, User } from "lucide-react";
import { EngineMetrics, Product, IntegrityAudit } from "@/lib/engine";
import type { AuthSession } from "@/components/LoginModal";

interface HeaderProps {
  activeTab: "storefront" | "simulator" | "audit";
  setActiveTab: (tab: "storefront" | "simulator" | "audit") => void;
  product: Product | null;
  metrics: EngineMetrics | null;
  audit: IntegrityAudit | null;
  backendMode: "DISTRIBUTED_SPRING_BOOT" | "LOCAL_SIMULATION";
  session: AuthSession | null;
  onOpenLogin: () => void;
  onReset: () => void;
  isResetting: boolean;
}

export function Header({
  activeTab,
  setActiveTab,
  product,
  metrics,
  audit,
  backendMode,
  session,
  onOpenLogin,
  onReset,
  isResetting,
}: HeaderProps) {
  const isHealthy = audit?.isHealthy ?? true;
  const isSoldOut = product ? product.availableStock <= 0 : false;
  const isLiveCluster = backendMode === "DISTRIBUTED_SPRING_BOOT";

  return (
    <header
      style={{
        borderBottom: "1px solid var(--border-subtle)",
        background: "rgba(5, 8, 17, 0.85)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        position: "sticky",
        top: 0,
        zIndex: 50,
        padding: "14px 24px",
        boxShadow: "0 10px 30px -10px rgba(0, 0, 0, 0.6)",
      }}
    >
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        {/* Brand & Live Indicator */}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 13,
              background: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 50%, #6366f1 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 24px rgba(6, 182, 212, 0.45)",
              border: "1px solid rgba(255, 255, 255, 0.2)",
            }}
          >
            <Zap size={22} color="#ffffff" fill="#ffffff" />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ fontSize: "1.28rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
                FLASH<span className="gradient-text-cyber">SALE</span> ENGINE
              </h1>
              <span
                style={{
                  fontSize: "0.68rem",
                  padding: "3px 9px",
                  borderRadius: 9999,
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
                className={isSoldOut ? "badge-neon-rose" : "badge-neon-emerald"}
              >
                {!isSoldOut && <span className="live-dot" />}
                {isSoldOut ? "Sold Out" : "Live Drop"}
              </span>
            </div>
            <p style={{ fontSize: "0.78rem", color: "var(--text-dim)", marginTop: 2 }}>
              Java 21 • Spring Boot • Kafka • Redis Lua • MySQL •{" "}
              <span
                style={{
                  color: isLiveCluster ? "var(--accent-emerald)" : "var(--accent-amber)",
                  fontWeight: 700,
                }}
              >
                {isLiveCluster ? "Cluster LIVE" : "Local Fallback"}
              </span>
            </p>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            background: "rgba(255, 255, 255, 0.04)",
            padding: 5,
            borderRadius: 14,
            border: "1px solid var(--border-subtle)",
          }}
        >
          <button
            onClick={() => setActiveTab("storefront")}
            style={{
              padding: "8px 16px",
              borderRadius: 10,
              fontSize: "0.84rem",
              fontWeight: 600,
              cursor: "pointer",
              border: "none",
              display: "flex",
              alignItems: "center",
              gap: 8,
              transition: "all 0.2s",
              background:
                activeTab === "storefront"
                  ? "linear-gradient(135deg, rgba(6, 182, 212, 0.25), rgba(59, 130, 246, 0.2))"
                  : "transparent",
              color: activeTab === "storefront" ? "#38bdf8" : "var(--text-muted)",
              boxShadow:
                activeTab === "storefront" ? "inset 0 0 0 1px rgba(56, 189, 248, 0.35)" : "none",
            }}
          >
            <Zap size={15} />
            Storefront
          </button>

          <button
            onClick={() => setActiveTab("simulator")}
            style={{
              padding: "8px 16px",
              borderRadius: 10,
              fontSize: "0.84rem",
              fontWeight: 600,
              cursor: "pointer",
              border: "none",
              display: "flex",
              alignItems: "center",
              gap: 8,
              transition: "all 0.2s",
              background:
                activeTab === "simulator"
                  ? "linear-gradient(135deg, rgba(99, 102, 241, 0.28), rgba(168, 85, 247, 0.2))"
                  : "transparent",
              color: activeTab === "simulator" ? "#a5b4fc" : "var(--text-muted)",
              boxShadow:
                activeTab === "simulator" ? "inset 0 0 0 1px rgba(129, 140, 248, 0.4)" : "none",
            }}
          >
            <Cpu size={15} />
            1,000 Req Simulator
          </button>

          <button
            onClick={() => setActiveTab("audit")}
            style={{
              padding: "8px 16px",
              borderRadius: 10,
              fontSize: "0.84rem",
              fontWeight: 600,
              cursor: "pointer",
              border: "none",
              display: "flex",
              alignItems: "center",
              gap: 8,
              transition: "all 0.2s",
              background:
                activeTab === "audit"
                  ? "linear-gradient(135deg, rgba(16, 185, 129, 0.25), rgba(6, 182, 212, 0.18))"
                  : "transparent",
              color: activeTab === "audit" ? "#34d399" : "var(--text-muted)",
              boxShadow:
                activeTab === "audit" ? "inset 0 0 0 1px rgba(52, 211, 153, 0.35)" : "none",
            }}
          >
            <ShieldCheck size={15} />
            Audit &amp; Ledger
          </button>
        </nav>

        {/* Status pill & Reset button */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              padding: "7px 13px",
              borderRadius: 9999,
              fontSize: "0.78rem",
              fontWeight: 700,
            }}
            className={isHealthy ? "badge-neon-emerald" : "badge-neon-rose"}
          >
            <ShieldCheck size={14} />
            <span>Oversell: {metrics?.oversoldCount ?? 0}</span>
          </div>

          <button
            onClick={onOpenLogin}
            title={session ? "Manage JWT Buyer Session" : "Sign In with HS256 JWT"}
            className="btn-cyber-outline"
            style={{
              padding: "8px 13px",
              fontSize: "0.78rem",
              display: "flex",
              alignItems: "center",
              gap: 6,
              borderColor: session ? "rgba(56, 189, 248, 0.45)" : undefined,
              color: session ? "#38bdf8" : undefined,
            }}
          >
            {session ? <Lock size={13} /> : <User size={13} />}
            <span>{session ? session.userId : "Sign In (JWT)"}</span>
          </button>

          <button
            onClick={onReset}
            disabled={isResetting}
            title="Re-warm Redis Stock & Reset Sale"
            className="btn-cyber-outline"
            style={{
              padding: "8px 14px",
              fontSize: "0.8rem",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <RefreshCw
              size={14}
              style={{ animation: isResetting ? "spin 1s infinite linear" : "none" }}
            />
            {isResetting ? "Warming..." : "Reset Sale"}
          </button>
        </div>
      </div>
    </header>
  );
}
