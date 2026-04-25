const prisma = require('../config/prisma');

async function create(data) {
  return prisma.adminSession.create({ data });
}

async function findById(id) {
  return prisma.adminSession.findUnique({ where: { id }, include: { account: true } });
}

async function revoke(id) {
  return prisma.adminSession.update({
    where: { id },
    data: { revokedAt: new Date() },
  });
}

async function revokeAllForAccount(accountId) {
  return prisma.adminSession.updateMany({
    where: { accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

module.exports = { create, findById, revoke, revokeAllForAccount };
