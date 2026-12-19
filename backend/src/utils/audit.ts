import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';

export async function logAudit(params: {
  userId?: string | null;
  eventType: string;
  resourceType?: string;
  resourceId?: string;
  ipAddress?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = await getDb();
    await db.run(
      `INSERT INTO audit_logs (id, user_id, event_type, resource_type, resource_id, ip_address, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        params.userId ?? null,
        params.eventType,
        params.resourceType ?? null,
        params.resourceId ?? null,
        params.ipAddress ?? null,
        params.details ? JSON.stringify(params.details) : null,
        new Date().toISOString(),
      ]
    );
  } catch {
    // Non-blocking audit log
  }
}
