from datetime import datetime, timezone

from app.core.security import get_current_user, require_roles
from app.db.models import (
    Hospital,
    HospitalCapability,
    HospitalIntegrationStatus,
    HospitalNotification,
    Incident,
    IncidentStatus,
    IncidentTimeline,
    NotificationStatus,
    Profile,
    UserRole,
)
from app.db.session import get_db
from app.schemas.contracts import (
    AcknowledgeHospitalRequest,
    HospitalCapabilityOut,
    HospitalNotificationOut,
    HospitalOut,
    HospitalRecommendationOut,
    NotifyHospitalRequest,
    RouteGeometryOut,
    UpdateHospitalReadinessRequest,
)
from app.services.audit import record_audit
from app.services.hospital_matching import compute_capacity_label, rank_hospitals_for_incident
from app.services.idempotency import get_idempotent_response, store_idempotent_response
from app.services.realtime import realtime_hub
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/hospitals", tags=["Hospitals"])


def _hospital_to_out(h: Hospital) -> HospitalOut:
    eff_status, label = compute_capacity_label(h)
    return HospitalOut(
        id=h.id,
        name=h.name,
        address=h.address,
        city=h.city,
        latitude=h.latitude,
        longitude=h.longitude,
        contact_phone=h.contact_phone,
        contact_email=h.contact_email,
        integration_status=eff_status,
        capacity_status=h.capacity_status,
        er_beds_total=h.er_beds_total,
        er_beds_available=h.er_beds_available,
        icu_beds_total=h.icu_beds_total,
        icu_beds_available=h.icu_beds_available,
        capacity_updated_at=h.capacity_updated_at,
        display_capacity_label=label,
        is_simulated=h.is_simulated,
        capabilities=[HospitalCapabilityOut.model_validate(c, from_attributes=True) for c in (h.capabilities or [])],
    )


@router.get("", response_model=list[HospitalOut])
async def list_hospitals(
    _: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Hospital).order_by(Hospital.name.asc()))
    return [_hospital_to_out(h) for h in res.scalars().all()]


