from app.core.security import decode_token
from app.services.realtime import realtime_hub
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect, status

router = APIRouter(tags=["Realtime"])


@router.websocket("/ws/events")
async def websocket_events(websocket: WebSocket, token: str | None = Query(default=None)):
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    try:
        payload = decode_token(token, expected_type="access")
    except Exception:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await realtime_hub.connect(websocket, {"user_id": payload.get("sub"), "role": payload.get("role")})
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event_type": "pong"})
    except WebSocketDisconnect:
        realtime_hub.disconnect(websocket)
    except Exception:
        realtime_hub.disconnect(websocket)
