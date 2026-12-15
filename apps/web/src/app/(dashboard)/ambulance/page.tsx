"use client";

import React, { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MapPin, Navigation } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button, Card, Input, StatusBadge } from "@/components/ui/Primitives";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useAuth, useRealtimeEvents, webApi } from "@/lib/api";
import type { AmbulanceStatus } from "@rescuenet/shared-types";

const STATUS_ACTIONS: Array<{ status: AmbulanceStatus; label: string }> = [
  { status: "available", label: "Available" },
  { status: "en_route", label: "En Route" },
  { status: "arrived_at_incident", label: "Arrived at Incident" },
  { status: "transporting", label: "Transporting" },
  { status: "completed", label: "Completed" },
  { status: "unavailable", label: "Unavailable" },
];

export default function AmbulanceDashboardPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [latInput, setLatInput] = useState("37.4700");
  const [lngInput, setLngInput] = useState("-122.1850");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const onEvent = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["amb-units"] });
    qc.invalidateQueries({ queryKey: ["amb-incidents"] });
  }, [qc]);

  const { connected } = useRealtimeEvents(onEvent);

  const ambulancesQuery = useQuery({
    queryKey: ["amb-units"],
    queryFn: () => webApi.listAmbulances(),
  });

  const incidentsQuery = useQuery({
    queryKey: ["amb-incidents"],
    queryFn: () => webApi.listIncidents(),
  });

  const myUnit =
    (ambulancesQuery.data ?? []).find((a) => a.id === user?.ambulance_id) ??
    (ambulancesQuery.data ?? [])[0];
  const activeIncident = (incidentsQuery.data ?? []).find(
    (i) => !["completed", "cancelled", "dismissed_safe"].includes(i.status),
  );

  const detailQuery = useQuery({
    queryKey: ["amb-incident-detail", activeIncident?.id],
    queryFn: () => webApi.getIncidentDetail(activeIncident!.id),
    enabled: Boolean(activeIncident?.id),
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: AmbulanceStatus) =>
      webApi.updateAmbulanceStatus(myUnit!.id, nextStatus, activeIncident?.id),
    onSuccess: () => {
      setErrMsg(null);
      qc.invalidateQueries({ queryKey: ["amb-units"] });
      qc.invalidateQueries({ queryKey: ["amb-incidents"] });
      if (activeIncident) qc.invalidateQueries({ queryKey: ["amb-incident-detail", activeIncident.id] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const locationMutation = useMutation({
    mutationFn: () =>
      webApi.updateAmbulanceLocation(myUnit!.id, Number(latInput), Number(lngInput)),
    onSuccess: () => {
      setErrMsg(null);
      qc.invalidateQueries({ queryKey: ["amb-units"] });
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const assignment = detailQuery.data?.assignments?.[0];

  return (
    <DashboardShell
      title="Ambulance Operator Console"
      subtitle="Assigned dispatch status, estimated route handoff, and unit readiness"
      wsConnected={connected}
    >
      {errMsg && <div className="mb-4"><ErrorState message={errMsg} onRetry={() => setErrMsg(null)} /></div>}

      {ambulancesQuery.isLoading ? (
        <LoadingState message="Loading unit telemetry..." />
      ) : !myUnit ? (
        <EmptyState title="No Ambulance Unit Linked" description="Ask an administrator to link an ambulance to your operator profile." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">{myUnit.unit_code}</h2>
                  <p className="text-xs text-[#6E6E73]">{myUnit.vehicle_type}</p>
                </div>
                <div className="flex gap-1.5">
                  {myUnit.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
                  <StatusBadge tone={myUnit.status === "available" ? "green" : "blue"}>
                    {myUnit.status}
                  </StatusBadge>
                </div>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-[#6E6E73]">
                <MapPin className="h-3.5 w-3.5" />
                Position: {myUnit.current_latitude?.toFixed(5) ?? "?"}, {myUnit.current_longitude?.toFixed(5) ?? "?"}
              </p>

              <div className="mt-4 border-t border-[#E5E5EA] pt-4">
                <p className="mb-2 text-xs font-medium text-[#6E6E73]">Update Operational Status</p>
                <div className="grid grid-cols-2 gap-2">
                  {STATUS_ACTIONS.map((item) => (
                    <Button
                      key={item.status}
                      size="sm"
                      variant={myUnit.status === item.status ? "primary" : "secondary"}
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate(item.status)}
                    >
                      {item.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="mt-4 border-t border-[#E5E5EA] pt-4">
                <p className="mb-2 text-xs font-medium text-[#6E6E73]">Update Unit Coordinates (Demo / Manual GPS)</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Latitude" value={latInput} onChange={(e) => setLatInput(e.target.value)} />
                  <Input label="Longitude" value={lngInput} onChange={(e) => setLngInput(e.target.value)} />
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2 w-full"
                  disabled={locationMutation.isPending}
                  onClick={() => locationMutation.mutate()}
                >
                  <Navigation className="h-3.5 w-3.5" /> Update Unit Position
                </Button>
              </div>
            </Card>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {activeIncident ? (
              <Card>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">
                      Active Dispatch: {activeIncident.location_label ?? "Emergency Scene"}
                    </h2>
                    <p className="mt-1 text-xs text-[#6E6E73]">
                      Incident {activeIncident.id} · Severity: {activeIncident.severity}
                    </p>
                  </div>
                  {activeIncident.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
                </div>

                <div className="mt-4 rounded-lg bg-[#F5F5F7] p-3 text-sm">
                  <p className="font-medium">
                    Coordinates: {activeIncident.latitude.toFixed(5)}, {activeIncident.longitude.toFixed(5)}
                  </p>
                  {assignment && (
                    <p className="mt-1 text-xs text-[#6E6E73]">
                      Estimated Distance: {assignment.estimated_distance_km} km · Est. ETA: ~{assignment.estimated_eta_minutes} min ({assignment.routing_source})
                    </p>
                  )}
                  {activeIncident.description && (
                    <p className="mt-2 text-xs text-[#1D1D1F]">{activeIncident.description}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <a
                    href={`https://www.openstreetmap.org/directions?from=${myUnit.current_latitude ?? 37.47},${myUnit.current_longitude ?? -122.17}&to=${activeIncident.latitude},${activeIncident.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0071E3] px-4 text-sm font-medium text-white hover:bg-[#0062C4]"
                  >
                    Open Navigation Handoff (OSM) <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </Card>
            ) : (
              <EmptyState
                title="No Active Assignment"
                description="When an EOC coordinator assigns this unit to an incident, route estimates and scene details appear here."
              />
            )}

            <Card>
              <h3 className="text-sm font-semibold">Assignment History</h3>
              <div className="mt-3 space-y-2">
                {(incidentsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-[#6E6E73]">No historical dispatches for this unit.</p>
                ) : (
                  (incidentsQuery.data ?? []).map((inc) => (
                    <div key={inc.id} className="flex items-center justify-between border-t border-[#E5E5EA] pt-2 text-xs">
                      <span>{inc.location_label ?? inc.id}</span>
                      <StatusBadge tone={inc.status === "completed" ? "green" : "neutral"}>{inc.status}</StatusBadge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
