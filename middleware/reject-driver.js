module.exports = function rejectDriver(req, res, next) {
  if (req.session && req.session.role === 'driver') {
    return res.status(403).json({ error: 'Accès interdit aux conducteurs.' });
  }
  next();
};
