const collectionLocationModel = require('../models/collectionLocation.model');
const { writeAuditLog } = require('./audit.service');
const { NotFoundError } = require('../utils/errors');
const { AuditActorType, AuditEntityType } = require('../constants/enums');

async function listActive(query) {
  return collectionLocationModel.findActiveList({ skip: query.skip, take: query.limit });
}

async function listAll(query) {
  return collectionLocationModel.findAllList({ skip: query.skip, take: query.limit });
}

async function getById(id) {
  const loc = await collectionLocationModel.findById(id);
  if (!loc) throw new NotFoundError('Collection location not found');
  return loc;
}

async function create(data, meta = {}) {
  const loc = await collectionLocationModel.create(data);
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'collectionLocation.service',
    action: 'collection_location.created',
    entityType: AuditEntityType.COLLECTION_LOCATION,
    entityId: loc.id,
    summary: `Collection location created: ${loc.name}`,
    afterData: loc,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return loc;
}

async function update(id, data, meta = {}) {
  const before = await getById(id);
  const loc = await collectionLocationModel.updateById(id, data);
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'collectionLocation.service',
    action: 'collection_location.updated',
    entityType: AuditEntityType.COLLECTION_LOCATION,
    entityId: loc.id,
    summary: `Collection location updated: ${loc.name}`,
    beforeData: before,
    afterData: loc,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return loc;
}

async function setActive(id, isActive, meta = {}) {
  const loc = await collectionLocationModel.updateById(id, { isActive });
  await writeAuditLog({
    actorType: AuditActorType.ADMIN,
    accountId: meta.accountId,
    source: 'collectionLocation.service',
    action: isActive ? 'collection_location.activated' : 'collection_location.deactivated',
    entityType: AuditEntityType.COLLECTION_LOCATION,
    entityId: loc.id,
    summary: `Collection location ${isActive ? 'activated' : 'deactivated'}: ${loc.name}`,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });
  return loc;
}

module.exports = { listActive, listAll, getById, create, update, setActive };
