const prisma = require('../config/prisma');

async function findActiveList({ where = {}, skip = 0, take = 20 }) {
  const filter = { ...where, isActive: true };
  const [data, total] = await Promise.all([
    prisma.product.findMany({ where: filter, skip, take, orderBy: { createdAt: 'desc' } }),
    prisma.product.count({ where: filter }),
  ]);
  return { data, total };
}

async function findAllList({ where = {}, skip = 0, take = 20 }) {
  const [data, total] = await Promise.all([
    prisma.product.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
    prisma.product.count({ where }),
  ]);
  return { data, total };
}

async function findBySlug(slug) {
  return prisma.product.findUnique({ where: { slug } });
}

async function findById(id) {
  return prisma.product.findUnique({ where: { id } });
}

async function create(data) {
  return prisma.product.create({ data });
}

async function updateById(id, data) {
  return prisma.product.update({ where: { id }, data });
}

async function adjustStock(tx, id, delta) {
  return tx.product.update({
    where: { id },
    data: { availableStock: { increment: delta } },
  });
}

async function findByIds(ids) {
  return prisma.product.findMany({ where: { id: { in: ids } } });
}

module.exports = { findActiveList, findAllList, findBySlug, findById, create, updateById, adjustStock, findByIds };
