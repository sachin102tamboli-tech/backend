import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, required: true, maxlength: 100 },
  resourceType: { type: String, required: true, maxlength: 100 },
  resourceId: { type: String, required: true, maxlength: 100 },
  changes: { type: mongoose.Schema.Types.Mixed },
  requestId: { type: String, required: true }
}, { timestamps: true, versionKey: false });

auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
