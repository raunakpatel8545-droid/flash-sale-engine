"use client";

import React from "react";
import {
  Shield,
  Zap,
  Database,
  Layers,
  ArrowRight,
  ExternalLink,
  Activity,
} from "lucide-react";

interface ArchitectureStripProps {
  backendMode: "DISTRIBUTED_SPRING_BOOT" | "LOCAL_SIMULATION";
  availableStock: number;
  totalStock: number;
}

export function ArchitectureStrip({
  backendMode,
  availableStock,
  totalStock,
}: ArchitectureStripProps) {
  const isLive = backendMode === "DISTRIBUTED_SPRING_BOOT";

  const stages = [
    {
      step: "01",
      title: "API Gateway :8080",
      detail: "Token Bucket • JWT • Idempotency",
      color: "#38bdf8",
      bg: "rgba(6, 182, 212, 0.1)",
      border: "rgba(6, 182, 212, 0.25)",
      icon: Shield,
    },
    {
      step: "02",
      title: "Redis Atomic Lua :8081",
      detail: `${availableStock}/${totalStock} stock • 600s TTL`,
      color: "#34d399",
      bg: "rgba(16, 185, 129, 0.1)",
      border: "rgba(16, 185, 129, 0.25)",
      icon: Zap,
    },
    {
      step: "03",
      title: "Apache Kafka KRaft",
      detail: "6 Partitions • Manual Ack • DLQ",
      color: "#a78bfa",
      bg: "rgba(139, 92, 246, 0.1)",
      border: "rgba(139, 92, 246, 0.25)",
      icon: Layers,
    },
    {
      step: "04",
      title: "Order-Saga + MySQL :8082",
      detail: "Flyway • Sweeper • Reconciliation",
      color: "#fbbf24",
      bg: "rgba(245, 158, 11, 0.1)",
      border: "rgba(245, 158, 11, 0.25)",
      icon: Database,
    },
  ];

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "18px 16px 0" }}>
      <div
        className="glass-panel"
        style={{
          padding: "14px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {/* Top bar: Pipeline title + Observability Quick Links */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Activity size={15} color={isLive ? "#10b981" : "#f59e0b"} />
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              Distributed Request Pipeline
            </span>
            <span
              className={`mono ${isLive ? "badge-neon-emerald" : "badge-neon-amber"}`}
              style={{
                fontSize: "0.68rem",
                padding: "2px 8px",
                borderRadius: 9999,
                fontWeight: 700,
              }}
            >
              {isLive ? "LIVE DOCKER CLUSTER" : "LOCAL FALLBACK"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {[
              { label: "Grafana :3001", href: "http://localhost:3001", color: "#fbbf24" },
              { label: "Zipkin Traces :9411", href: "http://localhost:9411", color: "#38bdf8" },
              { label: "Prometheus :9090", href: "http://localhost:9090", color: "#f43f5e" },
            ].map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="glass-pill"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 10px",
                  fontSize: "0.72rem",
                  fontWeight: 600,
                  color: link.color,
                  textDecoration: "none",
                }}
              >
                <span>{link.label}</span>
                <ExternalLink size={11} />
              </a>
            ))}
          </div>
        </div>

        {/* 4-Stage Topology */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
          }}
        >
          {stages.map((s, idx) => {
            const Icon = s.icon;
            return (
              <div
                key={s.step}
                style={{
                  background: s.bg,
                  border: `1px solid ${s.border}`,
                  borderRadius: 12,
                  padding: "10px 12px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      background: "rgba(0, 0, 0, 0.35)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={15} color={s.color} />
                  </div>
                  <div>
                    <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#ffffff" }}>
                      {s.title}
                    </div>
                    <div className="mono" style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>
                      {s.detail}
                    </div>
                  </div>
                </div>
                {idx < stages.length - 1 && (
                  <ArrowRight size={14} color="rgba(255,255,255,0.28)" style={{ flexShrink: 0 }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
