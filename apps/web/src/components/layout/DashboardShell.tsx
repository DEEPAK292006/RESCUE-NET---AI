"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Ambulance,
  Building2,
  LogOut,
  Radio,
  Settings,
  ShieldAlert,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button, StatusBadge, cn } from "@/components/ui/Primitives";
import { isProductionApiUnconfigured, useAuth } from "@/lib/api";
import type { UserRole } from "@rescuenet/shared-types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { href: "/eoc", label: "Operations Center", icon: Radio, roles: ["emergency_coordinator", "system_admin"] },
  { href: "/ambulance", label: "Ambulance Unit", icon: Ambulance, roles: ["ambulance_operator", "emergency_coordinator", "system_admin"] },
  { href: "/hospital", label: "Hospital Portal", icon: Building2, roles: ["hospital_staff", "system_admin"] },
  { href: "/admin", label: "Admin & Analytics", icon: Settings, roles: ["system_admin", "emergency_coordinator"] },
];

export function DashboardShell({
  title,
  subtitle,
  wsConnected = false,
  children,
}: {
  title: string;
  subtitle?: string;
  wsConnected?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] text-sm text-[#6E6E73]">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F5F5F7] p-6">
        <p className="text-sm text-[#6E6E73]">Authentication is required to access operations dashboards.</p>
        <Button onClick={() => router.replace("/login")}>Go to Sign In</Button>
      </div>
    );
  }

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="flex min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#D2D2D7] bg-[#FFFFFF] md:flex">
        <div className="flex h-14 items-center gap-2 border-b border-[#D2D2D7] px-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#D92D20] text-white">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold">RescueNet AI</span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {allowedNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-[#EAF3FC] text-[#0071E3]"
                    : "text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]",
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#D2D2D7] p-3">
          <p className="truncate text-xs font-medium text-[#1D1D1F]">{user.full_name}</p>
          <p className="mt-0.5 text-xs text-[#6E6E73]">{user.role.replace("_", " ")}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-[#D2D2D7] bg-[#FFFFFF] px-6">
          <div>
            <h1 className="text-base font-semibold">{title}</h1>
            {subtitle && <p className="text-xs text-[#6E6E73]">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2.5">
            <StatusBadge tone="amber">DEMO MODE · SIMULATED</StatusBadge>
            <StatusBadge tone={wsConnected ? "green" : "neutral"}>
              {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {wsConnected ? "Realtime Connected" : "Polling / Reconnecting"}
            </StatusBadge>
          </div>
        </header>

        <nav className="flex items-center gap-2 overflow-x-auto border-b border-[#D2D2D7] bg-[#FFFFFF] px-4 py-2 md:hidden">
          {allowedNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "shrink-0 rounded-md px-2.5 py-1 text-xs font-medium",
                  active ? "bg-[#EAF3FC] text-[#0071E3]" : "text-[#6E6E73]",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {isProductionApiUnconfigured() && (
          <div className="border-b border-[#FDE68A] bg-[#FEF9EC] px-6 py-2 text-xs text-[#B7791F]">
            Backend URL not configured: set <code>NEXT_PUBLIC_API_URL</code> in Vercel Project Settings → Environment Variables.
          </div>
        )}

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
