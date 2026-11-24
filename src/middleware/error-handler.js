module.exports = (err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'request body too large' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
    console.error(err);
    res.status(500).json({ error: 'server error' });
  };
