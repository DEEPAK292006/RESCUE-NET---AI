from collections import Counter

from app.core.security import require_roles
from app.db.models import (
    AmbulanceAssignment,
    EmergencyNotification,
    HospitalNotification,
    Incident,
    Profile,
    UserRole,
)
from app.db.session import get_db
from app.services.ai_bridge import get_model_health_info
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview")
async def analytics_overview(
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.HOSPITAL_STAFF, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    incidents = list((await db.execute(select(Incident))).scalars().all())
    assignments = list((await db.execute(select(AmbulanceAssignment))).scalars().all())
    hosp_notifs = list((await db.execute(select(HospitalNotification))).scalars().all())
    emerg_notifs = list((await db.execute(select(EmergencyNotification))).scalars().all())

    status_counts = Counter(i.status.value for i in incidents)
    simulated_count = sum(1 for i in incidents if i.is_simulated)
    measured_count = len(incidents) - simulated_count

    assign_delays_sec: list[float] = []
    inc_by_id = {i.id: i for i in incidents}
    for a in assignments:
        inc = inc_by_id.get(a.incident_id)
        if inc and a.assigned_at and inc.created_at:
            assign_delays_sec.append(max(0.0, (a.assigned_at - inc.created_at).total_seconds()))

    ack_delays_sec: list[float] = []
    for hn in hosp_notifs:
        if hn.acknowledged_at and hn.created_at:
            ack_delays_sec.append(max(0.0, (hn.acknowledged_at - hn.created_at).total_seconds()))

    notif_status_counts = Counter(n.status.value for n in emerg_notifs)
    ai_health = get_model_health_info()

    return {
        "incidents": {
            "total": len(incidents),
            "measured_count": measured_count,
            "simulated_count": simulated_count,
            "status_distribution": dict(status_counts),
            "label": "Measured + Demo/Simulated (see counts)",
        },
        "timings": {
            "avg_assignment_seconds": round(sum(assign_delays_sec) / len(assign_delays_sec), 1)
            if assign_delays_sec
            else None,
            "avg_hospital_ack_seconds": round(sum(ack_delays_sec) / len(ack_delays_sec), 1) if ack_delays_sec else None,
            "sample_sizes": {
                "assignments": len(assign_delays_sec),
                "hospital_acks": len(ack_delays_sec),
            },
            "label": "Measured from stored event timestamps",
        },
        "notifications": {
            "emergency_delivery_distribution": dict(notif_status_counts),
            "hospital_notifications_total": len(hosp_notifs),
            "label": "Measured",
        },
        "ai_model": {
            "model_name": ai_health["model_name"],
            "model_version": ai_health["model_version"],
            "evaluation_summary": ai_health["evaluation_summary"],
            "label": "Model-evaluation (synthetic/controlled validation split)",
        },
    }
