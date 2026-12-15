from app.core.security import get_current_user, require_roles
from app.db.models import AiPrediction, Incident, Profile, SensorEvent, UserRole
from app.db.session import get_db
from app.schemas.contracts import DetectCrashRequest, DetectCrashResponse
from app.services.ai_bridge import evaluate_sensor_window, get_model_health_info
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/ai", tags=["AI"])


@router.post("/detect", response_model=DetectCrashResponse)
async def detect_crash(
    payload: DetectCrashRequest,
    _: Profile = Depends(require_roles(UserRole.CITIZEN, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
):
    result = evaluate_sensor_window(
        [s.model_dump() for s in payload.samples],
        sampling_hz=payload.sampling_hz,
    )
    return DetectCrashResponse(**result)


@router.post("/evaluate-incident/{incident_id}", response_model=DetectCrashResponse)
async def evaluate_incident(
    incident_id: str,
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    sensor = (
        await db.execute(
            select(SensorEvent)
            .where(SensorEvent.incident_id == incident_id)
            .order_by(SensorEvent.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if sensor is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No recorded sensor evidence attached to this incident",
        )
    result = evaluate_sensor_window(sensor.samples_payload, sampling_hz=sensor.sampling_hz)
    return DetectCrashResponse(**result)


@router.get("/health")
async def ai_health(_: Profile = Depends(get_current_user)):
    return get_model_health_info()


@router.post("/summary/{incident_id}")
async def evidence_grounded_summary(
    incident_id: str,
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.HOSPITAL_STAFF, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    incident = (await db.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    pred = (
        await db.execute(
            select(AiPrediction)
            .where(AiPrediction.incident_id == incident_id)
            .order_by(AiPrediction.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    lines = [
        f"Incident {incident.id} ({'SIMULATED' if incident.is_simulated else 'LIVE'}): status={incident.status.value}, severity={incident.severity.value}.",
        f"Reported via {incident.detection_source.value} at ({incident.latitude:.5f}, {incident.longitude:.5f}).",
    ]
    if pred:
        lines.append(
            f"AI evidence: {pred.predicted_class.value} (p={pred.confidence_score:.2f}, gate={'passed' if pred.impact_gate_passed else 'not passed'}) — {pred.explanation_summary}"
        )
    else:
        lines.append("No sensor AI prediction attached (manual SOS or coordinator report).")

    return {
        "incident_id": incident.id,
        "summary": " ".join(lines),
        "is_simulated": incident.is_simulated,
        "disclaimer": "Deterministic evidence summary only. Does not provide medical diagnosis.",
    }
