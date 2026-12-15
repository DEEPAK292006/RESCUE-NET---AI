from app.core.security import require_roles
from app.db.models import AuditLog, Profile, UserRole
from app.db.session import get_db
from app.schemas.contracts import AuditLogOut, UpdateRoleRequest, UserProfileOut
from app.services.audit import record_audit
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/audit-logs", response_model=list[AuditLogOut])
async def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    _: Profile = Depends(require_roles(UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit))
    return list(res.scalars().all())


@router.get("/users", response_model=list[UserProfileOut])
async def list_users(
    _: Profile = Depends(require_roles(UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Profile).order_by(Profile.created_at.desc()))
    return [
        UserProfileOut(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            phone=u.phone,
            role=u.role,
            hospital_id=u.hospital_id,
            blood_type=u.blood_type,
            medical_notes=u.medical_notes,
            is_active=u.is_active,
            is_simulated=u.is_simulated,
            created_at=u.created_at,
            updated_at=u.updated_at,
        )
        for u in res.scalars().all()
    ]


@router.patch("/users/{user_id}/role", response_model=UserProfileOut)
async def update_user_role(
    user_id: str,
    payload: UpdateRoleRequest,
    actor: Profile = Depends(require_roles(UserRole.SYSTEM_ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    target = (await db.execute(select(Profile).where(Profile.id == user_id))).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    old_role = target.role
    target.role = payload.role
    await record_audit(
        db,
        actor=actor,
        action="user.role_updated",
        resource_type="profile",
        resource_id=target.id,
        before_state={"role": old_role.value},
        after_state={"role": target.role.value},
    )
    await db.commit()
    await db.refresh(target)
    return UserProfileOut(
        id=target.id,
        email=target.email,
        full_name=target.full_name,
        phone=target.phone,
        role=target.role,
        hospital_id=target.hospital_id,
        blood_type=target.blood_type,
        medical_notes=target.medical_notes,
        is_active=target.is_active,
        is_simulated=target.is_simulated,
        created_at=target.created_at,
        updated_at=target.updated_at,
    )
