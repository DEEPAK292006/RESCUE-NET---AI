from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket


class RealtimeHub:
    """Manages authenticated WebSocket subscribers. Callers must persist DB state BEFORE broadcasting."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, dict[str, Any]] = {}

    async def connect(self, websocket: WebSocket, user_meta: dict[str, Any]) -> None:
        await websocket.accept()
        self._connections[websocket] = user_meta

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.pop(websocket, None)

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def broadcast(
        self,
        *,
        event_type: str,
        incident_id: str | None,
        is_simulated: bool,
        payload: dict[str, Any],
    ) -> None:
        envelope = {
            "event_type": event_type,
            "incident_id": incident_id,
            "is_simulated": is_simulated,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        stale: list[WebSocket] = []
        for ws in list(self._connections.keys()):
            try:
                await ws.send_json(envelope)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


realtime_hub = RealtimeHub()
