from datetime import datetime, timezone

from app.core.rate_limit import client_rate_key, sos_rate_limiter
from app.core.security import get_current_user, get_operator_ambulance_id, require_roles
from app.db.models import (
    AiPrediction,
    Ambulance,
    AmbulanceAssignment,
    EmergencyContact,
    Hospital,
    HospitalNotification,
    Incident,
    IncidentStatus,
    IncidentTimeline,
    Profile,
    SensorEvent,
    UserRole,
)
from app.db.session import get_db
from app.schemas.contracts import (
    AiPredictionOut,
    AmbulanceAssignmentOut,
    AmbulanceOut,
    CreateIncidentRequest,
    HospitalNotificationOut,
    IncidentDetailOut,
    IncidentOut,
    IncidentTimelineOut,
    UpdateIncidentStatusRequest,
)
from app.services.ai_bridge import evaluate_sensor_window
from app.services.audit import record_audit
from app.services.idempotency import get_idempotent_response, store_idempotent_response
from app.services.notifications import dispatch_emergency_notification
from app.services.realtime import realtime_hub
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/incidents", tags=["Incidents"])


def _incident_to_out(inc: Incident) -> IncidentOut:
    return IncidentOut(
        id=inc.id,
        reporter_id=inc.reporter_id,
        idempotency_key=inc.idempotency_key,
        status=inc.status,
        severity=inc.severity,
        detection_source=inc.detection_source,
        latitude=inc.latitude,
        longitude=inc.longitude,
        location_accuracy_m=inc.location_accuracy_m,
        location_label=inc.location_label,
        description=inc.description,
        is_simulated=inc.is_simulated,
        confirmed_at=inc.confirmed_at,
        completed_at=inc.completed_at,
        created_at=inc.created_at,
        updated_at=inc.updated_at,
    )


async def _ensure_incident_access(db: AsyncSession, user: Profile, incident: Incident) -> None:
    if user.role in (UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN):
        return
    if user.role == UserRole.CITIZEN and incident.reporter_id == user.id:
        return
    if user.role == UserRole.AMBULANCE_OPERATOR:
        amb_id = await get_operator_ambulance_id(db, user.id)
        if amb_id:
            assigned = await db.execute(
                select(AmbulanceAssignment.id).where(
                    AmbulanceAssignment.incident_id == incident.id,
                    AmbulanceAssignment.ambulance_id == amb_id,
                )
            )
            if assigned.scalar_one_or_none() is not None:
                return
    if user.role == UserRole.HOSPITAL_STAFF and user.hospital_id:
        notified = await db.execute(
            select(HospitalNotification.id).where(
                HospitalNotification.incident_id == incident.id,
                HospitalNotification.hospital_id == user.hospital_id,
            )
        )
        if notified.scalar_one_or_none() is not None:
            return

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to access this incident")


