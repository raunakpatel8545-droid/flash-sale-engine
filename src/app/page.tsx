"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Header } from "@/components/Header";
import { ArchitectureStrip } from "@/components/ArchitectureStrip";
import { StorefrontView } from "@/components/StorefrontView";
import { StressTestView } from "@/components/StressTestView";
import { AuditLedgerView } from "@/components/AuditLedgerView";
import { LoginModal, AuthSession } from "@/components/LoginModal";
import { Product, EngineMetrics, IntegrityAudit, Transaction } from "@/lib/engine";
import { Shield, Zap, Database, Server } from "lucide-react";

export default function Home() {
  const [activeTab, setActiveTab] = useState<"storefront" | "simulator" | "audit">("storefront");
  const [product, setProduct] = useState<Product | null>(null);
  const [metrics, setMetrics] = useState<EngineMetrics | null>(null);
  const [audit, setAudit] = useState<IntegrityAudit | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [backendMode, setBackendMode] = useState<"DISTRIBUTED_SPRING_BOOT" | "LOCAL_SIMULATION">("LOCAL_SIMULATION");
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);

  // Fetch state from server
  const fetchState = useCallback(async () => {
    try {
      const res = await fetch("/api/sale/state");
      if (res.ok) {
        const data = await res.json();
        setProduct(data.product);
        setMetrics(data.metrics);
        setAudit(data.audit);
        setTransactions(data.transactions || []);
        if (data.backendMode) setBackendMode(data.backendMode);
      }
    } catch (err) {
      console.error("Failed to fetch state:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Periodic polling every 2 seconds
  useEffect(() => {
    const initial = setTimeout(() => {
      void fetchState();
    }, 0);
    const interval = setInterval(() => {
      void fetchState();
    }, 2000);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [fetchState]);

  // Handle engine reset
  const handleReset = async (stock = 100) => {
    if (isResetting) return;
    setIsResetting(true);
    try {
      const res = await fetch("/api/sale/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stock }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.state) {
          setProduct(data.state.product);
          setMetrics(data.state.metrics);
          setAudit(data.state.audit);
          setTransactions(data.state.transactions || []);
        }
      }
    } catch (err) {
      console.error("Failed to reset engine:", err);
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Top Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        product={product}
        metrics={metrics}
        audit={audit}
        backendMode={backendMode}
        session={authSession}
        onOpenLogin={() => setIsLoginOpen(true)}
        onReset={() => handleReset(100)}
        isResetting={isResetting}
      />

      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        session={authSession}
        onLoginSuccess={(s) => setAuthSession(s)}
        onLogout={() => setAuthSession(null)}
      />

      {product && (
        <ArchitectureStrip
          backendMode={backendMode}
          availableStock={product.availableStock}
          totalStock={product.totalStock}
        />
      )}

      {/* Main Content Area */}
      <main style={{ flex: 1, padding: "20px 0 40px" }}>
        {isLoading || !product || !metrics || !audit ? (
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "50vh",
            gap: 16
          }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              border: "3px solid rgba(6, 182, 212, 0.2)",
              borderTopColor: "var(--accent-cyan)",
              animation: "spin 0.8s infinite linear"
            }} />
            <div style={{ fontSize: "0.95rem", color: "var(--text-muted)", fontWeight: 600 }}>
              Connecting to High-Concurrency Engine...
            </div>
          </div>
        ) : (
          <>
            {activeTab === "storefront" && (
              <StorefrontView
                product={product}
                metrics={metrics}
                recentTransactions={transactions}
                session={authSession}
                onOpenLogin={() => setIsLoginOpen(true)}
                onPurchaseSuccess={fetchState}
              />
            )}

            {activeTab === "simulator" && (
              <StressTestView
                product={product}
                metrics={metrics}
                onSimulationComplete={fetchState}
              />
            )}

            {activeTab === "audit" && (
              <AuditLedgerView
                audit={audit}
                transactions={transactions}
                onReset={handleReset}
                isResetting={isResetting}
              />
            )}
          </>
        )}
      </main>

      {/* Architecture Footer */}
      <footer style={{
        borderTop: "1px solid var(--border-subtle)",
        background: "rgba(5, 8, 15, 0.9)",
        padding: "32px 24px",
        marginTop: "auto"
      }}>
        <div style={{
          maxWidth: 1200,
          margin: "0 auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 20
        }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Zap size={18} color="var(--accent-cyan)" />
              <span style={{ fontWeight: 800, fontSize: "0.95rem" }}>
                FLASH SALE CONCURRENCY ENGINE
              </span>
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: 4 }}>
              Java 21 • Spring Boot • Apache Kafka (DLQ) • Redis Lua • MySQL • Prometheus &amp; Grafana
            </p>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 24,
            fontSize: "0.8rem",
            color: "var(--text-muted)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Server size={14} color="var(--accent-emerald)" />
              <span>Redis Atomic Lua + 600s Hold</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Database size={14} color="var(--accent-cyan)" />
              <span>Kafka + MySQL Saga</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Shield size={14} color="var(--accent-purple)" />
              <span>Token Bucket + Idempotency</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
