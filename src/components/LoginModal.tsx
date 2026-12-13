"use client";

import React, { useState } from "react";
import { Lock, ShieldCheck, User, X, KeyRound, LogOut, Sparkles } from "lucide-react";

export interface AuthSession {
  userId: string;
  accessToken: string;
  source: string;
  expiresInSeconds: number;
}

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: AuthSession | null;
  onLoginSuccess: (session: AuthSession) => void;
  onLogout: () => void;
}

const QUICK_USERS = [
  "Aarav Sharma",
  "Priya Patel",
  "Kabir Sen",
  "Ananya Verma",
];

export function LoginModal({
  isOpen,
  onClose,
  session,
  onLoginSuccess,
  onLogout,
}: LoginModalProps) {
  const [userIdInput, setUserIdInput] = useState("Aarav Sharma");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const performLogin = async (targetUser: string) => {
    const trimmed = targetUser.trim();
    if (!trimmed) {
      setError("Please enter a user name or email.");
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || "Failed to authenticate.");
        return;
      }
      onLoginSuccess({
        userId: data.userId,
        accessToken: data.accessToken,
        source: data.source || "LOCAL_FALLBACK",
        expiresInSeconds: data.expiresInSeconds || 3600,
      });
      onClose();
    } catch {
      setError("Network error while issuing JWT.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLogin(userIdInput);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(3, 6, 15, 0.78)",
        backdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: "100%",
          maxWidth: 460,
          padding: 28,
          border: "1px solid rgba(56, 189, 248, 0.35)",
          position: "relative",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          style={{
            position: "absolute",
            top: 18,
            right: 18,
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 10,
            width: 34,
            height: 34,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
            cursor: "pointer",
          }}
        >
          <X size={16} />
        </button>

        {/* Title */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: "linear-gradient(135deg, #06b6d4, #6366f1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 20px rgba(6, 182, 212, 0.35)",
            }}
          >
            <KeyRound size={20} color="#ffffff" />
          </div>
          <div>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 800 }}>
              Buyer Sign-In (HS256 JWT)
            </h2>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              Anti-spoofing edge authentication via Spring Cloud Gateway
            </p>
          </div>
        </div>

        {/* Active Session Banner */}
        {session && (
          <div
            style={{
              background: "rgba(16, 185, 129, 0.1)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              borderRadius: 12,
              padding: 14,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <ShieldCheck size={18} color="#34d399" />
                <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#34d399" }}>
                  Signed in as {session.userId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="btn-cyber-outline"
                style={{
                  padding: "5px 10px",
                  fontSize: "0.72rem",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  color: "#fb7185",
                  borderColor: "rgba(244, 63, 94, 0.35)",
                }}
              >
                <LogOut size={12} />
                Sign Out
              </button>
            </div>
            <div
              className="mono"
              style={{
                marginTop: 8,
                fontSize: "0.7rem",
                color: "var(--text-muted)",
                background: "rgba(0, 0, 0, 0.4)",
                padding: "6px 8px",
                borderRadius: 6,
                wordBreak: "break-all",
              }}
            >
              Bearer {session.accessToken.slice(0, 44)}...
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit}>
          <label
            style={{
              display: "block",
              fontSize: "0.78rem",
              fontWeight: 600,
              color: "var(--text-muted)",
              marginBottom: 6,
            }}
          >
            Buyer Name or Email (bound to JWT <code className="mono">sub</code> claim)
          </label>
          <div style={{ position: "relative", marginBottom: 14 }}>
            <input
              type="text"
              value={userIdInput}
              onChange={(e) => setUserIdInput(e.target.value)}
              placeholder="e.g. rahul@example.com or Aarav Sharma"
              disabled={isLoading}
              style={{
                width: "100%",
                padding: "12px 14px 12px 38px",
                borderRadius: 12,
                background: "rgba(0, 0, 0, 0.38)",
                border: "1px solid var(--border-subtle)",
                color: "#ffffff",
                fontSize: "0.9rem",
                outline: "none",
              }}
            />
            <User
              size={16}
              color="var(--text-dim)"
              style={{
                position: "absolute",
                left: 13,
                top: "50%",
                transform: "translateY(-50%)",
              }}
            />
          </div>

          {error && (
            <div
              style={{
                fontSize: "0.78rem",
                color: "#fb7185",
                marginBottom: 12,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="btn-cyber-primary"
            style={{
              width: "100%",
              padding: "12px 18px",
              fontSize: "0.92rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Lock size={16} />
            {isLoading ? "Issuing Signed JWT..." : "Sign In & Issue JWT Token"}
          </button>
        </form>

        {/* 1-Click Quick Demo Personas */}
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
          <div
            style={{
              fontSize: "0.72rem",
              color: "var(--text-dim)",
              fontWeight: 700,
              textTransform: "uppercase",
              marginBottom: 8,
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Sparkles size={12} color="var(--accent-cyan)" />
            1-Click Demo Buyer Personas
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {QUICK_USERS.map((name) => (
              <button
                key={name}
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setUserIdInput(name);
                  void performLogin(name);
                }}
                className="glass-pill"
                style={{
                  padding: "6px 12px",
                  fontSize: "0.76rem",
                  fontWeight: 600,
                  color: "#e2e8f0",
                  cursor: "pointer",
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
