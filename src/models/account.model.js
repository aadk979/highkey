const prisma = require('../config/prisma');

async function findByEmail(email) {
  return prisma.account.findUnique({ where: { email } });
}

async function findById(id) {
  return prisma.account.findUnique({ where: { id } });
}

async function create(data) {
  return prisma.account.create({ data });
}

// SEC-012: Generic update method for account fields (lockout, password, etc.)
async function updateById(id, data) {
  return prisma.account.update({ where: { id }, data });
}

async function updateLastLogin(id) {
  return prisma.account.update({
    where: { id },
    data: { lastLoginAt: new Date() },
  });
}

async function list({ skip, take }) {
  const [data, total] = await Promise.all([
    prisma.account.findMany({
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, name: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    }),
    prisma.account.count(),
  ]);
  return { data, total };
}

module.exports = { findByEmail, findById, create, updateById, updateLastLogin, list };
