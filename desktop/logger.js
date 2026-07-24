// logger.js — logging a archivo + consola (proceso main).
// Objetivo: que si algo falla en la máquina del usuario, quede registrado en
// <userData>/logs/app.log y se pueda mandar para diagnosticar a distancia.
const fs = require('fs');
const path = require('path');

let logDir = '.';
let logFile = null;
let errorSink = null; // opcional: recibe (msg, extra) por cada error (ej. Sentry)

function setErrorSink(fn) { errorSink = fn; }

function init(userData) {
  logDir = path.join(userData, 'logs');
  try { fs.mkdirSync(logDir, { recursive: true }); } catch (_) {}
  logFile = path.join(logDir, 'app.log');

  // rotación simple: si el log supera ~2MB, lo archivo como app.prev.log
  try {
    const st = fs.statSync(logFile);
    if (st.size > 2 * 1024 * 1024) fs.renameSync(logFile, path.join(logDir, 'app.prev.log'));
  } catch (_) {}

  process.on('uncaughtException', (e) => error('uncaughtException', e && e.stack ? e.stack : e));
  process.on('unhandledRejection', (e) => error('unhandledRejection', e && e.stack ? e.stack : e));

  info('===== app iniciada =====', { userData, node: process.version, platform: process.platform });
}

// hora local de Argentina (GMT-3, sin horario de verano) en formato legible
const FMT = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});
function stamp() {
  return FMT.format(new Date()).replace(' ', 'T') + '-03:00';
}

function fmt(x) {
  if (x === undefined) return '';
  try { return typeof x === 'string' ? x : JSON.stringify(x); } catch (_) { return String(x); }
}

function write(level, msg, extra) {
  const line = `${stamp()} [${level}] ${msg}${extra !== undefined ? ' ' + fmt(extra) : ''}`;
  try { if (logFile) fs.appendFileSync(logFile, line + '\n'); } catch (_) {}
  const c = level === 'ERROR' ? console.error : level === 'WARN' ? console.warn : console.log;
  c(line);
  if (level === 'ERROR' && errorSink) {
    try { errorSink(msg, extra); } catch (_) {}
  }
}

const info = (m, e) => write('INFO', m, e);
const warn = (m, e) => write('WARN', m, e);
const error = (m, e) => write('ERROR', m, e);

module.exports = {
  init, info, warn, error, setErrorSink,
  getLogPath: () => logFile,
  getLogDir: () => logDir,
};
