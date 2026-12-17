module.exports = function requireDriver(req, res, next) {
  if (req.session.role !== 'driver') {
    return res.status(403).json({ error: 'Accès réservé à un conducteur.' });
  }
  next();
};
