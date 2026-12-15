"use client";

import React, { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Play, Search } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { IncidentDetailPanel } from "@/components/incidents/IncidentDetailPanel";
import { Button, Card, Input, StatusBadge } from "@/components/ui/Primitives";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useRealtimeEvents, webApi } from "@/lib/api";
import type { Incident, RouteGeometry } from "@rescuenet/shared-types";

const OperationsMap = dynamic(
  () => import("@/components/map/OperationsMap").then((m) => m.OperationsMap),
  { ssr: false, loading: () => <LoadingState message="Loading operations map..." /> },
);

const columnHelper = createColumnHelper<Incident>();

export default function EocDashboardPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewRoute, setPreviewRoute] = useState<RouteGeometry | null>(null);

  const handleRealtime = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["eoc-incidents"] });
    qc.invalidateQueries({ queryKey: ["eoc-ambulances"] });
    if (selectedId) {
      qc.invalidateQueries({ queryKey: ["incident-detail", selectedId] });
    }
  }, [qc, selectedId]);

  const { connected } = useRealtimeEvents(handleRealtime);

  const incidentsQuery = useQuery({
    queryKey: ["eoc-incidents", search, statusFilter],
    queryFn: () =>
      webApi.listIncidents({
        search: search || undefined,
        status: (statusFilter || undefined) as Incident["status"] | undefined,
      }),
  });

  const ambulancesQuery = useQuery({
    queryKey: ["eoc-ambulances"],
    queryFn: () => webApi.listAmbulances(),
  });

  const hospitalsQuery = useQuery({
    queryKey: ["eoc-hospitals"],
    queryFn: () => webApi.listHospitals(),
  });

  const demoIncidentMutation = useMutation({
    mutationFn: () => {
      const samples = Array.from({ length: 60 }, (_, i) => {
        const hit = i >= 26 && i <= 30;
        return {
          t_ms: i * 50,
          accel_x: hit ? 31.0 : 0.3,
          accel_y: hit ? -17.5 : 0.2,
          accel_z: 9.81 + (hit ? 20.0 : 0.1),
          gyro_x: hit ? 3.5 : 0.03,
          gyro_y: hit ? 2.4 : 0.02,
          gyro_z: hit ? -2.0 : 0.02,
          speed_mps: hit || i > 30 ? 1.5 : 17.5,
        };
      });
      return webApi.createIncident(
        {
          detection_source: "demo_simulation",
          severity: "critical",
          latitude: 37.4685,
          longitude: -122.192,
          location_accuracy_m: 6.0,
          location_label: "[SIMULATED] Skyline Blvd Rural Motorcycle Crash",
          description: "Simulated motorcycle impact triggered from EOC Demo Runner (no real emergency services contacted).",
          is_simulated: true,
          samples,
          sampling_hz: 20,
        },
        `eoc-demo-${Date.now()}`,
      );
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["eoc-incidents"] });
      setSelectedId(created.id);
    },
  });

  const incidents = useMemo(() => incidentsQuery.data ?? [], [incidentsQuery.data]);
  const ambulances = useMemo(() => ambulancesQuery.data ?? [], [ambulancesQuery.data]);
  const hospitals = useMemo(() => hospitalsQuery.data ?? [], [hospitalsQuery.data]);

  const activeSelectedId = selectedId ?? incidents[0]?.id ?? null;

  const columns = useMemo(
    () => [
      columnHelper.accessor("location_label", {
        header: "Location",
        cell: (info) => (
          <div>
            <p className="font-medium text-[#1D1D1F]">
              {info.getValue() ?? `${info.row.original.latitude.toFixed(4)}, ${info.row.original.longitude.toFixed(4)}`}
            </p>
            <p className="text-xs text-[#6E6E73]">{info.row.original.detection_source}</p>
          </div>
        ),
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => (
          <StatusBadge tone={info.getValue() === "completed" ? "green" : "red"}>
            {info.getValue()}
          </StatusBadge>
        ),
      }),
      columnHelper.accessor("severity", {
        header: "Severity",
        cell: (info) => <span className="text-xs font-medium uppercase">{info.getValue()}</span>,
      }),
      columnHelper.accessor("is_simulated", {
        header: "Mode",
        cell: (info) =>
          info.getValue() ? (
            <StatusBadge tone="amber">SIMULATED</StatusBadge>
          ) : (
            <StatusBadge tone="blue">LIVE</StatusBadge>
          ),
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: incidents,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const activeCount = incidents.filter((i) => !["completed", "cancelled", "dismissed_safe"].includes(i.status)).length;
  const pendingCount = incidents.filter((i) => i.status === "active_sos").length;
  const assignedAmbCount = ambulances.filter((a) => ["assigned", "en_route", "arrived_at_incident", "transporting"].includes(a.status)).length;

  return (
    <DashboardShell
      title="Emergency Operations Center"
      subtitle="Coordinator verification, OSRM ambulance assignment, and hospital notifications"
      wsConnected={connected}
    >
      {/* Overview Metrics */}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-[#6E6E73]">Active Incidents</p>
          <p className="mt-1 text-2xl font-bold text-[#D92D20]">{activeCount}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-[#6E6E73]">Pending Verification</p>
          <p className="mt-1 text-2xl font-bold text-[#B7791F]">{pendingCount}</p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-[#6E6E73]">Assigned Units</p>
          <p className="mt-1 text-2xl font-bold text-[#0071E3]">{assignedAmbCount}</p>
        </Card>
        <Card className="flex flex-col justify-between">
          <p className="text-xs font-medium text-[#6E6E73]">Demo Scenario</p>
          <Button
            size="sm"
            variant="danger"
            className="mt-2"
            disabled={demoIncidentMutation.isPending}
            onClick={() => demoIncidentMutation.mutate()}
          >
            <Play className="h-3.5 w-3.5" />
            {demoIncidentMutation.isPending ? "Creating..." : "Trigger Simulated Crash"}
          </Button>
        </Card>
      </div>

      {/* Live Map */}
      <div className="mb-6">
        <OperationsMap
          incidents={incidents}
          ambulances={ambulances}
          hospitals={hospitals}
          selectedIncidentId={activeSelectedId}
          routeGeometry={previewRoute}
          onSelectIncident={(id) => setSelectedId(id)}
        />
      </div>

      {/* Split View: Queue Table + Detail Panel */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <div className="mb-4 flex flex-wrap gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[#6E6E73]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search location or notes..."
                  className="pl-8"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter incident status"
                className="h-9 rounded-lg border border-[#D2D2D7] bg-[#FFFFFF] px-2.5 text-sm"
              >
                <option value="">All Statuses</option>
                <option value="active_sos">Active SOS</option>
                <option value="eoc_verified">EOC Verified</option>
                <option value="ambulance_assigned">Assigned</option>
                <option value="hospital_notified">Hospital Notified</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            {incidentsQuery.isLoading ? (
              <LoadingState />
            ) : incidentsQuery.isError ? (
              <ErrorState message="Failed to fetch incidents" onRetry={() => incidentsQuery.refetch()} />
            ) : incidents.length === 0 ? (
              <EmptyState
                title="No incidents in queue"
                description="Trigger a simulated motorcycle crash above or create an SOS from the mobile app."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id} className="border-b border-[#E5E5EA] text-xs text-[#6E6E73]">
                        {hg.headers.map((header) => (
                          <th key={header.id} className="pb-2 font-medium">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {table.getRowModel().rows.map((row) => {
                      const isSel = row.original.id === activeSelectedId;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedId(row.original.id)}
                          className={`cursor-pointer border-b border-[#E5E5EA] transition-colors ${
                            isSel ? "bg-[#EAF3FC]" : "hover:bg-[#F5F5F7]"
                          }`}
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="py-2.5 pr-2">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-7">
          {activeSelectedId ? (
            <IncidentDetailPanel incidentId={activeSelectedId} onRoutePreview={setPreviewRoute} />
          ) : (
            <EmptyState
              title="Select an incident"
              description="Choose an incident from the queue or map to inspect AI evidence, assign an ambulance, and notify a hospital."
            />
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
