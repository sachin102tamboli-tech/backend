import AuditLog from '../models/AuditLog.js';

export async function writeAudit(req, { action, resourceType, resourceId, changes }) {
  await AuditLog.create({
    actorId: req.user._id,
    action,
    resourceType,
    resourceId: String(resourceId),
    changes,
    requestId: req.id
  });
}
