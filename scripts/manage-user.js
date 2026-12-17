require('dotenv').config();

const bcrypt = require('bcryptjs');
const { pool } = require('../models/database');
const authModel = require('../models/auth-model');
const userModel = require('../models/user-model');

const bcryptRounds = 12;
const usage = 'Usage: node scripts/manage-user.js create <email> <admin|viewer|driver> [chauffeur name] | disable <email>';

function readPassword() {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Password entry requires an interactive terminal.');
  }

  return new Promise((resolve, reject) => {
    let password = '';
    const finish = error => {
      input.removeListener('data', handleData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(password);
    };
    const handleData = chunk => {
      for (const character of chunk) {
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('Password entry cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          password = Array.from(password).slice(0, -1).join('');
        } else {
          password += character;
        }
      }
    };

    process.stdout.write('Password: ');
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.resume();
    input.on('data', handleData);
  });
}

async function run() {
  const [command, emailArg, roleArg, ...extraArgs] = process.argv.slice(2);
  let email;
  let chauffeurName = null;
  if (command === 'create') {
    email = (emailArg || '').trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Provide a valid email address.');
    if (!['admin', 'viewer', 'driver'].includes(roleArg)) throw new Error('Role must be admin, viewer, or driver.');
    if (roleArg !== 'driver' && extraArgs.length) throw new Error('A chauffeur name can only be provided for a driver.');
    if (roleArg === 'driver' && extraArgs.length) {
      chauffeurName = extraArgs.join(' ').trim();
      if (!chauffeurName) throw new Error('Chauffeur name cannot be empty.');
    }
  } else if (command === 'disable' && emailArg && !roleArg && !extraArgs.length) {
    email = emailArg.trim();
  } else {
    throw new Error(usage);
  }

  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set in .env.');
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env for the bootstrap administrator.');
  }

  await authModel.ensureBootstrapAdmin();

  if (command === 'create') {
    let chauffeurId = null;
    if (chauffeurName) {
      chauffeurId = await userModel.findChauffeurIdByName(chauffeurName);
      if (!chauffeurId) throw new Error('No chauffeur found with that name.');
    }
    const password = await readPassword();
    if (!password) throw new Error('Password cannot be empty.');
    const passwordHash = await bcrypt.hash(password, bcryptRounds);
    const user = await userModel.create(email, passwordHash, roleArg, chauffeurId);
    console.log('Created ' + user.role + ' account for ' + user.email + '.');
    return;
  }

  if (command === 'disable') {
    const user = await userModel.disable(email);
    console.log('Disabled account for ' + user.email + '.');
  }
}

run()
  .catch(error => {
    console.error('User management failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
