"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Ambulance, Hospital, Incident, RouteGeometry } from "@rescuenet/shared-types";

interface OperationsMapProps {
  incidents: Incident[];
  ambulances: Ambulance[];
  hospitals: Hospital[];
  selectedIncidentId?: string | null;
  routeGeometry?: RouteGeometry | null;
  onSelectIncident?: (id: string) => void;
}

export function OperationsMap({
  incidents,
  ambulances,
  hospitals,
  selectedIncidentId,
  routeGeometry,
  onSelectIncident,
}: OperationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [37.475, -122.175],
      zoom: 12,
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    for (const h of hospitals) {
      boundsPoints.push([h.latitude, h.longitude]);
      const marker = L.circleMarker([h.latitude, h.longitude], {
        radius: 8,
        color: "#0071E3",
        fillColor: "#FFFFFF",
        fillOpacity: 1,
        weight: 2.5,
      });
      marker.bindPopup(
        `<strong>${h.name}</strong><br/>${h.display_capacity_label}<br/>Status: ${h.capacity_status}`,
      );
      marker.addTo(group);
    }

    for (const a of ambulances) {
      if (a.current_latitude == null || a.current_longitude == null) continue;
      boundsPoints.push([a.current_latitude, a.current_longitude]);
      const color = a.status === "available" ? "#248A3D" : "#B7791F";
      const marker = L.circleMarker([a.current_latitude, a.current_longitude], {
        radius: 7,
        color: "#111318",
        fillColor: color,
        fillOpacity: 0.95,
        weight: 2,
      });
      marker.bindPopup(
        `<strong>${a.unit_code}</strong> ${a.is_simulated ? "(SIMULATED)" : ""}<br/>${a.vehicle_type} · ${a.status}`,
      );
      marker.addTo(group);
    }

    for (const inc of incidents) {
      boundsPoints.push([inc.latitude, inc.longitude]);
      const isSelected = inc.id === selectedIncidentId;
      const marker = L.circleMarker([inc.latitude, inc.longitude], {
        radius: isSelected ? 11 : 8,
        color: "#FFFFFF",
        fillColor: "#D92D20",
        fillOpacity: 0.95,
        weight: isSelected ? 3 : 2,
      });
      marker.bindPopup(
        `<strong>${inc.location_label ?? "Incident"}</strong><br/>Status: ${inc.status}<br/>${inc.is_simulated ? "SIMULATED" : "LIVE"}`,
      );
      marker.on("click", () => onSelectIncident?.(inc.id));
      marker.addTo(group);
    }

    if (routeGeometry && routeGeometry.coordinates.length > 1) {
      const latLngs = routeGeometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
      L.polyline(latLngs, { color: "#0071E3", weight: 4, opacity: 0.85 }).addTo(group);
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(boundsPoints, { padding: [32, 32], maxZoom: 13 });
    }
  }, [ambulances, hospitals, incidents, onSelectIncident, routeGeometry, selectedIncidentId]);

  return (
    <div className="overflow-hidden rounded-xl border border-[#D2D2D7] bg-[#FFFFFF]">
      <div className="flex items-center justify-between border-b border-[#E5E5EA] px-4 py-2.5 text-xs text-[#6E6E73]">
        <span className="font-medium text-[#1D1D1F]">Live Operations Map (OpenStreetMap)</span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#D92D20]" /> Incident
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#248A3D]" /> Ambulance
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#0071E3] bg-white" /> Hospital
          </span>
        </div>
      </div>
      <div ref={containerRef} className="h-[360px] w-full" />
    </div>
  );
}
