// bpac.js — puente a Brother b-PAC vía PowerShell (COM), SOLO Windows.
//
// b-PAC es un componente COM. En vez de un módulo nativo (winax, que ya no
// compila con MSVC moderno), lo manejamos lanzando PowerShell, que habla COM
// nativo: New-Object -ComObject bpac.Document. Da estado real por etiqueta.
//
// Requiere: Windows + b-PAC Client Component instalado (registra el COM) +
// una plantilla .lbx con objetos nombrados (ver templates/README-plantilla.md).

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_FIELDS = { qr: 'qr', modelo: 'modelo', art: 'art', talle: 'talle', color: 'color' };

// caché del chequeo de disponibilidad (probe() lo puebla)
let cached = { probed: false, comOk: false, error: null };

const PROBE_CMD =
  "try { $d = New-Object -ComObject bpac.Document; if ($d) { 'OK' } else { 'ERR:null' } } " +
  "catch { 'ERR:' + $_.Exception.Message }";

// Chequea si el COM de b-PAC está disponible (una vez; cachea el resultado).
function probe() {
  if (cached.probed) return Promise.resolve(cached);
  if (process.platform !== 'win32') {
    cached = { probed: true, comOk: false, error: 'no es Windows' };
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', PROBE_CMD],
      { timeout: 20000, windowsHide: true },
      (err, stdout) => {
        const s = String(stdout || '').trim();
        if (!err && s.indexOf('OK') === 0) cached = { probed: true, comOk: true, error: null };
        else cached = { probed: true, comOk: false, error: s || String(err && err.message ? err.message : err) };
        resolve(cached);
      }
    );
  });
}

function isAvailable() { return cached.comOk; }
function status() {
  return { platform: process.platform, method: 'powershell', comOk: cached.comOk, error: cached.error };
}

// Lista de impresoras: la resolvemos por el sistema (getPrintersAsync en main),
// así que acá devolvemos vacío para no depender de otra llamada a PS.
function listPrinters() { return []; }

// Script PowerShell que imprime el lote: lee un JSON con {mode, template,
// printer, fields, printOption, units} y emite una línea JSON por etiqueta.
// mode "fields": una plantilla con objetos nombrados, se rellenan por etiqueta.
// mode "files": cada unidad trae su propio .lbx ya generado (templateFile).
const PRINT_PS = [
  'param([string]$DataFile)',
  '$ErrorActionPreference = "Stop"',
  '$data = Get-Content -Raw -LiteralPath $DataFile | ConvertFrom-Json',
  'try { $doc = New-Object -ComObject bpac.Document } catch { Write-Output (ConvertTo-Json @{fatal=$true; error=$_.Exception.Message} -Compress); exit 1 }',
  'if ($data.mode -eq "fields") {',
  '  if (-not $doc.Open($data.template)) { Write-Output (ConvertTo-Json @{fatal=$true; error="no se pudo abrir la plantilla"} -Compress); exit 1 }',
  '  if ($data.printer) { try { $doc.SetPrinter($data.printer, $true) } catch {} }',
  '}',
  '$abierto = ""',
  'foreach ($u in $data.units) {',
  '  $res = @{ ok=$false; error=$null; talle=$u.talle; modelo=$u.modelo }',
  '  try {',
  '    if ($data.mode -eq "files") {',
  '      if ($abierto -ne $u.templateFile) {',
  '        if ($abierto) { try { $doc.Close() } catch {} }',
  '        if (-not $doc.Open($u.templateFile)) { throw "no se pudo abrir la etiqueta generada" }',
  '        if ($data.printer) { try { $doc.SetPrinter($data.printer, $true) } catch {} }',
  '        $abierto = $u.templateFile',
  '      }',
  '    } else {',
  '      $doc.GetObject($data.fields.qr).Text = [string]$u.url',
  '      $doc.GetObject($data.fields.modelo).Text = [string]$u.modelo',
  '      $doc.GetObject($data.fields.color).Text = [string]$u.color',
  '      try { if ($u.sku) { $doc.GetObject($data.fields.art).Text = "ART " + [string]$u.sku } else { $doc.GetObject($data.fields.art).Text = "" } } catch {}',
  '      try { if ($u.talle) { $doc.GetObject($data.fields.talle).Text = "TALLE " + [char]34 + [string]$u.talle + [char]34 } } catch {}',
  '    }',
  '    if (-not $doc.StartPrint("", $data.printOption)) { throw "StartPrint fallo (impresora offline / sin papel?)" }',
  '    if (-not $doc.PrintOut(1, 0)) { $doc.EndPrint(); throw "PrintOut fallo" }',
  '    $doc.EndPrint()',
  '    $res.ok = $true',
  '  } catch { $res.error = $_.Exception.Message }',
  '  Write-Output (ConvertTo-Json $res -Compress)',
  '}',
  'try { $doc.Close() } catch {}',
].join('\n');

const BPO_AUTOCUT = 0x1;
const BPO_CHAINPRINT = 0x400;

// Imprime un lote. Devuelve Promise<{ok, fail, errores}>.
function printBatch(templatePath, units, opts = {}, onProgress, shouldStop) {
  return new Promise((resolve) => {
    let tmpDir;
    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'etq-bpac-'));
    } catch (e) {
      resolve({ ok: 0, fail: units.length, errores: [{ error: 'no se pudo crear temp: ' + e.message }] });
      return;
    }
    const dataFile = path.join(tmpDir, 'data.json');
    const scriptFile = path.join(tmpDir, 'print.ps1');
    const payload = {
      mode: opts.mode === 'files' ? 'files' : 'fields',
      template: templatePath || '',
      printer: opts.printerName || '',
      fields: { ...DEFAULT_FIELDS, ...(opts.fields || {}) },
      printOption: opts.corteAuto === false ? BPO_CHAINPRINT : BPO_AUTOCUT,
      units,
    };
    const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} };

    try {
      fs.writeFileSync(dataFile, JSON.stringify(payload), 'utf8');
      fs.writeFileSync(scriptFile, PRINT_PS, 'utf8');
    } catch (e) {
      cleanup();
      resolve({ ok: 0, fail: units.length, errores: [{ error: 'no se pudo escribir temp: ' + e.message }] });
      return;
    }

    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile, '-DataFile', dataFile],
      { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }
    );

    let ok = 0, fail = 0;
    const errores = [];
    let buf = '';

    const procesarLinea = (line) => {
      const t = line.trim();
      if (!t) return;
      let r;
      try { r = JSON.parse(t); } catch (_) { return; }
      if (r.fatal) { errores.push({ error: r.error }); return; }
      if (r.ok) ok++;
      else { fail++; errores.push({ modelo: r.modelo, talle: r.talle, error: r.error }); }
      onProgress && onProgress({ done: ok + fail, total: units.length, ok, fail });
      if (shouldStop && shouldStop()) { try { child.kill(); } catch (_) {} }
    };

    child.stdout.on('data', (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        procesarLinea(buf.slice(0, idx));
        buf = buf.slice(idx + 1);
      }
    });
    child.on('error', (e) => {
      cleanup();
      resolve({ ok, fail: units.length - ok, errores: [...errores, { error: 'powershell: ' + e.message }] });
    });
    child.on('close', () => {
      if (buf) procesarLinea(buf);
      cleanup();
      resolve({ ok, fail, errores });
    });
  });
}

module.exports = { probe, isAvailable, status, listPrinters, printBatch, DEFAULT_FIELDS };
