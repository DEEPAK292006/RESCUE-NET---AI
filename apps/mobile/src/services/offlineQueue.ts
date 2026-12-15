import AsyncStorage from "@react-native-async-storage/async-storage";
import { mobileApi } from "./api";

const QUEUE_KEY = "rescuenet_offline_incident_queue_v1";

export interface QueuedIncident {
  idempotencyKey: string;
  payload: Record<string, unknown>;
  queuedAt: string;
  attempts: number;
}

export async function getQueuedIncidents(): Promise<QueuedIncident[]> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueuedIncident[];
  } catch {
    return [];
  }
}

export async function enqueueIncident(idempotencyKey: string, payload: Record<string, unknown>): Promise<void> {
  const existing = await getQueuedIncidents();
  if (existing.some((item) => item.idempotencyKey === idempotencyKey)) {
    return;
  }
  existing.push({
    idempotencyKey,
    payload,
    queuedAt: new Date().toISOString(),
    attempts: 0,
  });
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(existing));
}

export async function flushOfflineIncidentQueue(): Promise<{ sent: number; remaining: number }> {
  const queue = await getQueuedIncidents();
  if (queue.length === 0) return { sent: 0, remaining: 0 };

  const remaining: QueuedIncident[] = [];
  let sent = 0;

  for (const item of queue) {
    try {
      await mobileApi.createIncident(item.payload, item.idempotencyKey);
      sent += 1;
    } catch {
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }

  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { sent, remaining: remaining.length };
}
