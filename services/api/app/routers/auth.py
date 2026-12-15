from app.core.config import get_settings
from app.core.rate_limit import auth_rate_limiter, client_rate_key
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    get_operator_ambulance_id,
    hash_password,
    verify_password,
)
from app.db.models import EmergencyContact, Profile, UserRole
from app.db.session import get_db
from app.schemas.contracts import (
    AuthTokensOut,
    EmergencyContactIn,
    EmergencyContactOut,
    LoginRequest,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    UserProfileOut,
)
from app.services.audit import record_audit
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/auth", tags=["Auth"])


async def _to_profile_out(db: AsyncSession, user: Profile) -> UserProfileOut:
    amb_id = None
    if user.role == UserRole.AMBULANCE_OPERATOR:
        amb_id = await get_operator_ambulance_id(db, user.id)
    return UserProfileOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role,
        hospital_id=user.hospital_id,
        ambulance_id=amb_id,
        blood_type=user.blood_type,
        medical_notes=user.medical_notes,
        is_active=user.is_active,
        is_simulated=user.is_simulated,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.post("/register", response_model=AuthTokensOut, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    auth_rate_limiter.check(client_rate_key(request, "register"))
    existing = await db.execute(select(Profile).where(Profile.email == payload.email.lower()))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = Profile(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        role=UserRole.CITIZEN,
        is_active=True,
        is_simulated=False,
    )
    db.add(user)
    await db.flush()
    await record_audit(
        db,
        actor=user,
        action="user.registered",
        resource_type="profile",
        resource_id=user.id,
        after_state={"email": user.email, "role": user.role.value},
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()
    await db.refresh(user)

    settings = get_settings()
    return AuthTokensOut(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user),
        expires_in=settings.jwt_access_token_expire_minutes * 60,
        user=await _to_profile_out(db, user),
    )


@router.post("/login", response_model=AuthTokensOut)
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    auth_rate_limiter.check(client_rate_key(request, "login"))
    res = await db.execute(select(Profile).where(Profile.email == payload.email.lower()))
    user = res.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    await record_audit(
        db,
        actor=user,
        action="user.login",
        resource_type="profile",
        resource_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()

    settings = get_settings()
    return AuthTokensOut(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user),
        expires_in=settings.jwt_access_token_expire_minutes * 60,
        user=await _to_profile_out(db, user),
    )


@router.post("/logout")
async def logout(
    request: Request,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await record_audit(
        db,
        actor=user,
        action="user.logout",
        resource_type="profile",
        resource_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()
    return {"logged_out": True}


@router.post("/refresh", response_model=AuthTokensOut)
async def refresh_session(payload: RefreshRequest, db: AsyncSession = Depends(get_db)):
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    user_id = decoded.get("sub")
    res = await db.execute(select(Profile).where(Profile.id == user_id))
    user = res.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User unavailable")
    settings = get_settings()
    return AuthTokensOut(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user),
        expires_in=settings.jwt_access_token_expire_minutes * 60,
        user=await _to_profile_out(db, user),
    )


@router.get("/me", response_model=UserProfileOut)
async def get_me(
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _to_profile_out(db, user)


@router.patch("/profile", response_model=UserProfileOut)
async def update_profile(
    payload: ProfileUpdateRequest,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    before = {"full_name": user.full_name, "phone": user.phone, "blood_type": user.blood_type}
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone
    if payload.blood_type is not None:
        user.blood_type = payload.blood_type
    if payload.medical_notes is not None:
        user.medical_notes = payload.medical_notes

    await record_audit(
        db,
        actor=user,
        action="profile.updated",
        resource_type="profile",
        resource_id=user.id,
        before_state=before,
        after_state={"full_name": user.full_name, "phone": user.phone, "blood_type": user.blood_type},
    )
    await db.commit()
    await db.refresh(user)
    return await _to_profile_out(db, user)


@router.get("/emergency-contacts", response_model=list[EmergencyContactOut])
async def list_emergency_contacts(
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(EmergencyContact)
        .where(EmergencyContact.user_id == user.id)
        .order_by(EmergencyContact.priority_order.asc())
    )
    return list(res.scalars().all())


@router.post("/emergency-contacts", response_model=EmergencyContactOut, status_code=status.HTTP_201_CREATED)
async def add_emergency_contact(
    payload: EmergencyContactIn,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(
        select(EmergencyContact).where(
            EmergencyContact.user_id == user.id,
            EmergencyContact.phone == payload.phone,
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Contact phone already exists")

    contact = EmergencyContact(
        user_id=user.id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        relationship=payload.relationship.strip(),
        priority_order=payload.priority_order,
        is_simulated=user.is_simulated,
    )
    db.add(contact)
    await db.commit()
    await db.refresh(contact)
    return contact


@router.delete("/emergency-contacts/{contact_id}")
async def delete_emergency_contact(
    contact_id: str,
    user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        delete(EmergencyContact).where(
            EmergencyContact.id == contact_id,
            EmergencyContact.user_id == user.id,
        )
    )
    await db.commit()
    if res.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Emergency contact not found")
    return {"deleted": True}
