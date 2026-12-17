const path = require('node:path');

function index(req, res) {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
}

function script(req, res) {
  res.sendFile(path.join(__dirname, '..', 'script.js'));
}

function style(req, res) {
  res.sendFile(path.join(__dirname, '..', 'style.css'));
}

module.exports = { index, script, style };
