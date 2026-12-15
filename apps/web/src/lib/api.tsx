"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { RescueNetClient } from "@rescuenet/api-client";
import type { RealtimeEventEnvelope, UserProfile } from "@rescuenet/shared-types";

const ENV_API_URL = process.env.NEXT_PUBLIC_API_URL?.trim();
export const API_URL = ENV_API_URL || "http://localhost:8000";
export const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL?.trim() ||
  API_URL.replace(/^https:/, "wss:").replace(/^http:/, "ws:");

export function isProductionApiUnconfigured(): boolean {
  if (ENV_API_URL) return false;
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

const TOKEN_KEY = "rescuenet_web_access_token";
const REFRESH_KEY = "rescuenet_web_refresh_token";

export function getWebToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setWebTokens(access: string, refresh: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, access);
  window.localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearWebTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export const webApi = new RescueNetClient({
  baseUrl: API_URL,
  getToken: getWebToken,
});

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getWebToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await webApi.me();
      setUser(me);
    } catch {
      clearWebTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<UserProfile> => {
    const res = await webApi.login(email, password);
    setWebTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    clearWebTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function useRealtimeEvents(onEvent: (evt: RealtimeEventEnvelope) => void) {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const token = getWebToken();
    if (!token || typeof window === "undefined") return;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let closedByUser = false;

    const connect = () => {
      const url = `${WS_URL.replace(/\/+$/, "")}/ws/events?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);
      ws.onopen = () => {
        setConnected(true);
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
        }, 20000);
      };
      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data) as RealtimeEventEnvelope;
          if (data.event_type) onEvent(data);
        } catch {
          // Ignore malformed keepalive frames
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) clearInterval(pingTimer);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closedByUser = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [onEvent]);

  return { connected };
}
