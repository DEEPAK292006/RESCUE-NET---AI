import { create } from "zustand";
import type { EmergencyContact, UserProfile } from "@rescuenet/shared-types";
import { clearTokens, getStoredAccessToken, mobileApi, storeTokens } from "../services/api";

interface AuthState {
  user: UserProfile | null;
  contacts: EmergencyContact[];
  loading: boolean;
  onboarded: boolean;
  emailVerified: boolean;
  setOnboarded: (v: boolean) => void;
  setEmailVerified: (v: boolean) => void;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { email: string; password: string; full_name: string; phone?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshContacts: () => Promise<void>;
  setUser: (user: UserProfile) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  contacts: [],
  loading: true,
  onboarded: false,
  emailVerified: true,
  setOnboarded: (onboarded) => set({ onboarded }),
  setEmailVerified: (emailVerified) => set({ emailVerified }),
  setUser: (user) => set({ user }),

  hydrate: async () => {
    set({ loading: true });
    try {
      const token = await getStoredAccessToken();
      if (!token) {
        set({ user: null, loading: false });
        return;
      }
      const user = await mobileApi.me();
      const contacts = await mobileApi.listEmergencyContacts();
      set({ user, contacts, loading: false });
    } catch {
      await clearTokens();
      set({ user: null, contacts: [], loading: false });
    }
  },

  login: async (email, password) => {
    const res = await mobileApi.login(email, password);
    await storeTokens(res.access_token, res.refresh_token);
    const contacts = await mobileApi.listEmergencyContacts();
    set({ user: res.user, contacts, loading: false });
  },

  register: async (payload) => {
    const res = await mobileApi.register(payload);
    await storeTokens(res.access_token, res.refresh_token);
    set({ user: res.user, contacts: [], emailVerified: false, loading: false });
  },

  logout: async () => {
    try {
      await clearTokens();
    } finally {
      set({ user: null, contacts: [] });
    }
  },

  refreshContacts: async () => {
    const contacts = await mobileApi.listEmergencyContacts();
    set({ contacts });
  },
}));
