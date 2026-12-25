const { getStore } = require('../lib/db');
const svc = require('../lib/service');
const { handle, bearer } = require('../lib/http');
module.exports = handle(async (req) => svc.state(getStore(), bearer(req), req.query && req.query.v), 'GET');
