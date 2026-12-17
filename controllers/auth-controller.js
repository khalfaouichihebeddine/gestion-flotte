const authModel = require('../models/auth-model');
const userModel = require('../models/user-model');
const { ADMIN_SESSION_MAX_AGE, DRIVER_SESSION_MAX_AGE } = require('../middleware/refresh-session-cookie');

function me(req, res) {
  const session = {
    authenticated: Boolean(req.session.authenticated),
    role: req.session.authenticated ? req.session.role : null
  };
  if (session.authenticated && session.role === 'driver') session.userId = String(req.session.userId);
  res.json(session);
}

async function login(req, res, next) {
  const { email, password } = req.body || {};
  const user = await authModel.authenticate(email, password);
  if (!user) {
    return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
  }
  if (user.role === 'driver') await userModel.invalidateSessions(user.id);
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.authenticated = true;
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.loginAt = Date.now();
    req.session.cookie.maxAge = user.role === 'driver' ? DRIVER_SESSION_MAX_AGE : ADMIN_SESSION_MAX_AGE;
    req.session.save(saveError => {
      if (saveError) return next(saveError);
      const sessionInfo = { authenticated: true, role: user.role };
      if (user.role === 'driver') sessionInfo.userId = String(user.id);
      res.json(sessionInfo);
    });
  });
}

function logout(req, res, next) {
  req.session.destroy(error => {
    if (error) return next(error);
    const cookieSecure = process.env.COOKIE_SECURE === 'true';
    res.clearCookie('fleet.sid', { httpOnly: true, sameSite: 'strict', secure: cookieSecure });
    res.status(204).end();
  });
}

module.exports = {
  me,
  login,
  logout,
  ADMIN_SESSION_MAX_AGE,
  DRIVER_SESSION_MAX_AGE
};
