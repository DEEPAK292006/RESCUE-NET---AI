from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.db.models import Hospital, HospitalCapacityStatus, HospitalIntegrationStatus, Incident
from app.services.routing import compute_route_estimate


def compute_capacity_label(hospital: Hospital) -> tuple[HospitalIntegrationStatus, str]:
    settings = get_settings()
    if hospital.integration_status == HospitalIntegrationStatus.NOT_CONNECTED:
        return HospitalIntegrationStatus.NOT_CONNECTED, "Unknown / Not connected"

    if hospital.capacity_updated_at is None:
        return HospitalIntegrationStatus.STALE, "Unknown (no verified update timestamp)"

    updated = hospital.capacity_updated_at
    if updated.tzinfo is None:
        updated = updated.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - updated > timedelta(hours=settings.hospital_capacity_stale_hours):
        return HospitalIntegrationStatus.STALE, "Stale (>6h) — verify manually"

    if hospital.capacity_status == HospitalCapacityStatus.UNKNOWN or hospital.er_beds_available is None:
        return hospital.integration_status, "Unknown"

    er_str = f"ER {hospital.er_beds_available}/{hospital.er_beds_total or '?'}"
    icu_str = (
        f"ICU {hospital.icu_beds_available}/{hospital.icu_beds_total or '?'}"
        if hospital.icu_beds_available is not None
        else "ICU Unknown"
    )
    prefix = "Verified" if hospital.integration_status == HospitalIntegrationStatus.VERIFIED else "Self-reported"
    return hospital.integration_status, f"{prefix}: {er_str} · {icu_str}"


async def rank_hospitals_for_incident(
    incident: Incident,
    hospitals: list[Hospital],
    *,
    required_capability: str | None = None,
) -> list[dict]:
    ranked: list[dict] = []

    for h in hospitals:
        effective_status, capacity_label = compute_capacity_label(h)
        route = await compute_route_estimate(incident.latitude, incident.longitude, h.latitude, h.longitude)

        score = 100.0
        reasons: list[str] = [
            f"Route estimate ({route.routing_source}): {route.distance_km} km (~{route.eta_minutes} min)"
        ]
        caveats: list[str] = []

        # Distance/ETA penalty
        score -= min(route.eta_minutes * 1.2, 35.0)

        # Availability honesty check
        if effective_status == HospitalIntegrationStatus.NOT_CONNECTED:
            score -= 25.0
            caveats.append("Hospital integration not connected; bed availability is Unknown.")
        elif effective_status == HospitalIntegrationStatus.STALE:
            score -= 15.0
            caveats.append("Capacity timestamp is stale; confirm readiness manually.")
        elif h.capacity_status == HospitalCapacityStatus.DIVERTING:
            score -= 40.0
            caveats.append("Hospital currently marked DIVERTING.")
        elif h.capacity_status == HospitalCapacityStatus.ACCEPTING:
            score += 15.0
            reasons.append(capacity_label)
        elif h.capacity_status == HospitalCapacityStatus.LIMITED:
            score += 5.0
            reasons.append(capacity_label)

        if h.er_beds_available is not None and h.er_beds_available > 0:
            score += min(h.er_beds_available * 1.5, 12.0)
        elif h.er_beds_available == 0:
            score -= 30.0
            caveats.append("0 available ER beds declared.")

        # Capability matching
        avail_caps = [c for c in (h.capabilities or []) if c.is_available]
        if required_capability:
            matched = [
                c
                for c in avail_caps
                if required_capability.lower() in c.department_name.lower()
                or any(required_capability.lower() in s.lower() for s in (c.specialists_available or []))
            ]
            if matched:
                score += 20.0
                reasons.append(f"Declared matching capability: {matched[0].department_name}")
            else:
                score -= 10.0
                caveats.append(f"No verified active '{required_capability}' capability declared.")
        elif avail_caps:
            reasons.append(f"Declared departments: {', '.join(c.department_name for c in avail_caps[:3])}")

        if h.is_simulated:
            caveats.append("SIMULATED demo facility — not live clinical capacity.")

        ranked.append(
            {
                "hospital": h,
                "effective_status": effective_status,
                "display_capacity_label": capacity_label,
                "score": round(score, 1),
                "routing_source": route.routing_source,
                "estimated_distance_km": route.distance_km,
                "estimated_eta_minutes": route.eta_minutes,
                "route_geometry": route.geometry,
                "is_estimate": True,
                "reasons": reasons,
                "caveats": caveats,
            }
        )

    ranked.sort(key=lambda item: item["score"], reverse=True)
    return ranked
