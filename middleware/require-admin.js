module.exports = function requireAdmin(req, res, next) {
  if (req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Accès réservé à un administrateur.' });
  }
  next();
};