@router.get("/recommend", response_model=list[HospitalRecommendationOut])
async def recommend_hospitals(
    incident_id: str = Query(...),
    required_capability: str | None = Query(default=None),
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    incident = (await db.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    hospitals = list((await db.execute(select(Hospital))).scalars().all())
    ranked = await rank_hospitals_for_incident(incident, hospitals, required_capability=required_capability)
    return [
        HospitalRecommendationOut(
            hospital=_hospital_to_out(item["hospital"]),
            score=item["score"],
            routing_source=item["routing_source"],
            estimated_distance_km=item["estimated_distance_km"],
            estimated_eta_minutes=item["estimated_eta_minutes"],
            route_geometry=RouteGeometryOut(**item["route_geometry"]) if item["route_geometry"] else None,
            reasons=item["reasons"],
            caveats=item["caveats"],
        )
        for item in ranked
    ]


@router.get("/notifications", response_model=list[HospitalNotificationOut])
async def list_hospital_notifications(
    hospital_id: str | None = Query(default=None),
    user: Profile = Depends(
        require_roles(UserRole.HOSPITAL_STAFF, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(HospitalNotification).order_by(HospitalNotification.created_at.desc())
    if user.role == UserRole.HOSPITAL_STAFF:
        if not user.hospital_id:
            return []
        stmt = stmt.where(HospitalNotification.hospital_id == user.hospital_id)
    elif hospital_id:
        stmt = stmt.where(HospitalNotification.hospital_id == hospital_id)

    res = await db.execute(stmt)
    out: list[HospitalNotificationOut] = []
    for n in res.scalars().all():
        hosp = (await db.execute(select(Hospital).where(Hospital.id == n.hospital_id))).scalar_one_or_none()
        out.append(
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
    return out


@router.get("/{hospital_id}/capabilities", response_model=list[HospitalCapabilityOut])
async def get_hospital_capabilities(
    hospital_id: str,
    _: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(HospitalCapability).where(HospitalCapability.hospital_id == hospital_id))
    return [HospitalCapabilityOut.model_validate(c, from_attributes=True) for c in res.scalars().all()]


@router.post("/notify", response_model=HospitalNotificationOut, status_code=status.HTTP_201_CREATED)
async def notify_hospital(
    payload: NotifyHospitalRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    cached = await get_idempotent_response(db, key=idempotency_key, endpoint="POST:/hospitals/notify", actor_id=user.id)
    if cached is not None:
        return HospitalNotificationOut.model_validate(cached)

    incident = (await db.execute(select(Incident).where(Incident.id == payload.incident_id))).scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    hospital = (await db.execute(select(Hospital).where(Hospital.id == payload.hospital_id))).scalar_one_or_none()
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")

    notif = HospitalNotification(
        incident_id=incident.id,
        hospital_id=hospital.id,
        sent_by=user.id,
        status=NotificationStatus.SENT,
        estimated_arrival_minutes=payload.estimated_arrival_minutes,
        readiness_notes=payload.readiness_notes,
        is_simulated=incident.is_simulated or hospital.is_simulated,
    )
    db.add(notif)
    if incident.status in (
        IncidentStatus.ACTIVE_SOS,
        IncidentStatus.EOC_VERIFIED,
        IncidentStatus.AMBULANCE_ASSIGNED,
        IncidentStatus.EN_ROUTE,
        IncidentStatus.TRANSPORTING,
    ):
        incident.status = IncidentStatus.HOSPITAL_NOTIFIED

    db.add(
        IncidentTimeline(
            incident_id=incident.id,
            actor_id=user.id,
            event_type="hospital.notified",
            title=f"Hospital notified: {hospital.name}",
            detail=f"Estimated arrival: {payload.estimated_arrival_minutes or 'TBD'} min",
        )
    )
    await record_audit(
        db,
        actor=user,
        action="hospital.notified",
        resource_type="hospital_notification",
        resource_id=incident.id,
        after_state={"hospital_id": hospital.id, "hospital_name": hospital.name},
    )
    await db.flush()

    out = HospitalNotificationOut(
        id=notif.id,
        incident_id=notif.incident_id,
        hospital_id=notif.hospital_id,
        sent_by=notif.sent_by,
        status=notif.status,
        estimated_arrival_minutes=notif.estimated_arrival_minutes,
        readiness_notes=notif.readiness_notes,
        acknowledged_by=notif.acknowledged_by,
        acknowledged_at=notif.acknowledged_at,
        is_simulated=notif.is_simulated,
        created_at=notif.created_at,
        hospital_name=hospital.name,
    )
    await store_idempotent_response(
        db,
        key=idempotency_key,
        endpoint="POST:/hospitals/notify",
        actor_id=user.id,
        status_code=status.HTTP_201_CREATED,
        body=out.model_dump(mode="json"),
    )
    await db.commit()

    await realtime_hub.broadcast(
        event_type="hospital.notified",
        incident_id=incident.id,
        is_simulated=notif.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.post("/notifications/{notif_id}/ack", response_model=HospitalNotificationOut)
async def acknowledge_hospital_notification(
    notif_id: str,
    payload: AcknowledgeHospitalRequest,
    user: Profile = Depends(require_roles(UserRole.HOSPITAL_STAFF, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    notif = (
        await db.execute(select(HospitalNotification).where(HospitalNotification.id == notif_id))
    ).scalar_one_or_none()
    if notif is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")

    if user.role == UserRole.HOSPITAL_STAFF and user.hospital_id != notif.hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Cannot acknowledge another hospital's notification"
        )

    hospital = (await db.execute(select(Hospital).where(Hospital.id == notif.hospital_id))).scalar_one_or_none()
    notif.status = NotificationStatus.ACKNOWLEDGED
    notif.acknowledged_by = user.id
    notif.acknowledged_at = datetime.now(timezone.utc)
    if payload.readiness_notes:
        notif.readiness_notes = payload.readiness_notes

    db.add(
        IncidentTimeline(
            incident_id=notif.incident_id,
            actor_id=user.id,
            event_type="hospital.acknowledged",
            title=f"Hospital acknowledged: {hospital.name if hospital else notif.hospital_id}",
            detail=payload.readiness_notes or "Trauma team notified and preparing intake.",
        )
    )
    await record_audit(
        db,
        actor=user,
        action="hospital.acknowledged",
        resource_type="hospital_notification",
        resource_id=notif.id,
        after_state={"status": "acknowledged", "readiness_notes": notif.readiness_notes},
    )
    await db.commit()
    await db.refresh(notif)

    out = HospitalNotificationOut(
        id=notif.id,
        incident_id=notif.incident_id,
        hospital_id=notif.hospital_id,
        sent_by=notif.sent_by,
        status=notif.status,
        estimated_arrival_minutes=notif.estimated_arrival_minutes,
        readiness_notes=notif.readiness_notes,
        acknowledged_by=notif.acknowledged_by,
        acknowledged_at=notif.acknowledged_at,
        is_simulated=notif.is_simulated,
        created_at=notif.created_at,
        hospital_name=hospital.name if hospital else None,
    )
    await realtime_hub.broadcast(
        event_type="hospital.acknowledged",
        incident_id=notif.incident_id,
        is_simulated=notif.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.patch("/{hospital_id}/readiness", response_model=HospitalOut)
async def update_hospital_readiness(
    hospital_id: str,
    payload: UpdateHospitalReadinessRequest,
    user: Profile = Depends(require_roles(UserRole.HOSPITAL_STAFF, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    if user.role == UserRole.HOSPITAL_STAFF and user.hospital_id != hospital_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot update another hospital's readiness")

    hospital = (await db.execute(select(Hospital).where(Hospital.id == hospital_id))).scalar_one_or_none()
    if hospital is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hospital not found")

    if payload.capacity_status is not None:
        hospital.capacity_status = payload.capacity_status
    if payload.er_beds_available is not None:
        if hospital.er_beds_total is not None and payload.er_beds_available > hospital.er_beds_total:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Available ER beds cannot exceed total ER beds"
            )
        hospital.er_beds_available = payload.er_beds_available
    if payload.icu_beds_available is not None:
        if hospital.icu_beds_total is not None and payload.icu_beds_available > hospital.icu_beds_total:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Available ICU beds cannot exceed total ICU beds"
            )
        hospital.icu_beds_available = payload.icu_beds_available

    hospital.integration_status = HospitalIntegrationStatus.SELF_REPORTED
    hospital.capacity_updated_at = datetime.now(timezone.utc)

    await record_audit(
        db,
        actor=user,
        action="hospital.readiness_updated",
        resource_type="hospital",
        resource_id=hospital.id,
        after_state={
            "capacity_status": hospital.capacity_status.value,
            "er_beds_available": hospital.er_beds_available,
            "icu_beds_available": hospital.icu_beds_available,
        },
    )
    await db.commit()
    await db.refresh(hospital)
    return _hospital_to_out(hospital)
