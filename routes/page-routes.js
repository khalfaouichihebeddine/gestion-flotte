const express = require('express');
const pageController = require('../controllers/page-controller');
const rejectDriver = require('../middleware/reject-driver');

const router = express.Router();

const saisieContentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "style-src-attr 'none'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'"
].join('; ');

router.use('/saisie', (req, res, next) => {
  res.set('Content-Security-Policy', saisieContentSecurityPolicy);
  next();
});
router.get('/saisie/', pageController.saisie);
router.get('/saisie/app.js', pageController.saisieScript);
router.get('/saisie/app.css', pageController.saisieStyle);
router.get('/saisie/manifest.webmanifest', pageController.saisieManifest);
router.get('/saisie/service-worker.js', pageController.saisieServiceWorker);
router.get('/saisie/icons/:name', pageController.saisieIcon);

router.get('/', pageController.index);
router.get('/script.js', rejectDriver, pageController.script);
router.get('/style.css', rejectDriver, pageController.style);

module.exports = router;
