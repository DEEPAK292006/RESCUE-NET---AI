"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Card, StatusBadge } from "@/components/ui/Primitives";
import { LoadingState } from "@/components/ui/StateViews";
import { useAuth, webApi } from "@/lib/api";
import type { UserRole } from "@rescuenet/shared-types";

export default function AdminAnalyticsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "system_admin";

  const analyticsQuery = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: () => webApi.getAnalyticsOverview(),
  });

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => webApi.listUsers(),
    enabled: isAdmin,
  });

  const auditQuery = useQuery({
    queryKey: ["admin-audit"],
    queryFn: () => webApi.listAuditLogs(30),
    enabled: isAdmin,
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) => webApi.updateUserRole(id, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const overview = analyticsQuery.data as
    | {
        incidents: {
          total: number;
          measured_count: number;
          simulated_count: number;
          status_distribution: Record<string, number>;
          label: string;
        };
        timings: {
          avg_assignment_seconds: number | null;
          avg_hospital_ack_seconds: number | null;
          label: string;
        };
        ai_model: {
          model_name: string;
          model_version: string;
          evaluation_summary: Record<string, { accuracy: number; f1_macro: number }> | null;
          label: string;
        };
      }
    | undefined;

  const chartData = overview
    ? Object.entries(overview.incidents.status_distribution).map(([status, count]) => ({
        status: status.replace(/_/g, " "),
        count,
      }))
    : [];

  return (
    <DashboardShell
      title="Administration & Operational Analytics"
      subtitle="Stored-data metrics (Measured vs Demo/Simulated vs Model-evaluation)"
    >
      {analyticsQuery.isLoading || !overview ? (
        <LoadingState message="Computing operational analytics..." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6E6E73]">Total Stored Incidents</p>
                <StatusBadge tone="neutral">Measured + Demo</StatusBadge>
              </div>
              <p className="mt-1 text-2xl font-bold">{overview.incidents.total}</p>
              <p className="mt-1 text-xs text-[#6E6E73]">
                Live: {overview.incidents.measured_count} · Simulated: {overview.incidents.simulated_count}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6E6E73]">Avg Assignment Time</p>
                <StatusBadge tone="blue">Measured</StatusBadge>
              </div>
              <p className="mt-1 text-2xl font-bold">
                {overview.timings.avg_assignment_seconds != null
                  ? `${overview.timings.avg_assignment_seconds}s`
                  : "N/A"}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6E6E73]">Avg Hospital Ack</p>
                <StatusBadge tone="blue">Measured</StatusBadge>
              </div>
              <p className="mt-1 text-2xl font-bold">
                {overview.timings.avg_hospital_ack_seconds != null
                  ? `${overview.timings.avg_hospital_ack_seconds}s`
                  : "N/A"}
              </p>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#6E6E73]">Active AI Model</p>
                <StatusBadge tone="amber">Model-evaluation</StatusBadge>
              </div>
              <p className="mt-1 text-sm font-semibold">{overview.ai_model.model_name}</p>
              <p className="mt-1 text-xs text-[#6E6E73]">v{overview.ai_model.model_version}</p>
            </Card>
          </div>

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Incident Status Distribution</h2>
              <StatusBadge tone="neutral">{overview.incidents.label}</StatusBadge>
            </div>
            <div className="h-64 w-full">
              {chartData.length === 0 ? (
                <p className="text-sm text-[#6E6E73]">No incidents recorded yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" />
                    <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0071E3" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          {isAdmin && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="mb-3 text-sm font-semibold">User &amp; Role Management</h2>
                <div className="space-y-2">
                  {(usersQuery.data ?? []).map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-2 border-t border-[#E5E5EA] pt-2 text-xs">
                      <div>
                        <p className="font-medium text-[#1D1D1F]">{u.full_name}</p>
                        <p className="text-[#6E6E73]">{u.email}</p>
                      </div>
                      <select
                        value={u.role}
                        aria-label={`Role for ${u.email}`}
                        onChange={(e) =>
                          roleMutation.mutate({ id: u.id, role: e.target.value as UserRole })
                        }
                        className="h-8 rounded-md border border-[#D2D2D7] bg-white px-2 text-xs"
                      >
                        <option value="citizen">citizen</option>
                        <option value="ambulance_operator">ambulance_operator</option>
                        <option value="hospital_staff">hospital_staff</option>
                        <option value="emergency_coordinator">emergency_coordinator</option>
                        <option value="system_admin">system_admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <h2 className="mb-3 text-sm font-semibold">Recent Security &amp; Coordination Audit Logs</h2>
                <div className="max-h-80 space-y-2 overflow-y-auto">
                  {(auditQuery.data ?? []).map((log) => (
                    <div key={log.id} className="border-t border-[#E5E5EA] pt-2 text-xs">
                      <div className="flex justify-between font-medium">
                        <span>{log.action}</span>
                        <span className="text-[#6E6E73]">{new Date(log.created_at).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-[#6E6E73]">
                        {log.actor_role ?? "system"} · {log.resource_type} ({log.resource_id.slice(0, 8)}...)
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
