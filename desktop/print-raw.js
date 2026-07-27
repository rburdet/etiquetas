// print-raw.js — manda bytes crudos a una impresora (para lenguajes tipo TSPL).
// Mac/Linux: `lp -d <impresora> -o raw` (CUPS, viene con el sistema).
// Windows: winspool en modo RAW vía PowerShell (Add-Type C#).

const { execFile } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

// Impresora de red (puerto 9100 / JetDirect): bytes directo por TCP.
// destino: "192.168.1.50" o "192.168.1.50:9100".
function sendTcp(destino, buf) {
  return new Promise((resolve, reject) => {
    const [host, portStr] = String(destino).replace(/^tcp:\/\//, '').split(':');
    const port = Number(portStr) || 9100;
    const sock = net.createConnection({ host, port, timeout: 10000 });
    sock.on('connect', () => sock.end(buf));
    sock.on('close', () => resolve('OK'));
    sock.on('timeout', () => { sock.destroy(); reject(new Error(`impresora de red ${host}:${port} no responde`)); });
    sock.on('error', (e) => reject(new Error(`impresora de red ${host}:${port}: ${e.message}`)));
  });
}

function tmpFile(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etq-raw-'));
  const f = path.join(dir, 'job.prn');
  fs.writeFileSync(f, buf);
  return { f, cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} } };
}

function sendUnix(printerName, buf) {
  return new Promise((resolve, reject) => {
    const { f, cleanup } = tmpFile(buf);
    const args = ['-o', 'raw'];
    if (printerName) args.unshift('-d', printerName);
    execFile('lp', [...args, f], { timeout: 30000 }, (err, stdout, stderr) => {
      cleanup();
      if (err) reject(new Error('lp: ' + (stderr || err.message).trim()));
      else resolve(String(stdout || '').trim()); // "request id is XPrinter-42 ..."
    });
  });
}

// PowerShell + winspool: OpenPrinter/StartDocPrinter(RAW)/WritePrinter
const PS_RAW = `
param([string]$Printer, [string]$File)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class RawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
  public struct DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet=CharSet.Ansi, SetLastError=true)]
  public static extern bool OpenPrinter(string printer, out IntPtr h, IntPtr pd);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet=CharSet.Ansi, SetLastError=true)]
  public static extern bool StartDocPrinter(IntPtr h, int level, ref DOCINFO di);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)]
  public static extern bool WritePrinter(IntPtr h, byte[] data, int count, out int written);
  public static void Send(string printer, string file) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("OpenPrinter fallo");
    var di = new DOCINFO { pDocName = "Etiqueta", pDataType = "RAW" };
    if (!StartDocPrinter(h, 1, ref di)) { ClosePrinter(h); throw new Exception("StartDocPrinter fallo"); }
    StartPagePrinter(h);
    byte[] data = File.ReadAllBytes(file);
    int written;
    if (!WritePrinter(h, data, data.Length, out written) || written != data.Length) {
      EndPagePrinter(h); EndDocPrinter(h); ClosePrinter(h);
      throw new Exception("WritePrinter fallo");
    }
    EndPagePrinter(h); EndDocPrinter(h); ClosePrinter(h);
  }
}
"@
[RawPrint]::Send($Printer, $File)
Write-Output 'OK'
`;

function sendWindows(printerName, buf) {
  return new Promise((resolve, reject) => {
    if (!printerName) { reject(new Error('elegí la impresora en Configuración')); return; }
    const { f, cleanup } = tmpFile(buf);
    const script = path.join(path.dirname(f), 'raw.ps1');
    fs.writeFileSync(script, PS_RAW, 'utf8');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Printer', printerName, '-File', f],
      { timeout: 60000, windowsHide: true },
      (err, stdout, stderr) => {
        cleanup();
        if (err || !String(stdout).includes('OK')) reject(new Error('raw: ' + (stderr || err && err.message || 'fallo').trim()));
        else resolve('OK');
      });
  });
}

async function sendRaw(printerName, buf) {
  // destino de red: IP o "tcp://ip[:puerto]" -> TCP 9100 directo
  if (/^(tcp:\/\/)?\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(String(printerName || '').trim())) {
    return sendTcp(printerName.trim(), buf);
  }
  if (process.platform === 'win32') return sendWindows(printerName, buf);
  return sendUnix(printerName, buf);
}

module.exports = { sendRaw, sendTcp };
