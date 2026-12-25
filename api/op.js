const { getStore } = require('../lib/db');
const svc = require('../lib/service');
const { handle, bearer } = require('../lib/http');
module.exports = handle(async (req) => svc.op(getStore(), bearer(req), req.body || {}));
