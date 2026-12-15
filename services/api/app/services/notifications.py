from datetime import datetime, timezone

from app.core.config import get_settings
from app.db.models import EmergencyNotification, NotificationStatus
from sqlalchemy.ext.asyncio import AsyncSession


async def dispatch_emergency_notification(
    db: AsyncSession,
    *,
    incident_id: str,
    channel: str,
    destination: str,
    payload: dict,
    is_simulated: bool,
    recipient_profile_id: str | None = None,
    recipient_contact_id: str | None = None,
) -> EmergencyNotification:
    settings = get_settings()
    # Hard safety guard: never dispatch real external SMS/calls in demo or simulated incidents.
    if settings.demo_mode or is_simulated or (channel == "sms" and settings.sms_provider == "disabled"):
        status = NotificationStatus.SUPPRESSED_DEMO if (settings.demo_mode or is_simulated) else NotificationStatus.SENT
    else:
        status = NotificationStatus.SENT

    notif = EmergencyNotification(
        incident_id=incident_id,
        recipient_profile_id=recipient_profile_id,
        recipient_contact_id=recipient_contact_id,
        channel=channel,
        destination=destination,
        status=status,
        payload=payload,
        is_simulated=is_simulated,
        sent_at=datetime.now(timezone.utc),
    )
    db.add(notif)
    return notif
