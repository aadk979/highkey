const prisma = require('../config/prisma');

async function findActiveList({ skip = 0, take = 20 }) {
  const where = { isActive: true };
  const [data, total] = await Promise.all([
    prisma.collectionLocation.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
    prisma.collectionLocation.count({ where }),
  ]);
  return { data, total };
}

async function findAllList({ skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.collectionLocation.findMany({ skip, take, orderBy: { name: 'asc' } }),
    prisma.collectionLocation.count(),
  ]);
  return { data, total };
}

async function findById(id) {
  return prisma.collectionLocation.findUnique({ where: { id } });
}

async function create(data) {
  return prisma.collectionLocation.create({ data });
}

async function updateById(id, data) {
  return prisma.collectionLocation.update({ where: { id }, data });
}

module.exports = { findActiveList, findAllList, findById, create, updateById };
