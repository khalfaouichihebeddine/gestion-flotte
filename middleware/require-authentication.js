const userModel = require('../models/user-model');

module.exports = async function requireAuthentication(req, res, next) {
  if (!req.session.authenticated || !req.session.userId) {
    return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
  }
  const user = await userModel.findActiveById(req.session.userId);
  if (!user) return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
  req.session.role = user.role;
  req.authenticatedUser = user;
  next();
};
