"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button, Card, Input, StatusBadge } from "@/components/ui/Primitives";
import { isProductionApiUnconfigured, useAuth } from "@/lib/api";
import type { UserRole } from "@rescuenet/shared-types";

const ROLE_DESTINATIONS: Record<UserRole, string> = {
  emergency_coordinator: "/eoc",
  ambulance_operator: "/ambulance",
  hospital_staff: "/hospital",
  system_admin: "/admin",
  citizen: "/eoc",
};

const DEMO_ACCOUNTS: Array<{ label: string; email: string; role: string }> = [
  { label: "EOC Coordinator", email: "coordinator@demo.rescuenet.example.com", role: "EOC" },
  { label: "Ambulance Operator", email: "operator@demo.rescuenet.example.com", role: "Unit" },
  { label: "Hospital Staff", email: "hospital@demo.rescuenet.example.com", role: "Trauma" },
  { label: "System Admin", email: "admin@demo.rescuenet.example.com", role: "Admin" },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const performLogin = async (targetEmail: string, targetPass: string) => {
    setError(null);
    setBusy(true);
    try {
      const user = await login(targetEmail, targetPass);
      router.replace(ROLE_DESTINATIONS[user.role] ?? "/eoc");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F5F7] px-4 py-12">
      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D92D20] text-white">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-[#1D1D1F]">RescueNet AI Operations</h1>
          <p className="text-xs text-[#6E6E73]">Authorized Coordinator, Ambulance, Hospital &amp; Admin Portal</p>
        </div>
      </div>

      <Card className="w-full max-w-md">
        {isProductionApiUnconfigured() && (
          <div role="status" className="mb-4 rounded-lg border border-[#FDE68A] bg-[#FEF9EC] px-3 py-2 text-xs text-[#B7791F]">
            Backend API URL is not set. Configure <code>NEXT_PUBLIC_API_URL</code> in Vercel Environment Variables to connect to FastAPI.
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLogin(email.trim(), password);
          }}
          className="space-y-4"
        >
          {error && (
            <div role="alert" className="rounded-lg border border-[#FECDCA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#D92D20]">
              {error}
            </div>
          )}
          <Input
            label="Work or Demo Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="coordinator@demo.rescuenet.example.com"
          />
          <Input
            label="Password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
          />
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <div className="mt-6 border-t border-[#E5E5EA] pt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E6E73]">Demo Mode Quick Sign-In</span>
            <StatusBadge tone="amber">SIMULATED</StatusBadge>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <Button
                key={acc.email}
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("DemoPass123!");
                  performLogin(acc.email, "DemoPass123!");
                }}
              >
                {acc.label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <Link href="/" className="mt-6 text-xs font-medium text-[#0071E3] hover:underline">
        Return to public landing page
      </Link>
    </div>
  );
}
