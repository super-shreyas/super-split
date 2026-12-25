const bearer = (req) => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
function handle(fn, method) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== (method || 'POST')) { res.status(405).json({ error: 'Method not allowed' }); return; }
    try { res.status(200).json(await fn(req)); }
    catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e && e.message);
      res.status(status).json({ error: status === 500 ? 'Something went wrong.' : e.message, code: e.code || '' });
    }
  };
}
module.exports = { handle, bearer };
