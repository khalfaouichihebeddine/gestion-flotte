const path = require('node:path');

function index(req, res) {
  if (req.session && req.session.role === 'driver') return res.redirect('/saisie/');
  res.sendFile(path.join(__dirname, '..', 'index.html'));
}

function script(req, res) {
  res.sendFile(path.join(__dirname, '..', 'script.js'));
}

function style(req, res) {
  res.sendFile(path.join(__dirname, '..', 'style.css'));
}

function saisie(req, res) {
  res.sendFile(path.join(__dirname, '..', 'saisie', 'index.html'));
}

function saisieScript(req, res) {
  res.sendFile(path.join(__dirname, '..', 'saisie', 'app.js'));
}

function saisieStyle(req, res) {
  res.sendFile(path.join(__dirname, '..', 'saisie', 'app.css'));
}

function saisieManifest(req, res) {
  res.sendFile(path.join(__dirname, '..', 'saisie', 'manifest.webmanifest'));
}

function saisieServiceWorker(req, res) {
  res.sendFile(path.join(__dirname, '..', 'saisie', 'service-worker.js'));
}

function saisieIcon(req, res) {
  const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
  if (!icons.includes(req.params.name)) return res.sendStatus(404);
  res.sendFile(path.join(__dirname, '..', 'saisie', 'icons', req.params.name));
}

module.exports = { index, script, style, saisie, saisieScript, saisieStyle, saisieManifest, saisieServiceWorker, saisieIcon };
