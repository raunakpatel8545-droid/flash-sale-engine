"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { 
  Zap, 
  ShieldCheck, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  User, 
  Sparkles, 
  TrendingDown, 
  ArrowRight,
  Flame,
  Lock
} from "lucide-react";
import { Product, Transaction, EngineMetrics } from "@/lib/engine";
import type { AuthSession } from "@/components/LoginModal";

interface StorefrontViewProps {
  product: Product;
  metrics: EngineMetrics;
  recentTransactions: Transaction[];
  session: AuthSession | null;
  onOpenLogin: () => void;
  onPurchaseSuccess: () => void;
}

const sampleNames = [
  "Aarav Sharma", "Priya Patel", "Rohan Mehta", "Vikram Malhotra", 
  "Ananya Verma", "Kabir Sen", "Sneha Reddy", "Arjun Nair", "Tanvi Joshi"
];

export function StorefrontView({
  product,
  metrics,
  recentTransactions,
  session,
  onOpenLogin,
  onPurchaseSuccess,
}: StorefrontViewProps) {
  const [userName, setUserName] = useState("Aarav Sharma");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sagaActionBusy, setSagaActionBusy] = useState(false);
  const [sagaStatusNote, setSagaStatusNote] = useState<string | null>(null);
  const [lastIdempotencyKey, setLastIdempotencyKey] = useState<string | null>(null);
  const [lastUserName, setLastUserName] = useState<string>("Aarav Sharma");
  const [lastResult, setLastResult] = useState<{
    success: boolean;
    status: string;
    message: string;
    idempotencyKey?: string;
    idempotencyReplay?: boolean;
    transaction?: Transaction;
  } | null>(null);

  // Live countdown state
  const [timeLeft, setTimeLeft] = useState({ hours: 1, minutes: 24, seconds: 39, ms: 80 });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.ms > 10) {
          return { ...prev, ms: prev.ms - 10 };
        }
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1, ms: 90 };
        }
        if (prev.minutes > 0) {
          return { ...prev, minutes: prev.minutes - 1, seconds: 59, ms: 90 };
        }
        return { hours: 0, minutes: 0, seconds: 0, ms: 0 };
      });
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const stockPercentage = Math.max(0, Math.min(100, (product.availableStock / product.totalStock) * 100));
  const isSoldOut = product.availableStock <= 0;

  const handleRandomizeName = () => {
    const random = sampleNames[Math.floor(Math.random() * sampleNames.length)];
    setUserName(random);
  };

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isSoldOut) return;

    setIsSubmitting(true);
    setLastResult(null);
    setSagaStatusNote(null);

    const idempotencyKey = `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const activeName = session?.userId || userName || "Anonymous Shopper";
    setLastIdempotencyKey(idempotencyKey);
    setLastUserName(activeName);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey,
      };
      if (session?.accessToken) {
        headers["Authorization"] = `Bearer ${session.accessToken}`;
      }

      const res = await fetch("/api/sale/purchase", {
        method: "POST",
        headers,
        body: JSON.stringify({
          userId: activeName,
          userName: activeName,
          userType: "HUMAN",
          idempotencyKey,
        }),
      });

      const data = await res.json();
      setLastResult(data);
      onPurchaseSuccess();
    } catch {
      setLastResult({
        success: false,
        status: "ERROR",
        message: "Network or server connection failed.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleIdempotencyReplay = async () => {
    if (!lastIdempotencyKey || sagaActionBusy) return;
    setSagaActionBusy(true);
    try {
      const res = await fetch("/api/sale/purchase", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": lastIdempotencyKey,
        },
        body: JSON.stringify({
          userId: lastUserName,
          userName: lastUserName,
          userType: "HUMAN",
          idempotencyKey: lastIdempotencyKey,
        }),
      });
      const data = await res.json();
      setLastResult(data);
      setSagaStatusNote(
        data.idempotencyReplay
          ? `Idempotency Replay Verified! Same Order ID returned without deducting extra stock.`
          : `Retry returned ${data.status} (1-unit-per-user / duplicate guard active).`
      );
      onPurchaseSuccess();
    } catch {
      setSagaStatusNote("Idempotency replay test failed.");
    } finally {
      setSagaActionBusy(false);
    }
  };

  const handleSagaAction = async (orderId: string, action: "confirm" | "cancel") => {
    if (sagaActionBusy) return;
    setSagaActionBusy(true);
    try {
      const res = await fetch(`/api/sale/orders/${encodeURIComponent(orderId)}/${action}`, {
        method: "POST",
      });
      const data = await res.json();
      setSagaStatusNote(data.message || (action === "confirm" ? "Order CONFIRMED" : "Saga rollback COMPENSATED (+1 stock)"));
      onPurchaseSuccess();
    } catch {
      setSagaStatusNote("Saga action failed.");
    } finally {
      setSagaActionBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "20px 16px" }}>
      {/* Sale Banner Alert */}
      <div
        className="glass-panel"
        style={{
          background: "linear-gradient(95deg, rgba(244, 63, 94, 0.16) 0%, rgba(99, 102, 241, 0.16) 55%, rgba(6, 182, 212, 0.12) 100%)",
          border: "1px solid rgba(244, 63, 94, 0.35)",
          borderRadius: 18,
          padding: "14px 22px",
          marginBottom: 26,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{
            background: "linear-gradient(135deg, rgba(244, 63, 94, 0.3), rgba(249, 115, 22, 0.2))",
            border: "1px solid rgba(251, 113, 133, 0.4)",
            borderRadius: 12,
            padding: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}>
            <Flame size={20} color="#fb7185" />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: "0.98rem", color: "#ffffff", letterSpacing: "-0.01em" }}>
              LIMITED MIDNIGHT FLASH SALE DROP
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
              Atomic Redis Lua reservation active • 600s payment hold • Strict 1 unit per buyer
            </div>
          </div>
        </div>

        {/* Segmented Countdown Timer Display */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={15} color="var(--accent-cyan)" />
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, letterSpacing: "0.06em" }}>
            ENDS IN
          </span>
          {[
            { val: String(timeLeft.hours).padStart(2, "0"), label: "HR" },
            { val: String(timeLeft.minutes).padStart(2, "0"), label: "MIN" },
            { val: String(timeLeft.seconds).padStart(2, "0"), label: "SEC" },
            { val: String(timeLeft.ms).padStart(2, "0"), label: "MS", dim: true },
          ].map((slot) => (
            <div
              key={slot.label}
              className="mono"
              style={{
                background: "rgba(5, 8, 17, 0.72)",
                border: "1px solid rgba(6, 182, 212, 0.28)",
                borderRadius: 10,
                padding: "5px 10px",
                textAlign: "center",
                minWidth: 46,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: "0.95rem", color: slot.dim ? "#38bdf8" : "#ffffff" }}>
                {slot.val}
              </div>
              <div style={{ fontSize: "0.56rem", color: "var(--text-dim)", fontWeight: 700 }}>{slot.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Flash Deal Card Layout */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
        gap: 32,
        alignItems: "start"
      }}>
        {/* Left Column: Product Showcase & Visuals */}
        <div className="glass-panel" style={{ padding: 24, position: "relative", overflow: "hidden" }}>
          {/* Discount Badge */}
          <div style={{
            position: "absolute",
            top: 24,
            left: 24,
            zIndex: 10,
            background: "linear-gradient(135deg, #f43f5e, #e11d48)",
            color: "#ffffff",
            padding: "6px 14px",
            borderRadius: 9999,
            fontWeight: 800,
            fontSize: "0.85rem",
            boxShadow: "0 4px 15px rgba(244, 63, 94, 0.5)",
            display: "flex",
            alignItems: "center",
            gap: 6
          }}>
            <Sparkles size={14} />
            {product.discountPercentage}% OFF FLASH DROP
          </div>

          {/* Product Image */}
          <div style={{
            borderRadius: 16,
            overflow: "hidden",
            background: "#030712",
            position: "relative",
            aspectRatio: "1 / 1",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1px solid rgba(255, 255, 255, 0.05)",
          }}>
            <Image
              src={product.image}
              alt={product.title}
              width={600}
              height={600}
              priority
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transition: "transform 0.5s ease",
              }}
            />
          </div>

          {/* Product Highlights */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 12,
            marginTop: 20
          }}>
            <div style={{
              background: "rgba(255, 255, 255, 0.03)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 12,
              padding: "10px 12px",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", textTransform: "uppercase" }}>Display</div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, marginTop: 2 }}>120Hz Ultra-OLED</div>
            </div>
            <div style={{
              background: "rgba(255, 255, 255, 0.03)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 12,
              padding: "10px 12px",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", textTransform: "uppercase" }}>Processor</div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, marginTop: 2 }}>Quantum Titan X</div>
            </div>
            <div style={{
              background: "rgba(255, 255, 255, 0.03)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 12,
              padding: "10px 12px",
              textAlign: "center"
            }}>
              <div style={{ fontSize: "0.7rem", color: "var(--text-dim)", textTransform: "uppercase" }}>Material</div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, marginTop: 2 }}>Holo-Titanium</div>
            </div>
          </div>
        </div>

        {/* Right Column: Flash Sale Mechanics & Instant Purchase */}
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Header & Pricing */}
          <div className="glass-panel" style={{ padding: 28 }}>
            <div style={{ fontSize: "0.85rem", color: "var(--accent-cyan)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}>
              Limited Official Release
            </div>
            <h2 style={{ fontSize: "1.85rem", fontWeight: 800, marginTop: 6, letterSpacing: "-0.02em" }}>
              {product.title}
            </h2>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginTop: 6 }}>
              {product.subtitle}
            </p>

            {/* Price section */}
            <div style={{
              display: "flex",
              alignItems: "baseline",
              gap: 16,
              marginTop: 20,
              paddingTop: 16,
              borderTop: "1px solid var(--border-subtle)"
            }}>
              <div style={{ fontSize: "2.4rem", fontWeight: 900, color: "#ffffff" }}>
                ₹{product.salePrice.toLocaleString()}
              </div>
              <div style={{
                fontSize: "1.2rem",
                color: "var(--text-dim)",
                textDecoration: "line-through"
              }}>
                ₹{product.originalPrice.toLocaleString()}
              </div>
              <div style={{
                fontSize: "0.8rem",
                padding: "4px 10px",
                borderRadius: 9999,
                fontWeight: 700,
                background: "rgba(16, 185, 129, 0.15)",
                color: "var(--accent-emerald)",
                border: "1px solid rgba(16, 185, 129, 0.3)"
              }}>
                SAVE ₹{(product.originalPrice - product.salePrice).toLocaleString()}
              </div>
            </div>

            {/* Live Stock Depletion Meter */}
            <div style={{ marginTop: 24 }}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.85rem", fontWeight: 600 }}>
                  <TrendingDown size={16} color={isSoldOut ? "var(--accent-rose)" : "var(--accent-amber)"} />
                  <span>Inventory Remaining</span>
                </div>
                <div className="mono" style={{
                  fontSize: "0.9rem",
                  fontWeight: 700,
                  color: isSoldOut ? "var(--accent-rose)" : (stockPercentage < 25 ? "var(--accent-amber)" : "var(--accent-emerald)")
                }}>
                  {product.availableStock} / {product.totalStock} units
                </div>
              </div>

              {/* Progress bar */}
              <div style={{
                height: 12,
                borderRadius: 6,
                background: "rgba(255, 255, 255, 0.08)",
                overflow: "hidden",
                position: "relative"
              }}>
                <div
                  className="shimmer-bar"
                  style={{
                    height: "100%",
                    width: `${stockPercentage}%`,
                    background: isSoldOut
                      ? "#f43f5e"
                      : stockPercentage < 25
                      ? "linear-gradient(90deg, #f59e0b, #ef4444)"
                      : "linear-gradient(90deg, #10b981, #06b6d4)",
                    transition: "width 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                />
              </div>

              <div style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.75rem",
                color: "var(--text-dim)",
                marginTop: 6
              }}>
                <span>{product.soldStock} units claimed</span>
                <span>{isSoldOut ? "100% SOLD OUT" : `${Math.round(stockPercentage)}% In Stock`}</span>
              </div>
            </div>

            {/* Interactive Buy Form */}
            <form onSubmit={handlePurchase} style={{ marginTop: 28 }}>
              <div style={{ marginBottom: 16 }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 6
                }}>
                  <label style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                    {session ? "Authenticated JWT Buyer" : "Buyer Name (or Sign In with JWT)"}
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#a5b4fc",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {session ? "Switch JWT User" : "🔐 Sign In (JWT)"}
                    </button>
                    {!session && (
                      <button
                        type="button"
                        onClick={handleRandomizeName}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--accent-cyan)",
                          fontSize: "0.75rem",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 4
                        }}
                      >
                        🎲 Random Name
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ position: "relative" }}>
                  <input
                    type="text"
                    value={session ? session.userId : userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Enter your name"
                    disabled={Boolean(session) || isSoldOut || isSubmitting}
                    style={{
                      width: "100%",
                      padding: "12px 14px 12px 40px",
                      borderRadius: 12,
                      background: session ? "rgba(6, 182, 212, 0.08)" : "rgba(0, 0, 0, 0.3)",
                      border: session ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid var(--border-subtle)",
                      color: "#ffffff",
                      fontSize: "0.95rem",
                      outline: "none"
                    }}
                  />
                  <User size={18} color={session ? "#38bdf8" : "var(--text-dim)"} style={{
                    position: "absolute",
                    left: 14,
                    top: "50%",
                    transform: "translateY(-50%)"
                  }} />
                </div>
              </div>

              {/* Buy Button */}
              <button
                type="submit"
                disabled={isSoldOut || isSubmitting}
                className="btn-cyber-primary"
                style={{
                  width: "100%",
                  padding: "16px 24px",
                  fontSize: "1.05rem",
                  letterSpacing: "0.02em",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10
                }}
              >
                {isSoldOut ? (
                  <>
                    <Lock size={18} />
                    SOLD OUT — ZERO STOCK REMAINING
                  </>
                ) : isSubmitting ? (
                  <>
                    <Zap size={18} style={{ animation: "pulse-glow 0.6s infinite" }} />
                    ACQUIRING ATOMIC LOCK...
                  </>
                ) : (
                  <>
                    <Zap size={20} fill="#ffffff" />
                    CLAIM FLASH DEAL NOW
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {/* Architecture Guarantees */}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              marginTop: 20,
              paddingTop: 16,
              borderTop: "1px solid var(--border-subtle)",
              fontSize: "0.75rem",
              color: "var(--text-dim)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <ShieldCheck size={14} color="var(--accent-emerald)" />
                <span>Zero Overselling Guarantee</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <Zap size={14} color="var(--accent-cyan)" />
                <span>~1.2ms Critical Section</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <Lock size={14} color="var(--accent-purple)" />
                <span>Serialized Mutex Lock</span>
              </div>
            </div>
          </div>

          {/* Transaction Result Modal / Alert */}
          {lastResult && (
            <div className="glass-panel" style={{
              padding: 20,
              border: lastResult.success
                ? "1px solid rgba(16, 185, 129, 0.4)"
                : "1px solid rgba(244, 63, 94, 0.4)",
              background: lastResult.success
                ? "rgba(16, 185, 129, 0.08)"
                : "rgba(244, 63, 94, 0.08)",
            }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                {lastResult.success ? (
                  <CheckCircle2 size={24} color="#10b981" style={{ flexShrink: 0, marginTop: 2 }} />
                ) : lastResult.status === "RATE_LIMITED" ? (
                  <AlertTriangle size={24} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <XCircle size={24} color="#f43f5e" style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <div style={{ flex: 1 }}>
                  <div style={{
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    color: lastResult.success ? "var(--accent-emerald)" : "#f43f5e"
                  }}>
                    {lastResult.success
                      ? "🎉 Purchase Reserved (202 Accepted)!"
                      : lastResult.status === "ALREADY_PURCHASED"
                      ? "Limit Reached: ALREADY_PURCHASED (1 Unit Per User)"
                      : `Failed: ${lastResult.status}`}
                  </div>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: 4 }}>
                    {lastResult.message}
                  </p>

                  {lastResult.transaction && (
                    <>
                      <div className="mono" style={{
                        marginTop: 12,
                        padding: "10px 12px",
                        background: "rgba(0, 0, 0, 0.4)",
                        borderRadius: 8,
                        fontSize: "0.75rem",
                        display: "grid",
                        gridTemplateColumns: "repeat(2, 1fr)",
                        gap: 8,
                        color: "var(--text-muted)"
                      }}>
                        <div>Order: <span style={{ color: "#ffffff" }}>{lastResult.transaction.orderId}</span></div>
                        <div>Latency: <span style={{ color: "var(--accent-cyan)" }}>{lastResult.transaction.latencyMs}ms</span></div>
                        <div>User: <span style={{ color: "#ffffff" }}>{lastResult.transaction.userName}</span></div>
                        <div>Remaining Stock: <span style={{ color: "var(--accent-emerald)" }}>{lastResult.transaction.remainingStock}</span></div>
                        {lastResult.idempotencyKey && (
                          <div style={{ gridColumn: "1 / -1" }}>
                            X-Idempotency-Key: <span style={{ color: "var(--accent-indigo)" }}>{lastResult.idempotencyKey}</span>
                          </div>
                        )}
                      </div>

                      {lastResult.success && (
                        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
                          <button
                            type="button"
                            disabled={sagaActionBusy}
                            onClick={() => handleSagaAction(lastResult.transaction!.orderId, "confirm")}
                            className="btn-cyber-primary"
                            style={{ padding: "8px 13px", fontSize: "0.76rem" }}
                          >
                            Confirm Payment (CONFIRMED)
                          </button>
                          <button
                            type="button"
                            disabled={sagaActionBusy}
                            onClick={() => handleSagaAction(lastResult.transaction!.orderId, "cancel")}
                            className="btn-cyber-outline"
                            style={{ padding: "8px 13px", fontSize: "0.76rem", borderColor: "rgba(244, 63, 94, 0.4)", color: "#fb7185" }}
                          >
                            Cancel / Saga Rollback (+1)
                          </button>
                          <button
                            type="button"
                            disabled={sagaActionBusy}
                            onClick={handleIdempotencyReplay}
                            className="btn-cyber-outline"
                            style={{ padding: "8px 13px", fontSize: "0.76rem", borderColor: "rgba(99, 102, 241, 0.45)", color: "#a5b4fc" }}
                          >
                            Test Idempotency Replay
                          </button>
                          {sagaStatusNote && (
                            <span style={{ fontSize: "0.76rem", color: "var(--accent-cyan)", fontWeight: 600, width: "100%", marginTop: 4 }}>
                              {sagaStatusNote}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Live Recent Transactions Ticker */}
          <div className="glass-panel" style={{ padding: 18 }}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12
            }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
                Live Stream of Recent Orders
              </div>
              <div className="mono" style={{ fontSize: "0.75rem", color: "var(--accent-cyan)" }}>
                TPS: {metrics.currentTps || 0} req/s
              </div>
            </div>

            {recentTransactions.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "var(--text-dim)", textAlign: "center", padding: "14px 0" }}>
                No purchases yet. Click &quot;Claim Flash Deal Now&quot; to test.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 180, overflowY: "auto" }}>
                {recentTransactions.slice(0, 5).map((tx) => (
                  <div
                    key={tx.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      borderRadius: 8,
                      background: "rgba(255, 255, 255, 0.02)",
                      border: "1px solid rgba(255, 255, 255, 0.04)",
                      fontSize: "0.8rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        className={`mono ${
                          tx.status === "SUCCESS"
                            ? "badge-neon-emerald"
                            : tx.status === "RATE_LIMITED"
                            ? "badge-neon-amber"
                            : "badge-neon-rose"
                        }`}
                        style={{
                          padding: "2px 6px",
                          borderRadius: 4,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                        }}
                      >
                        {tx.status}
                      </span>
                      <span style={{ fontWeight: 600 }}>{tx.userName}</span>
                      <span style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
                        ({tx.userType})
                      </span>
                    </div>

                    <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-dim)" }}>
                      {tx.latencyMs}ms
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
