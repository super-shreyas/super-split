const { getStore } = require('../lib/db');
const svc = require('../lib/service');
const { handle } = require('../lib/http');
module.exports = handle(async (req) => svc.signin(getStore(), req.body || {}, (req.headers['x-forwarded-for'] || '').split(',')[0] || 'ip'));
