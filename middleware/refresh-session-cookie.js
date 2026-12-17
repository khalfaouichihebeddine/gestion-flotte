const ADMIN_SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const DRIVER_SESSION_MAX_AGE = 365 * 24 * 60 * 60 * 1000;

function sessionMaxAge(session, now = Date.now()) {
  if (session.role === 'driver') return DRIVER_SESSION_MAX_AGE;
  const loginAt = Number(session.loginAt);
  if (!Number.isFinite(loginAt)) return 0;
  return Math.max(0, loginAt + ADMIN_SESSION_MAX_AGE - now);
}

function refreshSessionCookie(req, res, next) {
  if (req.session && req.session.authenticated) {
    req.session.cookie.maxAge = sessionMaxAge(req.session);
  }
  next();
}

module.exports = {
  refreshSessionCookie,
  sessionMaxAge,
  ADMIN_SESSION_MAX_AGE,
  DRIVER_SESSION_MAX_AGE
};
