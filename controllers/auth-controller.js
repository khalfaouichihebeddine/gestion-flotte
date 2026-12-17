const authModel = require('../models/auth-model');

function me(req, res) {
  res.json({ authenticated: Boolean(req.session.authenticated) });
}

async function login(req, res, next) {
  const { email, password } = req.body || {};
  const user = await authModel.authenticate(email, password);
  if (!user) {
    return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
  }
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.authenticated = true;
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.save(saveError => {
      if (saveError) return next(saveError);
      res.json({ authenticated: true });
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

module.exports = { me, login, logout };