@router.post("", response_model=IncidentOut, status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: CreateIncidentRequest,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: Profile = Depends(require_roles(UserRole.CITIZEN, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    sos_rate_limiter.check(client_rate_key(request, "create_incident"))

    cached = await get_idempotent_response(db, key=idempotency_key, endpoint="POST:/incidents", actor_id=user.id)
    if cached is not None:
        return IncidentOut.model_validate(cached)

    now = datetime.now(timezone.utc)
    incident = Incident(
        reporter_id=user.id,
        idempotency_key=idempotency_key,
        status=IncidentStatus.ACTIVE_SOS,
        severity=payload.severity,
        detection_source=payload.detection_source,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_accuracy_m=payload.location_accuracy_m,
        location_label=payload.location_label,
        description=payload.description,
        is_simulated=payload.is_simulated or user.is_simulated,
        confirmed_at=now,
    )
    db.add(incident)
    await db.flush()

    if payload.samples:
        ai_result = evaluate_sensor_window([s.model_dump() for s in payload.samples], sampling_hz=payload.sampling_hz)
        sensor_event = SensorEvent(
            incident_id=incident.id,
            user_id=user.id,
            sampling_hz=payload.sampling_hz,
            window_size=len(payload.samples),
            peak_linear_accel_mss=ai_result["peak_linear_accel_mss"],
            max_gyro_rps=ai_result["max_gyro_rps"],
            gps_speed_mps=payload.samples[-1].speed_mps,
            samples_payload=[s.model_dump() for s in payload.samples],
        )
        db.add(sensor_event)
        await db.flush()

        db.add(
            AiPrediction(
                incident_id=incident.id,
                sensor_event_id=sensor_event.id,
                model_name=ai_result["model_name"],
                model_version=ai_result["model_version"],
                predicted_class=ai_result["predicted_class"],
                confidence_score=ai_result["confidence_score"],
                class_probabilities=ai_result["class_probabilities"],
                impact_gate_passed=ai_result["impact_gate_passed"],
                consecutive_frames=3 if ai_result["impact_gate_passed"] else 1,
                explanation_summary=ai_result["explanation_summary"],
                limitations_notice=ai_result["limitations_notice"],
                is_simulated=incident.is_simulated,
            )
        )

    db.add(
        IncidentTimeline(
            incident_id=incident.id,
            actor_id=user.id,
            event_type="incident.created",
            title="Emergency incident reported" + (" [SIMULATED]" if incident.is_simulated else ""),
            detail=f"Source: {incident.detection_source.value}, Severity: {incident.severity.value}",
            metadata_json={"latitude": incident.latitude, "longitude": incident.longitude},
        )
    )

    contacts_res = await db.execute(select(EmergencyContact).where(EmergencyContact.user_id == user.id))
    for contact in contacts_res.scalars().all():
        await dispatch_emergency_notification(
            db,
            incident_id=incident.id,
            channel="sms",
            destination=contact.phone,
            recipient_contact_id=contact.id,
            is_simulated=incident.is_simulated,
            payload={
                "contact_name": contact.name,
                "latitude": incident.latitude,
                "longitude": incident.longitude,
                "is_simulated": incident.is_simulated,
            },
        )

    await record_audit(
        db,
        actor=user,
        action="incident.created",
        resource_type="incident",
        resource_id=incident.id,
        after_state={"status": incident.status.value, "is_simulated": incident.is_simulated},
        ip_address=request.client.host if request.client else None,
    )

    out = _incident_to_out(incident)
    await store_idempotent_response(
        db,
        key=idempotency_key,
        endpoint="POST:/incidents",
        actor_id=user.id,
        status_code=status.HTTP_201_CREATED,
        body=out.model_dump(mode="json"),
    )
    await db.commit()

    # Persist-before-broadcast guarantee
    await realtime_hub.broadcast(
        event_type="incident.created",
        incident_id=incident.id,
        is_simulated=incident.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.get("", response_model=list[IncidentOut])
async def list_incidents(
    status_filter: IncidentStatus | None = Query(default=None, alias="status"),
    is_simulated: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Incident).order_by(Incident.created_at.desc())

    if user.role == UserRole.CITIZEN:
        stmt = stmt.where(Incident.reporter_id == user.id)
    elif user.role == UserRole.AMBULANCE_OPERATOR:
        amb_id = await get_operator_ambulance_id(db, user.id)
        if not amb_id:
            return []
        stmt = stmt.join(AmbulanceAssignment, AmbulanceAssignment.incident_id == Incident.id).where(
            AmbulanceAssignment.ambulance_id == amb_id
        )
    elif user.role == UserRole.HOSPITAL_STAFF:
        if not user.hospital_id:
            return []
        stmt = stmt.join(HospitalNotification, HospitalNotification.incident_id == Incident.id).where(
            HospitalNotification.hospital_id == user.hospital_id
        )

    if status_filter is not None:
        stmt = stmt.where(Incident.status == status_filter)
    if is_simulated is not None:
        stmt = stmt.where(Incident.is_simulated == is_simulated)
    if search:
        like_term = f"%{search.strip()}%"
        stmt = stmt.where((Incident.location_label.ilike(like_term)) | (Incident.description.ilike(like_term)))

    res = await db.execute(stmt)
    incidents = list(res.scalars().unique().all())
    return [_incident_to_out(i) for i in incidents]


@router.get("/{incident_id}", response_model=IncidentDetailOut)
async def get_incident_detail(
    incident_id: str,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Incident).where(Incident.id == incident_id))
    incident = res.scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    await _ensure_incident_access(db, user, incident)

    preds_res = await db.execute(
        select(AiPrediction).where(AiPrediction.incident_id == incident_id).order_by(AiPrediction.created_at.desc())
    )
    assign_res = await db.execute(
        select(AmbulanceAssignment)
        .where(AmbulanceAssignment.incident_id == incident_id)
        .order_by(AmbulanceAssignment.assigned_at.desc())
    )
    assignments_out: list[AmbulanceAssignmentOut] = []
    for a in assign_res.scalars().all():
        amb = (await db.execute(select(Ambulance).where(Ambulance.id == a.ambulance_id))).scalar_one_or_none()
        assignments_out.append(
            AmbulanceAssignmentOut(
                id=a.id,
                incident_id=a.incident_id,
                ambulance_id=a.ambulance_id,
                assigned_by=a.assigned_by,
                status=a.status,
                routing_source=a.routing_source,
                estimated_distance_km=a.estimated_distance_km,
                estimated_eta_minutes=a.estimated_eta_minutes,
                route_geometry=a.route_geometry,
                is_estimate=a.is_estimate,
                is_simulated=a.is_simulated,
                assigned_at=a.assigned_at,
                arrived_at=a.arrived_at,
                completed_at=a.completed_at,
                ambulance=AmbulanceOut.model_validate(amb, from_attributes=True) if amb else None,
            )
        )

    notif_res = await db.execute(
        select(HospitalNotification)
        .where(HospitalNotification.incident_id == incident_id)
        .order_by(HospitalNotification.created_at.desc())
    )
    notifs_out: list[HospitalNotificationOut] = []
    for n in notif_res.scalars().all():
        hosp = (await db.execute(select(Hospital).where(Hospital.id == n.hospital_id))).scalar_one_or_none()
        notifs_out.append(
            HospitalNotificationOut(
                id=n.id,
                incident_id=n.incident_id,
                hospital_id=n.hospital_id,
                sent_by=n.sent_by,
                status=n.status,
                estimated_arrival_minutes=n.estimated_arrival_minutes,
                readiness_notes=n.readiness_notes,
                acknowledged_by=n.acknowledged_by,
                acknowledged_at=n.acknowledged_at,
                is_simulated=n.is_simulated,
                created_at=n.created_at,
                hospital_name=hosp.name if hosp else None,
            )
        )

    timeline_res = await db.execute(
        select(IncidentTimeline)
        .where(IncidentTimeline.incident_id == incident_id)
        .order_by(IncidentTimeline.created_at.asc())
    )
    timeline_out = [
        IncidentTimelineOut(
            id=t.id,
            incident_id=t.incident_id,
            actor_id=t.actor_id,
            event_type=t.event_type,
            title=t.title,
            detail=t.detail,
            metadata=t.metadata_json,
            created_at=t.created_at,
        )
        for t in timeline_res.scalars().all()
    ]

    return IncidentDetailOut(
        incident=_incident_to_out(incident),
        ai_predictions=[AiPredictionOut.model_validate(p, from_attributes=True) for p in preds_res.scalars().all()],
        assignments=assignments_out,
        hospital_notifications=notifs_out,
        timeline=timeline_out,
    )


@router.patch("/{incident_id}/status", response_model=IncidentOut)
async def update_incident_status(
    incident_id: str,
    payload: UpdateIncidentStatusRequest,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Incident).where(Incident.id == incident_id))
    incident = res.scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    # Role-based transition enforcement
    if user.role == UserRole.CITIZEN:
        if incident.reporter_id != user.id or payload.status not in (
            IncidentStatus.DISMISSED_SAFE,
            IncidentStatus.CANCELLED,
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Citizens may only dismiss/cancel own pending incidents"
            )
    elif user.role == UserRole.HOSPITAL_STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Hospital staff should acknowledge notifications instead"
        )
    elif user.role == UserRole.AMBULANCE_OPERATOR:
        await _ensure_incident_access(db, user, incident)

    old_status = incident.status
    incident.status = payload.status
    if payload.status == IncidentStatus.COMPLETED:
        incident.completed_at = datetime.now(timezone.utc)

    db.add(
        IncidentTimeline(
            incident_id=incident.id,
            actor_id=user.id,
            event_type="incident.status_updated",
            title=f"Status updated to {payload.status.value}",
            detail=payload.note or f"Changed from {old_status.value} to {payload.status.value}",
        )
    )
    await record_audit(
        db,
        actor=user,
        action="incident.status_updated",
        resource_type="incident",
        resource_id=incident.id,
        before_state={"status": old_status.value},
        after_state={"status": payload.status.value},
    )
    await db.commit()
    await db.refresh(incident)

    out = _incident_to_out(incident)
    await realtime_hub.broadcast(
        event_type="incident.updated",
        incident_id=incident.id,
        is_simulated=incident.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.get("/{incident_id}/timeline", response_model=list[IncidentTimelineOut])
async def get_incident_timeline(
    incident_id: str,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Incident).where(Incident.id == incident_id))
    incident = res.scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    await _ensure_incident_access(db, user, incident)

    t_res = await db.execute(
        select(IncidentTimeline)
        .where(IncidentTimeline.incident_id == incident_id)
        .order_by(IncidentTimeline.created_at.asc())
    )
    return [
        IncidentTimelineOut(
            id=t.id,
            incident_id=t.incident_id,
            actor_id=t.actor_id,
            event_type=t.event_type,
            title=t.title,
            detail=t.detail,
            metadata=t.metadata_json,
            created_at=t.created_at,
        )
        for t in t_res.scalars().all()
    ]
