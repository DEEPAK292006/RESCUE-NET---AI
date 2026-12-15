import type { Hospital, HospitalRecommendation, Incident, RouteGeometry } from "@rescuenet/shared-types";

export interface RouteEstimate {
  routing_source: "osrm" | "straight_line_fallback";
  distance_km: number;
  eta_minutes: number;
  geometry: RouteGeometry | null;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function computeRouteEstimate(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
): Promise<RouteEstimate> {
  const baseUrl = (process.env.OSRM_BASE_URL || "https://router.project-osrm.org").replace(/\/+$/, "");
  const timeoutMs = Number(process.env.OSRM_TIMEOUT_SECONDS || 4) * 1000;
  const url = `${baseUrl}/route/v1/driving/${originLon},${originLat};${destLon},${destLat}?overview=full&geometries=geojson`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) {
      const data = (await res.json()) as {
        routes?: Array<{ distance: number; duration: number; geometry?: RouteGeometry }>;
      };
      const best = data.routes?.[0];
      if (best) {
        return {
          routing_source: "osrm",
          distance_km: Number((best.distance / 1000).toFixed(2)),
          eta_minutes: Math.max(1, Math.ceil(best.duration / 60)),
          geometry: best.geometry ?? null,
        };
      }
    }
  } catch {
    // Intentional fallback to explicitly labelled straight-line estimate
  }

  const dist = Number(haversineKm(originLat, originLon, destLat, destLon).toFixed(2));
  const eta = Math.max(1, Math.ceil((dist / 45.0) * 60.0));
  return {
    routing_source: "straight_line_fallback",
    distance_km: dist,
    eta_minutes: eta,
    geometry: null,
  };
}

export function computeCapacityLabel(
  hospital: Omit<Hospital, "display_capacity_label">,
): { integration_status: Hospital["integration_status"]; label: string } {
  const staleHours = Number(process.env.HOSPITAL_CAPACITY_STALE_HOURS || 6);
  if (hospital.integration_status === "not_connected") {
    return { integration_status: "not_connected", label: "Unknown / Not connected" };
  }
  if (!hospital.capacity_updated_at) {
    return { integration_status: "stale", label: "Unknown (no verified update timestamp)" };
  }
  const updatedMs = new Date(hospital.capacity_updated_at).getTime();
  if (Date.now() - updatedMs > staleHours * 3600 * 1000) {
    return { integration_status: "stale", label: "Stale (>6h) — verify manually" };
  }
  if (hospital.capacity_status === "unknown" || hospital.er_beds_available == null) {
    return { integration_status: hospital.integration_status, label: "Unknown" };
  }
  const erStr = `ER ${hospital.er_beds_available}/${hospital.er_beds_total ?? "?"}`;
  const icuStr =
    hospital.icu_beds_available != null
      ? `ICU ${hospital.icu_beds_available}/${hospital.icu_beds_total ?? "?"}`
      : "ICU Unknown";
  const prefix = hospital.integration_status === "verified" ? "Verified" : "Self-reported";
  return { integration_status: hospital.integration_status, label: `${prefix}: ${erStr} · ${icuStr}` };
}

export async function rankHospitalsForIncident(
  incident: Incident,
  hospitals: Hospital[],
  requiredCapability?: string | null,
): Promise<HospitalRecommendation[]> {
  const ranked: HospitalRecommendation[] = [];

  for (const h of hospitals) {
    const route = await computeRouteEstimate(incident.latitude, incident.longitude, h.latitude, h.longitude);
    let score = 100;
    const reasons = [`Route estimate (${route.routing_source}): ${route.distance_km} km (~${route.eta_minutes} min)`];
    const caveats: string[] = [];

    score -= Math.min(route.eta_minutes * 1.2, 35);

    if (h.integration_status === "not_connected") {
      score -= 25;
      caveats.push("Hospital integration not connected; bed availability is Unknown.");
    } else if (h.integration_status === "stale") {
      score -= 15;
      caveats.push("Capacity timestamp is stale; confirm readiness manually.");
    } else if (h.capacity_status === "diverting") {
      score -= 40;
      caveats.push("Hospital currently marked DIVERTING.");
    } else if (h.capacity_status === "accepting") {
      score += 15;
      reasons.push(h.display_capacity_label);
    } else if (h.capacity_status === "limited") {
      score += 5;
      reasons.push(h.display_capacity_label);
    }

    if (h.er_beds_available != null && h.er_beds_available > 0) {
      score += Math.min(h.er_beds_available * 1.5, 12);
    } else if (h.er_beds_available === 0) {
      score -= 30;
      caveats.push("0 available ER beds declared.");
    }

    const availCaps = (h.capabilities ?? []).filter((c) => c.is_available);
    if (requiredCapability) {
      const needle = requiredCapability.toLowerCase();
      const matched = availCaps.find(
        (c) =>
          c.department_name.toLowerCase().includes(needle) ||
          c.specialists_available.some((s) => s.toLowerCase().includes(needle)),
      );
      if (matched) {
        score += 20;
        reasons.push(`Declared matching capability: ${matched.department_name}`);
      } else {
        score -= 10;
        caveats.push(`No verified active '${requiredCapability}' capability declared.`);
      }
    } else if (availCaps.length > 0) {
      reasons.push(`Declared departments: ${availCaps.slice(0, 3).map((c) => c.department_name).join(", ")}`);
    }

    if (h.is_simulated) caveats.push("SIMULATED demo facility — not live clinical capacity.");

    ranked.push({
      hospital: h,
      score: Number(score.toFixed(1)),
      routing_source: route.routing_source,
      estimated_distance_km: route.distance_km,
      estimated_eta_minutes: route.eta_minutes,
      route_geometry: route.geometry,
      is_estimate: true,
      reasons,
      caveats,
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}
