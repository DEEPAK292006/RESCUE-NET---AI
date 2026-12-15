from typing import Any

from app.db.models import IdempotencyRecord
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


async def get_idempotent_response(
    db: AsyncSession,
    *,
    key: str | None,
    endpoint: str,
    actor_id: str,
) -> dict[str, Any] | None:
    if not key:
        return None
    res = await db.execute(select(IdempotencyRecord).where(IdempotencyRecord.key == key))
    existing = res.scalar_one_or_none()
    if existing is None:
        return None
    if existing.endpoint != endpoint or existing.actor_id != actor_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Idempotency-Key already used for a different operation or actor",
        )
    return existing.response_body


async def store_idempotent_response(
    db: AsyncSession,
    *,
    key: str | None,
    endpoint: str,
    actor_id: str,
    status_code: int,
    body: dict[str, Any],
) -> None:
    if not key:
        return
    db.add(
        IdempotencyRecord(
            key=key,
            endpoint=endpoint,
            actor_id=actor_id,
            response_status=status_code,
            response_body=body,
        )
    )
