from datetime import datetime, timedelta, timezone

from app.core.security import hash_password
from app.db.models import (
    Ambulance,
    AmbulanceOperator,
    AmbulanceStatus,
    EmergencyContact,
    Hospital,
    HospitalCapability,
    HospitalCapacityStatus,
    HospitalIntegrationStatus,
    Profile,
    UserRole,
    Vehicle,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

DEMO_HOSPITALS = [
    {
        "id": "11111111-1111-4111-8111-111111111101",
        "name": "[SIMULATED] Valley Regional Trauma Center",
        "address": "420 Foothill Pkwy, Rural Sector North",
        "city": "Demo County",
        "latitude": 37.4848,
        "longitude": -122.1484,
        "contact_phone": "+1-555-0101",
        "contact_email": "trauma@demo.rescuenet.example.com",
        "integration_status": HospitalIntegrationStatus.VERIFIED,
        "capacity_status": HospitalCapacityStatus.ACCEPTING,
        "er_beds_total": 16,
        "er_beds_available": 6,
        "icu_beds_total": 8,
        "icu_beds_available": 3,
        "hours_ago": 0,
        "capabilities": [
            (
                "Trauma & Orthopedics",
                "Level I (Simulated)",
                ["Trauma Surgeon", "Orthopedic Surgeon"],
                ["CT Scanner", "Blood Bank", "Ventilators"],
                True,
            ),
            (
                "Emergency Medicine",
                "Level I (Simulated)",
                ["Emergency Physician"],
                ["Defibrillator", "Ultrasound"],
                True,
            ),
        ],
    },
    {
        "id": "11111111-1111-4111-8111-111111111102",
        "name": "[SIMULATED] St. Jude Community Hospital",
        "address": "88 Oak Creek Rd, Demo County",
        "city": "Demo County",
        "latitude": 37.4419,
        "longitude": -122.1430,
        "contact_phone": "+1-555-0102",
        "contact_email": "community@demo.rescuenet.example.com",
        "integration_status": HospitalIntegrationStatus.NOT_CONNECTED,
        "capacity_status": HospitalCapacityStatus.UNKNOWN,
        "er_beds_total": None,
        "er_beds_available": None,
        "icu_beds_total": None,
        "icu_beds_available": None,
        "hours_ago": None,
        "capabilities": [
            ("General Emergency", "Unverified", [], [], False),
        ],
    },
    {
        "id": "11111111-1111-4111-8111-111111111103",
        "name": "[SIMULATED] Meridian Medical Center",
        "address": "1200 Ridgeway Blvd, Demo County",
        "city": "Demo County",
        "latitude": 37.5082,
        "longitude": -122.2211,
        "contact_phone": "+1-555-0103",
        "contact_email": "meridian@demo.rescuenet.example.com",
        "integration_status": HospitalIntegrationStatus.SELF_REPORTED,
        "capacity_status": HospitalCapacityStatus.LIMITED,
        "er_beds_total": 12,
        "er_beds_available": 2,
        "icu_beds_total": 4,
        "icu_beds_available": 1,
        "hours_ago": 2,
        "capabilities": [
            ("Neuro & Trauma", "Level II (Simulated)", ["Neurosurgeon"], ["CT Scanner"], True),
        ],
    },
]

DEMO_AMBULANCES = [
    {
        "id": "22222222-2222-4222-8222-222222222201",
        "hospital_id": "11111111-1111-4111-8111-111111111101",
        "unit_code": "SIM-AMB-01",
        "vehicle_type": "ALS Trauma Unit",
        "latitude": 37.4720,
        "longitude": -122.1750,
        "equipment_summary": {"oxygen": True, "aed": True, "spinal_board": True, "simulated": True},
    },
    {
        "id": "22222222-2222-4222-8222-222222222202",
        "hospital_id": "11111111-1111-4111-8111-111111111103",
        "unit_code": "SIM-AMB-02",
        "vehicle_type": "BLS Response Unit",
        "latitude": 37.5010,
        "longitude": -122.2100,
        "equipment_summary": {"oxygen": True, "aed": True, "simulated": True},
    },
]

DEMO_USERS = [
    {
        "id": "33333333-3333-4333-8333-333333333301",
        "email": "citizen@demo.rescuenet.example.com",
        "full_name": "[SIMULATED] Alex Rider (Citizen)",
        "phone": "+1-555-0201",
        "role": UserRole.CITIZEN,
        "hospital_id": None,
        "blood_type": "O+",
        "medical_notes": "Demo motorcycle rider profile; no real medical record.",
    },
    {
        "id": "33333333-3333-4333-8333-333333333302",
        "email": "operator@demo.rescuenet.example.com",
        "full_name": "[SIMULATED] Jordan Cruz (Paramedic)",
        "phone": "+1-555-0202",
        "role": UserRole.AMBULANCE_OPERATOR,
        "hospital_id": "11111111-1111-4111-8111-111111111101",
    },
    {
        "id": "33333333-3333-4333-8333-333333333303",
        "email": "hospital@demo.rescuenet.example.com",
        "full_name": "[SIMULATED] Dr. Priya Nair (Trauma Lead)",
        "phone": "+1-555-0203",
        "role": UserRole.HOSPITAL_STAFF,
        "hospital_id": "11111111-1111-4111-8111-111111111101",
    },
    {
        "id": "33333333-3333-4333-8333-333333333304",
        "email": "coordinator@demo.rescuenet.example.com",
        "full_name": "[SIMULATED] Samira Chen (EOC Coordinator)",
        "phone": "+1-555-0204",
        "role": UserRole.EMERGENCY_COORDINATOR,
        "hospital_id": None,
    },
    {
        "id": "33333333-3333-4333-8333-333333333305",
        "email": "admin@demo.rescuenet.example.com",
        "full_name": "[SIMULATED] Morgan Vance (System Admin)",
        "phone": "+1-555-0205",
        "role": UserRole.SYSTEM_ADMIN,
        "hospital_id": None,
    },
]


async def seed_demo_data(db: AsyncSession) -> None:
    existing = await db.execute(select(Hospital).limit(1))
    if existing.scalar_one_or_none() is not None:
        return

    now = datetime.now(timezone.utc)
    for h in DEMO_HOSPITALS:
        cap_updated = now - timedelta(hours=h["hours_ago"]) if h["hours_ago"] is not None else None
        hospital = Hospital(
            id=h["id"],
            name=h["name"],
            address=h["address"],
            city=h["city"],
            latitude=h["latitude"],
            longitude=h["longitude"],
            contact_phone=h["contact_phone"],
            contact_email=h["contact_email"],
            integration_status=h["integration_status"],
            capacity_status=h["capacity_status"],
            er_beds_total=h["er_beds_total"],
            er_beds_available=h["er_beds_available"],
            icu_beds_total=h["icu_beds_total"],
            icu_beds_available=h["icu_beds_available"],
            capacity_updated_at=cap_updated,
            is_simulated=True,
        )
        db.add(hospital)
        await db.flush()
        for dept, level, specs, equip, avail in h["capabilities"]:
            db.add(
                HospitalCapability(
                    hospital_id=hospital.id,
                    department_name=dept,
                    trauma_level=level,
                    specialists_available=specs,
                    declared_equipment=equip,
                    is_available=avail,
                )
            )

    for a in DEMO_AMBULANCES:
        db.add(
            Ambulance(
                id=a["id"],
                hospital_id=a["hospital_id"],
                unit_code=a["unit_code"],
                vehicle_type=a["vehicle_type"],
                status=AmbulanceStatus.AVAILABLE,
                current_latitude=a["latitude"],
                current_longitude=a["longitude"],
                last_location_at=now,
                equipment_summary=a["equipment_summary"],
                is_simulated=True,
            )
        )

    pw_hash = hash_password("DemoPass123!")
    for u in DEMO_USERS:
        db.add(
            Profile(
                id=u["id"],
                email=u["email"],
                password_hash=pw_hash,
                full_name=u["full_name"],
                phone=u["phone"],
                role=u["role"],
                hospital_id=u["hospital_id"],
                blood_type=u.get("blood_type"),
                medical_notes=u.get("medical_notes"),
                is_active=True,
                is_simulated=True,
            )
        )

    await db.flush()
    db.add(
        AmbulanceOperator(
            profile_id="33333333-3333-4333-8333-333333333302",
            ambulance_id="22222222-2222-4222-8222-222222222201",
            license_number="SIM-EMT-9042",
            on_duty=True,
            shift_label="Day Shift (Demo)",
        )
    )
    db.add(
        EmergencyContact(
            user_id="33333333-3333-4333-8333-333333333301",
            name="[SIMULATED] Maya Rider",
            phone="+1-555-0991",
            relationship="Sister",
            priority_order=1,
            is_simulated=True,
        )
    )
    db.add(
        Vehicle(
            user_id="33333333-3333-4333-8333-333333333301",
            vehicle_type="Motorcycle",
            make_model="Demo Dual-Sport 400",
            plate_number="SIM-MC-2027",
            color="Blue",
            is_primary=True,
        )
    )
    await db.commit()
