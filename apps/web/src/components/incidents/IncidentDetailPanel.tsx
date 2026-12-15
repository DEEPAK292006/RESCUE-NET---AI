"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ambulance as AmbulanceIcon, Building2, CheckCircle2, Cpu, MapPin } from "lucide-react";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { Timeline } from "@/components/ui/Timeline";
import { webApi } from "@/lib/api";
import type { AmbulanceRecommendation, HospitalRecommendation, RouteGeometry } from "@rescuenet/shared-types";

export function IncidentDetailPanel({
  incidentId,
  onRoutePreview,
}: {
  incidentId: string;
  onRoutePreview?: (geom: RouteGeometry | null) => void;
}) {
  const qc = useQueryClient();
  const [confirmAmb, setConfirmAmb] = useState<AmbulanceRecommendation | null>(null);
  const [confirmHosp, setConfirmHosp] = useState<HospitalRecommendation | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["incident-detail", incidentId],
    queryFn: () => webApi.getIncidentDetail(incidentId),
  });

  const ambRecQuery = useQuery({
    queryKey: ["amb-recommend", incidentId],
    queryFn: () => webApi.recommendAmbulances(incidentId),
  });

  const hospRecQuery = useQuery({
    queryKey: ["hosp-recommend", incidentId],
    queryFn: () => webApi.recommendHospitals(incidentId, "Trauma"),
  });

  const verifyMutation = useMutation({
    mutationFn: () => webApi.updateIncidentStatus(incidentId, "eoc_verified", "Verified by EOC coordinator"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["incident-detail", incidentId] });
      qc.invalidateQueries({ queryKey: ["eoc-incidents"] });
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const assignMutation = useMutation({
    mutationFn: (rec: AmbulanceRecommendation) =>
      webApi.assignAmbulance(
        {
          incident_id: incidentId,
          ambulance_id: rec.ambulance.id,
          routing_source: rec.routing_source,
          estimated_distance_km: rec.estimated_distance_km,
          estimated_eta_minutes: rec.estimated_eta_minutes,
        },
        `assign-${incidentId}-${rec.ambulance.id}`,
      ),
    onSuccess: () => {
      setConfirmAmb(null);
      qc.invalidateQueries({ queryKey: ["incident-detail", incidentId] });
      qc.invalidateQueries({ queryKey: ["eoc-incidents"] });
      qc.invalidateQueries({ queryKey: ["eoc-ambulances"] });
      qc.invalidateQueries({ queryKey: ["amb-recommend", incidentId] });
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const notifyHospitalMutation = useMutation({
    mutationFn: (rec: HospitalRecommendation) =>
      webApi.notifyHospital(
        {
          incident_id: incidentId,
          hospital_id: rec.hospital.id,
          estimated_arrival_minutes: rec.estimated_eta_minutes,
          readiness_notes: "Incoming road trauma alert from EOC",
        },
        `hnot-${incidentId}-${rec.hospital.id}`,
      ),
    onSuccess: () => {
      setConfirmHosp(null);
      qc.invalidateQueries({ queryKey: ["incident-detail", incidentId] });
      qc.invalidateQueries({ queryKey: ["eoc-incidents"] });
    },
    onError: (e: Error) => setActionError(e.message),
  });

  if (detailQuery.isLoading) return <LoadingState message="Loading incident details..." />;
  if (detailQuery.isError || !detailQuery.data) {
    return <ErrorState message="Could not load incident details." onRetry={() => detailQuery.refetch()} />;
  }

  const { incident, ai_predictions, assignments, hospital_notifications, timeline } = detailQuery.data;
  const latestPred = ai_predictions[0];

  return (
    <div className="space-y-4">
      {actionError && <ErrorState message={actionError} onRetry={() => setActionError(null)} />}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#1D1D1F]">
                {incident.location_label ?? "Incident Report"}
              </h2>
              {incident.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
              <StatusBadge tone="red">{incident.status}</StatusBadge>
            </div>
            <p className="mt-1 text-xs text-[#6E6E73]">
              ID: {incident.id} · Reported: {new Date(incident.created_at).toLocaleString()}
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-[#6E6E73]">
              <MapPin className="h-3.5 w-3.5" />
              {incident.latitude.toFixed(5)}, {incident.longitude.toFixed(5)} · Source: {incident.detection_source}
            </p>
          </div>
          {incident.status === "active_sos" && (
            <Button
              size="sm"
              onClick={() => verifyMutation.mutate()}
              disabled={verifyMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" /> Verify Incident
            </Button>
          )}
        </div>
        {incident.description && (
          <p className="mt-3 rounded-lg bg-[#F5F5F7] p-3 text-sm text-[#1D1D1F]">{incident.description}</p>
        )}
      </Card>

      {latestPred && (
        <Card>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#0071E3]" />
              <h3 className="text-sm font-semibold">AI Sensor Evidence</h3>
            </div>
            <StatusBadge tone={latestPred.impact_gate_passed ? "red" : "blue"}>
              {latestPred.predicted_class} ({Math.round(latestPred.confidence_score * 100)}%)
            </StatusBadge>
          </div>
          <p className="mt-2 text-sm text-[#1D1D1F]">{latestPred.explanation_summary}</p>
          <p className="mt-2 text-xs text-[#B7791F]">{latestPred.limitations_notice}</p>
        </Card>
      )}

      {/* Ambulance Assignment */}
      <Card>
        <div className="flex items-center gap-2">
          <AmbulanceIcon className="h-4 w-4 text-[#0071E3]" />
          <h3 className="text-sm font-semibold">Ambulance Coordination</h3>
        </div>
        {assignments.length > 0 ? (
          <div className="mt-3 rounded-lg border border-[#ABEFC6] bg-[#ECFDF3] p-3 text-sm">
            <p className="font-medium text-[#1D1D1F]">
              Assigned: {assignments[0].ambulance?.unit_code ?? assignments[0].ambulance_id} ({assignments[0].status})
            </p>
            <p className="mt-0.5 text-xs text-[#6E6E73]">
              Estimate ({assignments[0].routing_source}): {assignments[0].estimated_distance_km} km · ~{assignments[0].estimated_eta_minutes} min
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-[#6E6E73]">
              Recommendations below are estimates only — select &ldquo;Confirm Assignment&rdquo; to dispatch a unit.
            </p>
            {(ambRecQuery.data ?? []).map((rec) => (
              <div
                key={rec.ambulance.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D2D2D7] p-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {rec.ambulance.unit_code} · {rec.ambulance.vehicle_type}{" "}
                    {rec.ambulance.is_simulated && <StatusBadge tone="amber">SIMULATED</StatusBadge>}
                  </p>
                  <p className="text-xs text-[#6E6E73]">
                    Est. {rec.estimated_distance_km} km · ~{rec.estimated_eta_minutes} min ({rec.routing_source})
                  </p>
                </div>
                <div className="flex gap-2">
                  {rec.route_geometry && (
                    <Button size="sm" variant="secondary" onClick={() => onRoutePreview?.(rec.route_geometry)}>
                      Preview Route
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setConfirmAmb(rec)}>
                    Confirm Assignment
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Hospital Notification */}
      <Card>
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#0071E3]" />
          <h3 className="text-sm font-semibold">Hospital Matching &amp; Notification</h3>
        </div>
        {hospital_notifications.length > 0 && (
          <div className="mt-3 space-y-2">
            {hospital_notifications.map((hn) => (
              <div key={hn.id} className="rounded-lg border border-[#D2D2D7] bg-[#F5F5F7] p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{hn.hospital_name ?? hn.hospital_id}</span>
                  <StatusBadge tone={hn.status === "acknowledged" ? "green" : "blue"}>{hn.status}</StatusBadge>
                </div>
                {hn.readiness_notes && <p className="mt-1 text-xs text-[#6E6E73]">{hn.readiness_notes}</p>}
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 space-y-2">
          {(hospRecQuery.data ?? []).map((rec) => (
            <div key={rec.hospital.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D2D2D7] p-3">
              <div className="max-w-md">
                <p className="text-sm font-medium">
                  {rec.hospital.name} <StatusBadge tone="neutral">Score {rec.score}</StatusBadge>
                </p>
                <p className="text-xs text-[#6E6E73]">{rec.hospital.display_capacity_label}</p>
                <p className="text-xs text-[#6E6E73]">
                  Est. {rec.estimated_distance_km} km · ~{rec.estimated_eta_minutes} min ({rec.routing_source})
                </p>
                {rec.caveats.length > 0 && (
                  <p className="mt-1 text-xs text-[#B7791F]">{rec.caveats[0]}</p>
                )}
              </div>
              <Button size="sm" variant="secondary" onClick={() => setConfirmHosp(rec)}>
                Notify Hospital
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 text-sm font-semibold">Incident Timeline</h3>
        <Timeline entries={timeline} />
      </Card>

      <ConfirmDialog
        open={Boolean(confirmAmb)}
        title="Confirm Ambulance Assignment"
        description={
          confirmAmb
            ? `Assign ${confirmAmb.ambulance.unit_code} to this incident? Estimated ETA: ${confirmAmb.estimated_eta_minutes} min (${confirmAmb.routing_source}).`
            : ""
        }
        confirmLabel="Assign Ambulance"
        loading={assignMutation.isPending}
        onCancel={() => setConfirmAmb(null)}
        onConfirm={() => confirmAmb && assignMutation.mutate(confirmAmb)}
      />

      <ConfirmDialog
        open={Boolean(confirmHosp)}
        title="Send Hospital Notification"
        description={
          confirmHosp
            ? `Notify ${confirmHosp.hospital.name} of incoming trauma arrival (~${confirmHosp.estimated_eta_minutes} min estimate)?`
            : ""
        }
        confirmLabel="Send Notification"
        loading={notifyHospitalMutation.isPending}
        onCancel={() => setConfirmHosp(null)}
        onConfirm={() => confirmHosp && notifyHospitalMutation.mutate(confirmHosp)}
      />
    </div>
  );
}
