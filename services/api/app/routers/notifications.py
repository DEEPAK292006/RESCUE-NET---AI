from datetime import datetime, timezone

from app.core.security import get_current_user, require_roles
from app.db.models import (
    DeviceRegistration,
    EmergencyNotification,
    Incident,
    NotificationStatus,
    Profile,
    UserRole,
)
from app.db.session import get_db
from app.schemas.contracts import RegisterDeviceRequest, SendNotificationRequest
from app.services.notifications import dispatch_emergency_notification
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.post("/register-device", status_code=status.HTTP_201_CREATED)
async def register_device(
    payload: RegisterDeviceRequest,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = (
        await db.execute(
            select(DeviceRegistration).where(
                DeviceRegistration.user_id == user.id,
                DeviceRegistration.push_token == payload.push_token,
            )
        )
    ).scalar_one_or_none()
    if existing:
        existing.last_seen_at = datetime.now(timezone.utc)
        existing.app_version = payload.app_version
        existing.sensor_capabilities = payload.sensor_capabilities
        existing.is_active = True
        await db.commit()
        return {"id": existing.id, "registered": True, "updated": True}

    reg = DeviceRegistration(
        user_id=user.id,
        platform=payload.platform,
        push_token=payload.push_token,
        app_version=payload.app_version,
        sensor_capabilities=payload.sensor_capabilities,
    )
    db.add(reg)
    await db.commit()
    await db.refresh(reg)
    return {"id": reg.id, "registered": True, "updated": False}


@router.post("/send", status_code=status.HTTP_201_CREATED)
async def send_notification(
    payload: SendNotificationRequest,
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    incident = (await db.execute(select(Incident).where(Incident.id == payload.incident_id))).scalar_one_or_none()
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    notif = await dispatch_emergency_notification(
        db,
        incident_id=incident.id,
        channel=payload.channel,
        destination=payload.destination,
        payload={"message": payload.message},
        is_simulated=incident.is_simulated,
    )
    await db.commit()
    await db.refresh(notif)
    return {
        "id": notif.id,
        "incident_id": notif.incident_id,
        "channel": notif.channel,
        "status": notif.status.value,
        "is_simulated": notif.is_simulated,
    }


@router.get("/history")
async def notification_history(
    incident_id: str | None = Query(default=None),
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(EmergencyNotification).order_by(EmergencyNotification.created_at.desc())
    if user.role not in (UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN):
        stmt = stmt.where(EmergencyNotification.recipient_profile_id == user.id)
    if incident_id:
        stmt = stmt.where(EmergencyNotification.incident_id == incident_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [
        {
            "id": r.id,
            "incident_id": r.incident_id,
            "channel": r.channel,
            "destination": r.destination,
            "status": r.status.value,
            "retry_count": r.retry_count,
            "is_simulated": r.is_simulated,
            "sent_at": r.sent_at,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/{notif_id}/retry")
async def retry_notification(
    notif_id: str,
    _: Profile = Depends(require_roles(UserRole.EMERGENCY_COORDINATOR, UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    notif = (
        await db.execute(select(EmergencyNotification).where(EmergencyNotification.id == notif_id))
    ).scalar_one_or_none()
    if notif is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notif.retry_count += 1
    notif.status = NotificationStatus.SUPPRESSED_DEMO if notif.is_simulated else NotificationStatus.SENT
    notif.sent_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": notif.id, "status": notif.status.value, "retry_count": notif.retry_count}
