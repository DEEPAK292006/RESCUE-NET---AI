# RescueNet AI — Project Overview

**Category:** AI-Powered Road Accident Detection & Emergency Response Coordination Platform  
**Competition:** Road Safety Innovation Challenge & Hackathon 2027 — Theme 3: *Emergency Care that Saves Crash Victims*

## 1. Mission & Problem Statement

Delayed emergency detection and fragmented coordination between accident victims, bystanders, emergency operations centers, ambulances, and hospitals cost critical minutes after a road crash. RescueNet AI connects all stakeholders into one unified, transparent workflow:

```
Crash Detection (Sensor + AI) -> AI Verification -> User Confirmation (10 s Countdown)
  -> GPS Location -> Emergency Alert -> Ambulance Recommendation (OSRM)
  -> Operator Confirmation & Assignment -> Hospital Notification & Acknowledgment
  -> Response Tracking -> Incident Completion & Audit
```

## 2. Core Stakeholders

1. **Citizens / Vehicle Riders:** Mobile sensor monitoring, crash detection confirmation, one-tap SOS, emergency contacts, reviewed first-aid guidance, incident history.
2. **Emergency Contacts:** Receive alert notifications with incident location and verification status (disabled/simulated in Demo Mode).
3. **Emergency Coordinators (EOC):** Monitor live incidents on the command map, verify AI/SOS alerts, review OSRM ambulance recommendations, confirm assignments, and monitor hospital notifications.
4. **Ambulance Operators:** Receive dispatch assignments, view OSRM routes/ETAs, update operational status (`available`, `assigned`, `en_route`, `arrived_at_incident`, `transporting`, `completed`, `unavailable`), and hand off to external navigation.
5. **Hospital Staff:** Receive incoming incident notifications and ETAs, acknowledge readiness, and update verified capacity/capabilities.
6. **System Administrators:** Manage users, RBAC roles, fleet, hospitals, system health, audit logs, and analytics.

## 3. Honesty & Safety Commitments

This is a hackathon software project:
- **No certified crash detection:** AI confidence is a statistical probability estimate, not proof of a collision.
- **No official emergency dispatch integration:** RescueNet AI does not replace 911/112/123 or government CAD systems.
- **Recommendation vs. Assignment:** An ambulance recommendation is never displayed or logged as an active dispatch until an authorized operator confirms it.
- **Hospital Capacity Transparency:** Capacity is only shown as available when backed by a fresh, verified timestamped record; otherwise `"Unknown / Not connected"`.
- **Demo Mode Isolation:** All simulated vehicles, incidents, hospitals, and coordinates are visibly marked `SIMULATED`, and real SMS/calls are suppressed in Demo Mode.
