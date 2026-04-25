const paymentModel = require('../models/payment.model');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

async function listPayments(req, res) {
  const pag = parsePagination(req.query);
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.orderId) where.orderId = req.query.orderId;
  const { data, total } = await paymentModel.list({ where, skip: pag.skip, take: pag.limit });
  res.json(paginatedResponse(data, total, pag));
}

module.exports = { listPayments };
