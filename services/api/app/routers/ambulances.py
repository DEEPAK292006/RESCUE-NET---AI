from datetime import datetime, timezone

from app.core.security import get_operator_ambulance_id, require_roles
from app.db.models import (
    Ambulance,
    AmbulanceAssignment,
    AmbulanceStatus,
    AssignmentStatus,
    Incident,
    IncidentStatus,
    IncidentTimeline,
    Profile,
    UserRole,
)
from app.db.session import get_db
from app.schemas.contracts import (
    AmbulanceAssignmentOut,
    AmbulanceOut,
    AmbulanceRecommendationOut,
    AssignAmbulanceRequest,
    RouteGeometryOut,
    UpdateAmbulanceLocationRequest,
    UpdateAmbulanceStatusRequest,
)
from app.services.audit import record_audit
from app.services.idempotency import get_idempotent_response, store_idempotent_response
from app.services.realtime import realtime_hub
from app.services.routing import compute_route_estimate
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/ambulances", tags=["Ambulances"])


@router.get("", response_model=list[AmbulanceOut])
async def list_ambulances(
    user: Profile = Depends(
        require_roles(UserRole.AMBULANCE_OPERATOR, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Ambulance).order_by(Ambulance.unit_code.asc())
    if user.role == UserRole.AMBULANCE_OPERATOR:
        amb_id = await get_operator_ambulance_id(db, user.id)
        if not amb_id:
            return []
        stmt = stmt.where(Ambulance.id == amb_id)
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.get("/available", response_model=list[AmbulanceOut])
async def list_available_ambulances(
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Ambulance).where(Ambulance.status == AmbulanceStatus.AVAILABLE).order_by(Ambulance.unit_code.asc())
    )
    return list(res.scalars().all())


@router.get("/recommend", response_model=list[AmbulanceRecommendationOut])
async def recommend_ambulances(
    incident_id: str = Query(...),
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    inc_res = await db.execute(select(Incident).where(Incident.id == incident_id))
    incident = inc_res.scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    amb_res = await db.execute(select(Ambulance).where(Ambulance.status == AmbulanceStatus.AVAILABLE))
    available = list(amb_res.scalars().all())

    recommendations: list[AmbulanceRecommendationOut] = []
    for amb in available:
        if amb.current_latitude is None or amb.current_longitude is None:
            continue
        route = await compute_route_estimate(
            amb.current_latitude, amb.current_longitude, incident.latitude, incident.longitude
        )
        notes = [f"Unit type: {amb.vehicle_type}"]
        if route.routing_source == "straight_line_fallback":
            notes.append("Routing API unavailable; straight-line fallback estimate used (no traffic data)")
        else:
            notes.append("Road route & ETA estimated via OSRM (no live traffic)")
        if amb.is_simulated:
            notes.append("SIMULATED unit (Demo Mode)")

        recommendations.append(
            AmbulanceRecommendationOut(
                ambulance=AmbulanceOut.model_validate(amb, from_attributes=True),
                routing_source=route.routing_source,
                estimated_distance_km=route.distance_km,
                estimated_eta_minutes=route.eta_minutes,
                route_geometry=RouteGeometryOut(**route.geometry) if route.geometry else None,
                suitability_notes=notes,
            )
        )

    recommendations.sort(key=lambda r: (r.estimated_eta_minutes, r.estimated_distance_km))
    return recommendations


@router.post("/assign", response_model=AmbulanceAssignmentOut, status_code=status.HTTP_201_CREATED)
async def assign_ambulance(
    payload: AssignAmbulanceRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    cached = await get_idempotent_response(
        db, key=idempotency_key, endpoint="POST:/ambulances/assign", actor_id=user.id
    )
    if cached is not None:
        return AmbulanceAssignmentOut.model_validate(cached)

    incident = (await db.execute(select(Incident).where(Incident.id == payload.incident_id))).scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    ambulance = (await db.execute(select(Ambulance).where(Ambulance.id == payload.ambulance_id))).scalar_one_or_none()
    if ambulance is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ambulance not found")
    if ambulance.status != AmbulanceStatus.AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=f"Ambulance is {ambulance.status.value}, not available"
        )

    route = await compute_route_estimate(
        ambulance.current_latitude or incident.latitude,
        ambulance.current_longitude or incident.longitude,
        incident.latitude,
        incident.longitude,
    )

    assignment = AmbulanceAssignment(
        incident_id=incident.id,
        ambulance_id=ambulance.id,
        assigned_by=user.id,
        status=AssignmentStatus.ASSIGNED,
        routing_source=payload.routing_source or route.routing_source,
        estimated_distance_km=payload.estimated_distance_km
        if payload.estimated_distance_km is not None
        else route.distance_km,
        estimated_eta_minutes=payload.estimated_eta_minutes
        if payload.estimated_eta_minutes is not None
        else route.eta_minutes,
        route_geometry=route.geometry,
        is_estimate=True,
        is_simulated=incident.is_simulated or ambulance.is_simulated,
    )
    db.add(assignment)
    ambulance.status = AmbulanceStatus.ASSIGNED
    incident.status = IncidentStatus.AMBULANCE_ASSIGNED

    db.add(
        IncidentTimeline(
            incident_id=incident.id,
            actor_id=user.id,
            event_type="ambulance.assigned",
            title=f"Ambulance {ambulance.unit_code} assigned",
            detail=f"Confirmed by coordinator {user.full_name}. Estimated ETA: {assignment.estimated_eta_minutes} min ({assignment.routing_source}).",
            metadata_json={"ambulance_id": ambulance.id, "eta_minutes": assignment.estimated_eta_minutes},
        )
    )
    await record_audit(
        db,
        actor=user,
        action="ambulance.assigned",
        resource_type="ambulance_assignment",
        resource_id=incident.id,
        after_state={"ambulance_id": ambulance.id, "unit_code": ambulance.unit_code},
    )
    await db.flush()

    out = AmbulanceAssignmentOut(
        id=assignment.id,
        incident_id=assignment.incident_id,
        ambulance_id=assignment.ambulance_id,
        assigned_by=assignment.assigned_by,
        status=assignment.status,
        routing_source=assignment.routing_source,
        estimated_distance_km=assignment.estimated_distance_km,
        estimated_eta_minutes=assignment.estimated_eta_minutes,
        route_geometry=assignment.route_geometry,
        is_estimate=assignment.is_estimate,
        is_simulated=assignment.is_simulated,
        assigned_at=assignment.assigned_at,
        arrived_at=assignment.arrived_at,
        completed_at=assignment.completed_at,
        ambulance=AmbulanceOut.model_validate(ambulance, from_attributes=True),
    )
    await store_idempotent_response(
        db,
        key=idempotency_key,
        endpoint="POST:/ambulances/assign",
        actor_id=user.id,
        status_code=status.HTTP_201_CREATED,
        body=out.model_dump(mode="json"),
    )
    await db.commit()

    await realtime_hub.broadcast(
        event_type="ambulance.assigned",
        incident_id=incident.id,
        is_simulated=assignment.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.patch("/{ambulance_id}/status", response_model=AmbulanceOut)
async def update_ambulance_status(
    ambulance_id: str,
    payload: UpdateAmbulanceStatusRequest,
    user: Profile = Depends(
        require_roles(UserRole.AMBULANCE_OPERATOR, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
):
    ambulance = (await db.execute(select(Ambulance).where(Ambulance.id == ambulance_id))).scalar_one_or_none()
    if ambulance is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ambulance not found")

    if user.role == UserRole.AMBULANCE_OPERATOR:
        own_amb_id = await get_operator_ambulance_id(db, user.id)
        if own_amb_id != ambulance_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Operators may only update their own unit"
            )

    old_status = ambulance.status
    ambulance.status = payload.status

    active_assignment = None
    if payload.incident_id:
        active_assignment = (
            await db.execute(
                select(AmbulanceAssignment).where(
                    AmbulanceAssignment.ambulance_id == ambulance_id,
                    AmbulanceAssignment.incident_id == payload.incident_id,
                )
            )
        ).scalar_one_or_none()
    else:
        active_assignment = (
            await db.execute(
                select(AmbulanceAssignment)
                .where(
                    AmbulanceAssignment.ambulance_id == ambulance_id,
                    AmbulanceAssignment.status.notin_([AssignmentStatus.COMPLETED, AssignmentStatus.CANCELLED]),
                )
                .order_by(AmbulanceAssignment.assigned_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    incident_id_for_event: str | None = None
    if active_assignment:
        incident_id_for_event = active_assignment.incident_id
        incident = (
            await db.execute(select(Incident).where(Incident.id == active_assignment.incident_id))
        ).scalar_one_or_none()
        now = datetime.now(timezone.utc)
        mapping = {
            AmbulanceStatus.EN_ROUTE: (AssignmentStatus.EN_ROUTE, IncidentStatus.EN_ROUTE),
            AmbulanceStatus.ARRIVED_AT_INCIDENT: (AssignmentStatus.ARRIVED_AT_INCIDENT, IncidentStatus.ARRIVED),
            AmbulanceStatus.TRANSPORTING: (AssignmentStatus.TRANSPORTING, IncidentStatus.TRANSPORTING),
            AmbulanceStatus.COMPLETED: (AssignmentStatus.COMPLETED, IncidentStatus.COMPLETED),
        }
        if payload.status in mapping:
            a_stat, i_stat = mapping[payload.status]
            active_assignment.status = a_stat
            if payload.status == AmbulanceStatus.ARRIVED_AT_INCIDENT:
                active_assignment.arrived_at = now
            if payload.status == AmbulanceStatus.COMPLETED:
                active_assignment.completed_at = now
                ambulance.status = AmbulanceStatus.AVAILABLE
            if incident:
                incident.status = i_stat
                if i_stat == IncidentStatus.COMPLETED:
                    incident.completed_at = now

        db.add(
            IncidentTimeline(
                incident_id=active_assignment.incident_id,
                actor_id=user.id,
                event_type="ambulance.status_updated",
                title=f"Ambulance {ambulance.unit_code}: {payload.status.value.replace('_', ' ')}",
                detail=f"Updated by {user.full_name}",
            )
        )

    await record_audit(
        db,
        actor=user,
        action="ambulance.status_updated",
        resource_type="ambulance",
        resource_id=ambulance.id,
        before_state={"status": old_status.value},
        after_state={"status": ambulance.status.value},
    )
    await db.commit()
    await db.refresh(ambulance)

    out = AmbulanceOut.model_validate(ambulance, from_attributes=True)
    await realtime_hub.broadcast(
        event_type="ambulance.status_updated",
        incident_id=incident_id_for_event,
        is_simulated=ambulance.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out


@router.patch("/{ambulance_id}/location", response_model=AmbulanceOut)
async def update_ambulance_location(
    ambulance_id: str,
    payload: UpdateAmbulanceLocationRequest,
    user: Profile = Depends(
        require_roles(UserRole.AMBULANCE_OPERATOR, UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
):
    ambulance = (await db.execute(select(Ambulance).where(Ambulance.id == ambulance_id))).scalar_one_or_none()
    if ambulance is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ambulance not found")

    if user.role == UserRole.AMBULANCE_OPERATOR:
        own_amb_id = await get_operator_ambulance_id(db, user.id)
        if own_amb_id != ambulance_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Operators may only update their own unit"
            )

    ambulance.current_latitude = payload.latitude
    ambulance.current_longitude = payload.longitude
    ambulance.last_location_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(ambulance)

    out = AmbulanceOut.model_validate(ambulance, from_attributes=True)
    await realtime_hub.broadcast(
        event_type="ambulance.location_updated",
        incident_id=None,
        is_simulated=ambulance.is_simulated,
        payload=out.model_dump(mode="json"),
    )
    return out
