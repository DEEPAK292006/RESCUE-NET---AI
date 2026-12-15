import math
from dataclasses import dataclass
from typing import Literal

import httpx
from app.core.config import get_settings


@dataclass
class RouteEstimate:
    routing_source: Literal["osrm", "straight_line_fallback"]
    distance_km: float
    eta_minutes: int
    geometry: dict | None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius_km = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return earth_radius_km * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def compute_route_estimate(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    *,
    client: httpx.AsyncClient | None = None,
) -> RouteEstimate:
    """Compute road route & ETA via OSRM, with explicit straight-line fallback on failure."""
    settings = get_settings()
    url = f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
    params = {"overview": "full", "geometries": "geojson"}

    try:
        if client is not None:
            resp = await client.get(url, params=params, timeout=settings.osrm_timeout_seconds)
        else:
            async with httpx.AsyncClient(timeout=settings.osrm_timeout_seconds) as local_client:
                resp = await local_client.get(url, params=params)

        if resp.status_code == 200:
            data = resp.json()
            routes = data.get("routes") or []
            if routes:
                best = routes[0]
                distance_km = round(float(best["distance"]) / 1000.0, 2)
                eta_minutes = max(1, math.ceil(float(best["duration"]) / 60.0))
                geometry = best.get("geometry")
                return RouteEstimate(
                    routing_source="osrm",
                    distance_km=distance_km,
                    eta_minutes=eta_minutes,
                    geometry=geometry,
                )
    except Exception:
        # Intentional: fall back cleanly to explicitly labelled straight-line estimate.
        pass

    dist = round(haversine_km(origin_lat, origin_lon, dest_lat, dest_lon), 2)
    # Conservative 45 km/h straight-line fallback estimate; never fabricates traffic.
    eta = max(1, math.ceil((dist / 45.0) * 60.0))
    return RouteEstimate(
        routing_source="straight_line_fallback",
        distance_km=dist,
        eta_minutes=eta,
        geometry=None,
    )
