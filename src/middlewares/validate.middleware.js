/**
 * Creates middleware that validates req.body against a Zod schema.
 */
function validate(schema) {
  return (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
}

/**
 * Creates middleware that validates req.query against a Zod schema.
 */
function validateQuery(schema) {
  return (req, _res, next) => {
    req.query = schema.parse(req.query);
    next();
  };
}

/**
 * Creates middleware that validates req.params against a Zod schema.
 */
function validateParams(schema) {
  return (req, _res, next) => {
    req.params = schema.parse(req.params);
    next();
  };
}

module.exports = { validate, validateQuery, validateParams };
