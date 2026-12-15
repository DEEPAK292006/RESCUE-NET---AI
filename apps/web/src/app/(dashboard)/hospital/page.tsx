"use client";

import React, { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button, Card, Input, StatusBadge } from "@/components/ui/Primitives";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useAuth, useRealtimeEvents, webApi } from "@/lib/api";

export default function HospitalDashboardPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [erBeds, setErBeds] = useState("6");
  const [icuBeds, setIcuBeds] = useState("3");
  const [capStatus, setCapStatus] = useState<"accepting" | "limited" | "diverting" | "unknown">("accepting");
  const [ackNotes, setAckNotes] = useState("Trauma bay cleared and team notified.");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const onEvent = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["hosp-notifications"] });
    qc.invalidateQueries({ queryKey: ["hosp-list"] });
  }, [qc]);

  const { connected } = useRealtimeEvents(onEvent);

  const hospitalsQuery = useQuery({
    queryKey: ["hosp-list"],
    queryFn: () => webApi.listHospitals(),
  });

  const notifsQuery = useQuery({
    queryKey: ["hosp-notifications", user?.hospital_id],
    queryFn: () => webApi.listHospitalNotifications(user?.hospital_id ?? undefined),
  });

  const myHospital =
    (hospitalsQuery.data ?? []).find((h) => h.id === user?.hospital_id) ??
    (hospitalsQuery.data ?? [])[0];

  const ackMutation = useMutation({
    mutationFn: (notifId: string) => webApi.acknowledgeHospitalNotification(notifId, ackNotes),
    onSuccess: () => {
      setErrMsg(null);
      qc.invalidateQueries({ queryKey: ["hosp-notifications"] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const readinessMutation = useMutation({
    mutationFn: () =>
      webApi.updateHospitalReadiness(myHospital!.id, {
        capacity_status: capStatus,
        er_beds_available: Number(erBeds),
        icu_beds_available: Number(icuBeds),
      }),
    onSuccess: () => {
      setErrMsg(null);
      qc.invalidateQueries({ queryKey: ["hosp-list"] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  return (
    <DashboardShell
      title="Hospital Readiness & Intake Portal"
      subtitle="Incoming emergency alerts, explicit acknowledgment, and verified capacity reporting"
      wsConnected={connected}
    >
      {errMsg && <div className="mb-4"><ErrorState message={errMsg} onRetry={() => setErrMsg(null)} /></div>}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {hospitalsQuery.isLoading ? (
            <LoadingState />
          ) : myHospital ? (
            <Card>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-[#0071E3]" />
                  <div>
                    <h2 className="text-base font-semibold">{myHospital.name}</h2>
                    <p className="text-xs text-[#6E6E73]">{myHospital.address}</p>
                  </div>
                </div>
                {myHospital.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
              </div>

              <div className="mt-4 rounded-lg bg-[#F5F5F7] p-3 text-xs space-y-1">
                <p className="font-medium text-[#1D1D1F]">{myHospital.display_capacity_label}</p>
                <p className="text-[#6E6E73]">
                  Integration: {myHospital.integration_status} · Last updated:{" "}
                  {myHospital.capacity_updated_at
                    ? new Date(myHospital.capacity_updated_at).toLocaleString()
                    : "Never"}
                </p>
              </div>

              <div className="mt-4 space-y-3 border-t border-[#E5E5EA] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                  Update Facility Readiness
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-medium">Capacity Status</label>
                  <select
                    value={capStatus}
                    onChange={(e) => setCapStatus(e.target.value as typeof capStatus)}
                    className="h-9 w-full rounded-lg border border-[#D2D2D7] bg-white px-3 text-sm"
                  >
                    <option value="accepting">Accepting</option>
                    <option value="limited">Limited</option>
                    <option value="diverting">Diverting</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Available ER Beds" type="number" value={erBeds} onChange={(e) => setErBeds(e.target.value)} />
                  <Input label="Available ICU Beds" type="number" value={icuBeds} onChange={(e) => setIcuBeds(e.target.value)} />
                </div>
                <Button
                  className="w-full"
                  disabled={readinessMutation.isPending}
                  onClick={() => readinessMutation.mutate()}
                >
                  Save Verified Readiness Update
                </Button>
              </div>

              <div className="mt-4 border-t border-[#E5E5EA] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
                  Declared Capabilities
                </h3>
                <div className="mt-2 space-y-2">
                  {(myHospital.capabilities ?? []).map((cap) => (
                    <div key={cap.id} className="rounded-lg border border-[#E5E5EA] p-2.5 text-xs">
                      <p className="font-semibold">{cap.department_name} ({cap.trauma_level ?? "Declared"})</p>
                      <p className="text-[#6E6E73]">Specialists: {cap.specialists_available.join(", ") || "None declared"}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          ) : (
            <EmptyState title="No Hospital Found" description="No hospital facility is linked to this staff account." />
          )}
        </div>

        <div className="space-y-4 lg:col-span-7">
          <Card>
            <h2 className="text-base font-semibold">Incoming Emergency Notifications</h2>
            <p className="mt-1 text-xs text-[#6E6E73]">
              Review incoming trauma ETAs from EOC and acknowledge readiness explicitly.
            </p>
            <div className="mt-3">
              <Input
                label="Acknowledgment Readiness Note"
                value={ackNotes}
                onChange={(e) => setAckNotes(e.target.value)}
              />
            </div>
            <div className="mt-4 space-y-3">
              {notifsQuery.isLoading ? (
                <LoadingState />
              ) : (notifsQuery.data ?? []).length === 0 ? (
                <EmptyState
                  title="No Incoming Alerts"
                  description="Hospital notifications sent by the Emergency Operations Center appear here in real time."
                />
              ) : (
                (notifsQuery.data ?? []).map((n) => (
                  <div key={n.id} className="rounded-xl border border-[#D2D2D7] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">Incident {n.incident_id}</p>
                        <p className="text-xs text-[#6E6E73]">
                          Estimated Arrival: {n.estimated_arrival_minutes ?? "TBD"} min · Sent {new Date(n.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {n.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
                        <StatusBadge tone={n.status === "acknowledged" ? "green" : "red"}>
                          {n.status}
                        </StatusBadge>
                      </div>
                    </div>
                    {n.readiness_notes && <p className="mt-2 text-xs text-[#6E6E73]">{n.readiness_notes}</p>}
                    {n.status !== "acknowledged" && (
                      <Button
                        size="sm"
                        className="mt-3"
                        disabled={ackMutation.isPending}
                        onClick={() => ackMutation.mutate(n.id)}
                      >
                        <CheckCircle2 className="h-4 w-4" /> Acknowledge Readiness
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
