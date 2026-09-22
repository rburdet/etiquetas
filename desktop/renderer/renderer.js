/* renderer.js — UI de la app (usa window.api del preload y window.qrcode). */

window.addEventListener('error', (e) => {
  try { window.api.log('error', 'window.onerror: ' + (e.message || ''), { src: e.filename, line: e.lineno }); } catch (_) {}
});
window.addEventListener('unhandledrejection', (e) => {
  try { window.api.log('error', 'unhandledrejection', String(e.reason)); } catch (_) {}
});

// ---------- estado ----------
let productos = [];
let settings = null;
const cantidades = new Map(); // `${url} ${talle}` -> cantidad
const filaPorUrl = new Map();
let imprimiendo = false;

const SEP = ' ';
const keyOf = (url, talle) => url + SEP + talle;
const tallesDe = (p) => (p.talles && p.talles.length ? p.talles : ['']);
const $ = (id) => document.getElementById(id);

// fechas siempre en hora argentina (GMT-3), independiente de la config de Windows
const fechaLocal = (iso) => new Date(iso).toLocaleString('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false,
});

init();

async function init() {
  settings = await window.api.loadSettings();
  try { await cargarDisenosIncorporados(); } catch (e) { console.warn('diseños incorporados', e); }
  volcarSettingsAInputs();
  cablearEventos();
  cablearIPC();

  try { $('appVersion').textContent = await window.api.getVersion(); } catch (_) {}

  const guardado = await window.api.loadCatalog();
  if (guardado && guardado.productos && guardado.productos.length) {
    productos = guardado.productos;
    renderGrilla();
    poblarCategorias();
    $('estadoCatalogo').textContent =
      `${guardado.total} productos · actualizado ${fechaLocal(guardado.fecha)}`;
  }
  await cargarImpresoras();
  await cargarHistorial();
  actualizarResumen();
  window.api.log('info', 'UI lista', { productos: productos.length });
}

// ---------- eventos UI ----------
function cablearEventos() {
  // solapas
  for (const btn of document.querySelectorAll('.tab-btn')) {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('activa', b === btn));
      document.querySelectorAll('.tab-pane').forEach((p) =>
        p.classList.toggle('activa', p.id === 'tab-' + btn.dataset.tab));
      if (btn.dataset.tab === 'historial') cargarHistorial();
      if (btn.dataset.tab === 'productos') setTimeout(() => $('buscar').focus(), 0);
    });
  }

  // el buscador siempre accesible: foco al iniciar y con la tecla "/"
  setTimeout(() => $('buscar').focus(), 100);
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== $('buscar') &&
        !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      e.preventDefault();
      $('buscar').focus();
    }
  });

  $('btnActualizar').addEventListener('click', actualizarCatalogo);
  $('btnImportarCsv').addEventListener('click', importarCsv);
  $('btnLogs').addEventListener('click', () => window.api.openLogs());

  // updates manuales
  $('btnBuscarUpdate').addEventListener('click', async () => {
    const est = $('updateEstado');
    est.textContent = 'Buscando…';
    const r = await window.api.checkUpdate();
    if (r.estado === 'al-dia') est.textContent = 'Estás en la última versión.';
    else if (r.estado === 'disponible') est.textContent = `Hay una versión nueva (${r.version}). Descargando…`;
    else if (r.estado === 'dev') est.textContent = 'No disponible en modo desarrollo.';
    else est.textContent = 'No se pudo buscar actualizaciones. Probá más tarde.';
  });
  $('btnInstalarUpdate').addEventListener('click', () => window.api.installUpdate());
  $('btnCancelar').addEventListener('click', () => {
    if (imprimiendo) window.api.cancelPrint();
    else window.api.cancelScrape();
  });
  $('buscar').addEventListener('input', aplicarFiltro);
  $('filtroCategoria').addEventListener('change', aplicarFiltro);
  $('soloSeleccionados').addEventListener('change', aplicarFiltro);
  $('ocultarSinStock').addEventListener('change', aplicarFiltro);
  $('btnImprimir').addEventListener('click', imprimir);
  $('modalClose').addEventListener('click', cerrarPreview);
  $('previewModal').addEventListener('click', (e) => { if (e.target.id === 'previewModal') cerrarPreview(); });

  const bind = (id, key, tipo) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', async () => {
      settings[key] = tipo === 'bool' ? el.checked : tipo === 'num' ? Number(el.value) : el.value;
      await window.api.saveSettings(settings);
    });
  };
  bind('setUsarBpac', 'usarBpac', 'bool');
  bind('setLogo', 'mostrarLogo', 'bool');
  bind('setTsplAncho', 'tsplAnchoMm', 'num');
  bind('setTsplAlto', 'tsplAltoMm', 'num');
  bind('setTsplGap', 'tsplGapMm', 'num');
  bind('setTsplHost', 'tsplHost', 'txt');
  $('selTipoImpresora').addEventListener('change', async () => {
    settings.tipoImpresora = $('selTipoImpresora').value;
    await window.api.saveSettings(settings);
    mostrarTipoImpresora();
  });
  bind('setApiStoreId', 'apiStoreId', 'txt');
  bind('setApiToken', 'apiToken', 'txt');
  $('setApiStoreId').addEventListener('change', actualizarEstadoApi);
  $('setApiToken').addEventListener('change', actualizarEstadoApi);
  $('selPrinter').addEventListener('change', async () => {
    settings.printerName = $('selPrinter').value;
    await window.api.saveSettings(settings);
  });
  $('selDiseno').addEventListener('change', async () => {
    const v = $('selDiseno').value;
    settings.disenoEtiqueta = (v === 'imagen' || v === 'polotno' || esIncorporado(v)) ? v : 'auto';
    if (v !== 'plantilla') settings.templatePath = '';
    if (v !== 'imagen') settings.imagenEtiqueta = '';
    if (v !== 'polotno') settings.polotnoScenePath = '';
    await window.api.saveSettings(settings);
    mostrarDiseno();
  });
  $('btnPolotnoJson').addEventListener('click', async () => {
    const r = await window.api.pickScene();
    if (!r) return;
    if (r.error) { $('templatePathLabel').textContent = 'No se pudo leer el diseño: ' + r.error; return; }
    settings.polotnoScenePath = r.ruta;
    settings.disenoEtiqueta = 'polotno';
    await window.api.saveSettings(settings);
    mostrarDiseno();
  });
  $('btnTemplate').addEventListener('click', async () => {
    const ruta = await window.api.pickTemplate();
    if (!ruta) return;
    settings.templatePath = ruta;
    await window.api.saveSettings(settings);
    mostrarDiseno();
  });
  $('btnImagenEtiqueta').addEventListener('click', async () => {
    const ruta = await window.api.pickImage();
    if (!ruta) return;
    settings.imagenEtiqueta = ruta;
    settings.disenoEtiqueta = 'imagen';
    await window.api.saveSettings(settings);
    mostrarDiseno();
  });
  $('btnBorrarCatalogo').addEventListener('click', async () => {
    if (!confirm('¿Borrar todos los productos cargados? Esta acción no se puede deshacer.')) return;
    await window.api.clearCatalog();
    productos = [];
    cantidades.clear();
    renderGrilla();
    poblarCategorias();
    actualizarResumen();
    $('estadoCatalogo').textContent = 'Catálogo vacío. Tocá "Actualizar catálogo" o "Importar CSV".';
  });
  $('btnInstalarBpac').addEventListener('click', async () => {
    const msg = $('bpacInstallMsg');
    msg.classList.remove('oculto');
    msg.textContent = 'Abriendo el instalador…';
    const r = await window.api.installBpac();
    msg.textContent = r.ok
      ? 'Se abrió el instalador. Seguí los pasos, y cuando termine, cerrá y volvé a abrir esta app.'
      : 'No se pudo abrir el instalador. Probá de nuevo o avisanos.';
  });
}

function volcarSettingsAInputs() {
  $('setUsarBpac').checked = settings.usarBpac;
  $('setLogo').checked = settings.mostrarLogo !== false;
  $('setApiStoreId').value = settings.apiStoreId || '';
  $('setApiToken').value = settings.apiToken || '';
  $('selTipoImpresora').value = settings.tipoImpresora || 'bpac';
  $('setTsplAncho').value = settings.tsplAnchoMm;
  $('setTsplAlto').value = settings.tsplAltoMm;
  $('setTsplGap').value = settings.tsplGapMm;
  $('setTsplHost').value = settings.tsplHost || '';
  actualizarEstadoApi();
  mostrarTipoImpresora();
  mostrarDiseno();
}

function mostrarTipoImpresora() {
  const esTspl = (settings.tipoImpresora || 'bpac') === 'tspl';
  $('tsplOpciones').classList.toggle('oculto', !esTspl);
  $('bpacEstado').classList.toggle('oculto', esTspl);
  if (esTspl) $('btnInstalarBpac').classList.add('oculto');
}

function apiConfigurada() {
  return !!(String(settings.apiStoreId || '').trim() && String(settings.apiToken || '').trim());
}

function actualizarEstadoApi() {
  $('apiEstado').textContent = apiConfigurada()
    ? '✓ Conectado: el catálogo se actualiza directo desde Tiendanube'
    : 'Sin conexión configurada: el catálogo se actualiza leyendo la página de la tienda (más lento) o importando un CSV.';
}

// ¿el valor es un diseño incorporado en la app ('bundled:<id>')?
const esIncorporado = (v) => String(v || '').startsWith('bundled:');
// ¿el diseño activo es una escena de Polotno (incorporada o propia)? → la renderiza el main
const usaEscena = (s) => esIncorporado(s.disenoEtiqueta) || (s.disenoEtiqueta === 'polotno' && !!s.polotnoScenePath);

// agrega al desplegable los diseños que vienen dentro de la app, después de "Automático"
async function cargarDisenosIncorporados() {
  const sel = $('selDiseno');
  const lista = await window.api.listDesigns();
  const ref = sel.options[1] || null; // en el orden del registro, todos antes de la misma opción
  for (const d of lista) {
    const op = document.createElement('option');
    op.value = d.valor;
    op.textContent = d.nombre;
    sel.insertBefore(op, ref);
  }
}

function mostrarDiseno() {
  const el = $('templatePathLabel');
  const modo = settings.templatePath ? 'plantilla'
    : settings.disenoEtiqueta === 'imagen' ? 'imagen'
    : settings.disenoEtiqueta === 'polotno' ? 'polotno'
    : esIncorporado(settings.disenoEtiqueta) ? settings.disenoEtiqueta
    : 'auto';
  $('selDiseno').value = modo;
  if ($('selDiseno').value !== modo) $('selDiseno').value = 'auto'; // diseño incorporado que ya no existe
  $('btnImagenEtiqueta').classList.toggle('oculto', modo !== 'imagen');
  $('btnTemplate').classList.toggle('oculto', modo !== 'plantilla');
  $('btnPolotnoJson').classList.toggle('oculto', modo !== 'polotno');
  if (modo === 'plantilla') {
    el.textContent = settings.templatePath.split(/[\\/]/).pop();
    el.title = settings.templatePath;
  } else if (modo === 'imagen') {
    el.textContent = settings.imagenEtiqueta ? settings.imagenEtiqueta.split(/[\\/]/).pop() : '(elegí una imagen)';
    el.title = settings.imagenEtiqueta || '';
  } else if (modo === 'polotno') {
    el.textContent = settings.polotnoScenePath
      ? settings.polotnoScenePath.split(/[\\/]/).pop()
      : 'Diseñá en studio.polotno.com con {{modelo}}, {{talle}}, {{color}}, {{art}} y una imagen llamada "qr"; descargá el .json y elegilo acá.';
    el.title = settings.polotnoScenePath || '';
  } else if (esIncorporado(modo)) {
    el.textContent = 'Diseño incluido en la app; los datos de cada producto se completan solos.';
    el.title = '';
  } else {
    el.textContent = 'La app arma la etiqueta con los datos de cada producto.';
    el.title = '';
  }
}

// ---------- IPC (eventos del main) ----------
let catTimer = null;
function cablearIPC() {
  window.api.onScrapeList((lista) => { productos = lista; renderGrilla(); });
  window.api.onScrapeItem(({ index, producto }) => {
    productos[index] = producto;
    actualizarFila(producto);
    // repobla el filtro de categorías a medida que van llegando (debounced)
    clearTimeout(catTimer);
    catTimer = setTimeout(poblarCategorias, 800);
  });
  window.api.onUpdateDownloaded(({ version }) => {
    $('updateEstado').textContent = `Versión ${version || 'nueva'} descargada.`;
    $('btnInstalarUpdate').classList.remove('oculto');
  });
  window.api.onScrapeProgress(({ done, total, ok, fail }) => {
    mostrarProgreso(`Cargando productos ${done}/${total}` + (fail ? ` (${fail} con error)` : ''), done / total);
  });
  window.api.onPrintProgress(({ done, total, ok, fail }) => {
    mostrarContador(ok, fail, `${done}/${total}`);
    $('progresoLabel').textContent = `Imprimiendo ${done}/${total}…`;
    $('progresoFill').style.width = Math.round((done / total) * 100) + '%';
  });
}

// ---------- actualizar catálogo (API si está configurada; si no, la web) ----------
async function actualizarCatalogo() {
  if (apiConfigurada()) {
    mostrarProgreso('Descargando catálogo de Tiendanube…', 0);
    try {
      const r = await window.api.syncApi();
      if (r && r.error) {
        $('estadoCatalogo').textContent =
          'No se pudo conectar con Tiendanube (' + r.error + '). Podés importar el CSV mientras tanto.';
        return;
      }
      aplicarCatalogo(r);
    } finally {
      ocultarProgreso();
      actualizarResumen();
    }
    return;
  }

  // sin conexión configurada: leer la página de la tienda (lento pero automático)
  mostrarProgreso('Bajando lista de productos…', 0);
  try {
    const payload = await window.api.startScrape();
    aplicarCatalogo(payload);
  } catch (e) {
    $('estadoCatalogo').textContent = 'Error: ' + (e.message || e);
  } finally {
    ocultarProgreso();
    actualizarResumen();
  }
}

function aplicarCatalogo(payload) {
  if (!payload || !payload.productos) return;
  productos = payload.productos;
  renderGrilla();
  poblarCategorias();
  const extra = payload.cambios != null ? ` · ${payload.cambios} cambio${payload.cambios === 1 ? '' : 's'}` : '';
  $('estadoCatalogo').textContent =
    `${payload.total} productos · actualizado ${fechaLocal(payload.fecha)}${extra}`;
}

// ---------- importar CSV ----------
async function importarCsv() {
  const r = await window.api.importCsv();
  if (!r) return; // canceló el diálogo
  if (r.error) {
    $('estadoCatalogo').textContent = 'No se pudo importar el archivo: ' + r.error;
    return;
  }
  productos = r.productos;
  cantidades.clear();
  renderGrilla();
  poblarCategorias();
  $('estadoCatalogo').textContent =
    `${r.total} productos · importados ${fechaLocal(r.fecha)}`;
  actualizarResumen();
}

// ---------- impresoras ----------
async function cargarImpresoras() {
  const info = await window.api.listPrinters();
  const sel = $('selPrinter');
  sel.innerHTML = '';
  const nombres = new Set([...(info.bpacPrinters || []), ...(info.sistema || [])]);
  const opt0 = document.createElement('option');
  opt0.value = ''; opt0.textContent = '(predeterminada del sistema)';
  sel.appendChild(opt0);
  for (const n of nombres) {
    const o = document.createElement('option');
    o.value = n; o.textContent = n;
    if (n === settings.printerName) o.selected = true;
    sel.appendChild(o);
  }
  $('bpacEstado').textContent = info.bpac
    ? '✓ Impresión directa lista'
    : 'La impresión directa no está configurada. Instalá el componente de impresión y elegí una plantilla.';

  // botón de instalación: solo si falta el componente y hay instalador embebido
  const btn = $('btnInstalarBpac');
  const hayInstalador = await window.api.bpacInstallerAvailable();
  if (!info.bpac && hayInstalador) btn.classList.remove('oculto');
  else btn.classList.add('oculto');
}

// ---------- historial ----------
async function cargarHistorial() {
  const entradas = (await window.api.getHistory()) || [];
  const cont = $('historial');
  cont.innerHTML = '';
  if (!entradas.length) { cont.innerHTML = '<p class="muted">Sin impresiones todavía.</p>'; return; }

  for (const h of entradas.slice(0, 100)) {
    const det = document.createElement('details');
    det.className = 'hist-entrada';

    const sum = document.createElement('summary');
    const fecha = fechaLocal(h.fecha);
    const estado = h.fail > 0
      ? `<span class="fail">${h.fail} fallaron</span>`
      : '<span class="ok">todo ok</span>';
    sum.innerHTML = `<span class="h-fecha">${fecha}</span> · ${h.total} etiqueta${h.total === 1 ? '' : 's'} · ${estado}`;
    det.appendChild(sum);

    const ul = document.createElement('ul');
    ul.className = 'hist-items';
    if (h.items && h.items.length) {
      for (const it of h.items) {
        const li = document.createElement('li');
        const partes = [it.modelo, it.color, it.talle ? `talle ${it.talle}` : null].filter(Boolean);
        li.textContent = `${partes.join(' · ')} × ${it.cantidad}`;
        ul.appendChild(li);
      }
    } else {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'Sin detalle disponible (impresión de una versión anterior).';
      ul.appendChild(li);
    }
    det.appendChild(ul);
    cont.appendChild(det);
  }
}

// ---------- grilla ----------
function renderGrilla() {
  const tbody = $('filas');
  tbody.innerHTML = '';
  filaPorUrl.clear();
  $('vacio').classList.toggle('oculto', productos.length > 0);

  const frag = document.createDocumentFragment();
  for (const p of productos) {
    const tr = document.createElement('tr');
    tr.dataset.url = p.url;
    const tdImg = document.createElement('td');
    const img = document.createElement('img');
    img.className = 'thumb'; img.loading = 'lazy'; img.src = p.imagen || ''; img.alt = '';
    img.title = 'Ver etiqueta';
    img.addEventListener('click', () => abrirPreview(p));
    tdImg.appendChild(img);
    const tdModelo = document.createElement('td'); tdModelo.className = 'modelo-cell';
    const tdColor = document.createElement('td'); tdColor.className = 'color-cell';
    const tdCat = document.createElement('td'); tdCat.className = 'cat-cell muted';
    const tdCant = document.createElement('td'); tdCant.className = 'cant-cell';
    tr.append(tdImg, tdModelo, tdColor, tdCat, tdCant);
    frag.appendChild(tr);
    filaPorUrl.set(p.url, tr);
    pintarFila(tr, p);
  }
  tbody.appendChild(frag);
  aplicarFiltro();
}

function pintarFila(tr, p) {
  const [, tdModelo, tdColor, tdCat, tdCant] = tr.children;
  tdModelo.textContent = p.modelo || p.slug || '';

  tdColor.innerHTML = '';
  if (p.enriquecido) {
    tdColor.appendChild(document.createTextNode(p.color || ''));
    if (p.disponible === false) {
      const b = document.createElement('span');
      b.className = 'badge-stock';
      b.textContent = 'sin stock';
      tdColor.appendChild(b);
    }
    tdColor.classList.remove('pendiente');
    tdCat.textContent = p.categoriaStr || '';
  } else {
    tdColor.textContent = '…';
    tdColor.classList.add('pendiente');
    tdCat.textContent = '';
  }

  tdCant.innerHTML = '';
  if (!p.enriquecido) { tdCant.innerHTML = '<span class="pendiente">…</span>'; return; }
  const wrap = document.createElement('div');
  wrap.className = 'cant-talles';
  for (const talle of tallesDe(p)) {
    const cont = document.createElement('label');
    cont.className = 'cant-talle';
    const cap = document.createElement('span');
    cap.className = 'cant-talle-cap';
    cap.textContent = talle || 'u.';
    const inp = document.createElement('input');
    inp.type = 'number'; inp.min = '0'; inp.className = 'cant-input';
    if (p.stockPorTalle && talle && p.stockPorTalle[talle] != null) {
      const st = p.stockPorTalle[talle];
      cont.title = `Stock: ${st}`;
      if (st === 0) cap.textContent = talle + ' ∅';
    }
    inp.value = cantidades.get(keyOf(p.url, talle)) || 0;
    inp.addEventListener('input', () => {
      const v = Math.max(0, parseInt(inp.value || '0', 10) || 0);
      cantidades.set(keyOf(p.url, talle), v);
      const algo = tallesDe(p).some((t) => (cantidades.get(keyOf(p.url, t)) || 0) > 0);
      tr.classList.toggle('fila-sel', algo);
      actualizarResumen();
    });
    cont.append(cap, inp);
    wrap.appendChild(cont);
  }
  tdCant.appendChild(wrap);
}

function actualizarFila(p) {
  const tr = filaPorUrl.get(p.url);
  if (tr) pintarFila(tr, p);
}

function poblarCategorias() {
  const sel = $('filtroCategoria');
  const actual = sel.value;
  const cats = [...new Set(productos.map((p) => p.categoriaStr).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">Todas las categorías</option>';
  for (const c of cats) {
    const o = document.createElement('option');
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  }
  if (cats.includes(actual)) sel.value = actual;
}

function aplicarFiltro() {
  const q = $('buscar').value.trim().toLowerCase();
  const cat = $('filtroCategoria').value;
  const soloSel = $('soloSeleccionados').checked;
  const ocultarSin = $('ocultarSinStock').checked;
  let visibles = 0;
  for (const p of productos) {
    const tr = filaPorUrl.get(p.url);
    if (!tr) continue;
    const texto = `${p.modelo} ${p.color} ${p.slug}`.toLowerCase();
    const matchQ = !q || texto.includes(q);
    const matchCat = !cat || p.categoriaStr === cat;
    const sel = tallesDe(p).some((t) => (cantidades.get(keyOf(p.url, t)) || 0) > 0);
    const matchStock = !ocultarSin || p.disponible !== false;
    const visible = matchQ && matchCat && (!soloSel || sel) && matchStock;
    tr.style.display = visible ? '' : 'none';
    if (visible) visibles++;
  }
  $('conteoVisible').textContent = `${visibles} visibles`;
}

// ---------- vista previa por producto (modal) ----------
async function abrirPreview(p) {
  const unit = { url: p.url, modelo: p.modelo, sku: p.sku, color: p.color, talle: tallesDe(p)[0] || 'S', precio: p.precio };
  const cont = $('modalPreview');
  cont.innerHTML = '';
  $('modalTitulo').textContent = `${p.modelo || p.slug} · ${p.color || ''}`;
  $('previewModal').classList.remove('oculto');

  // escena de Polotno (incorporada o propia): el render lo hace el proceso principal
  if (usaEscena(settings)) {
    $('modalHint').textContent = 'Generando vista previa…';
    const dataUrl = await window.api.previewDesign(unit);
    if (dataUrl) {
      const img = document.createElement('img');
      img.src = dataUrl;
      img.style.maxWidth = '340px';
      img.style.border = '1px solid #ddd';
      cont.appendChild(img);
      $('modalHint').textContent = 'Diseño con los datos del producto.';
    } else {
      $('modalHint').textContent = 'No se pudo generar la vista previa (revisá el diseño elegido).';
    }
    return;
  }

  let err = false;
  try { cont.appendChild(buildLabelEl(unit, settings)); } catch (e) { err = true; }
  $('modalHint').textContent = `${settings.anchoMm}×${settings.altoMm} mm · QR ${settings.qrMm} mm` + (err ? ' · error al generar QR' : '');
}
function cerrarPreview() { $('previewModal').classList.add('oculto'); }

// ---------- selección / resumen ----------
function seleccionUnidades() {
  const units = [];
  for (const p of productos) {
    for (const talle of tallesDe(p)) {
      const c = cantidades.get(keyOf(p.url, talle)) || 0;
      for (let i = 0; i < c; i++) {
        units.push({ url: p.url, modelo: p.modelo, sku: p.sku, color: p.color, talle, precio: p.precio });
      }
    }
  }
  return units;
}

function actualizarResumen() {
  const units = seleccionUnidades();
  const items = new Set(units.map((u) => u.url + u.talle)).size;
  $('resItems').textContent = items;
  $('resTotal').textContent = units.length;
  $('btnImprimir').disabled = units.length === 0 || imprimiendo;
}

// construye el DOM de una etiqueta (portrait): nombre, talle, color, ART, QR abajo
function buildLabelEl(unit, s) {
  const label = document.createElement('div');
  label.className = 'label';
  label.style.width = s.anchoMm + 'mm';
  label.style.height = s.altoMm + 'mm';

  const qrBox = document.createElement('div');
  qrBox.className = 'label-qr';
  qrBox.style.width = s.qrMm + 'mm';
  qrBox.style.height = s.qrMm + 'mm';
  const qr = qrcode(0, 'M'); qr.addData(unit.url); qr.make();
  const tmp = document.createElement('div');
  tmp.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).trim();
  const svg = tmp.firstElementChild;
  svg.removeAttribute('width'); svg.removeAttribute('height');
  svg.style.width = '100%'; svg.style.height = '100%';
  qrBox.appendChild(svg);

  const info = document.createElement('div');
  info.className = 'label-info';
  const linea = (cls, t) => { const d = document.createElement('div'); d.className = cls; d.textContent = t; return d; };
  info.appendChild(linea('label-modelo', unit.modelo || ''));
  if (unit.talle) info.appendChild(linea('label-talle', 'TALLE "' + unit.talle + '"'));
  info.appendChild(linea('label-color', unit.color || ''));
  if (unit.sku) info.appendChild(linea('label-art', 'ART ' + unit.sku));

  if (s.mostrarLogo !== false) {
    const logo = document.createElement('img');
    logo.className = 'label-logo';
    logo.src = 'logo.png';
    logo.alt = '';
    label.appendChild(logo);
  }
  label.appendChild(info);
  label.appendChild(qrBox);
  return label;
}

// ---------- imprimir ----------
async function imprimir() {
  const units = seleccionUnidades();
  if (!units.length) return;
  imprimiendo = true;
  $('btnImprimir').disabled = true;
  mostrarProgresoImpresion();
  mostrarContador(0, 0, `0/${units.length}`);
  window.api.log('info', 'imprimir solicitado', { etiquetas: units.length, impresora: settings.printerName || '(predeterminada)' });
  try {
    const r = await window.api.startPrint(units, settings);
    mostrarContador(r.ok, r.fail, `${r.ok + r.fail}/${units.length}`, r.errores);
  } catch (e) {
    $('contProgreso').textContent = 'Error: ' + (e.message || e);
    window.api.log('error', 'startPrint lanzó excepción', String(e && e.message ? e.message : e));
  } finally {
    imprimiendo = false;
    ocultarProgreso();
    actualizarResumen();
  }
}

// ---------- helpers UI ----------
function mostrarProgreso(txt, frac) {
  $('barraProgreso').classList.remove('oculto');
  $('progresoLabel').textContent = txt;
  $('progresoFill').style.width = Math.round((frac || 0) * 100) + '%';
}
function mostrarProgresoImpresion() {
  $('barraProgreso').classList.remove('oculto');
  $('progresoLabel').textContent = 'Imprimiendo…';
  $('progresoFill').style.width = '0%';
}
function ocultarProgreso() { $('barraProgreso').classList.add('oculto'); }

function mostrarContador(ok, fail, prog, errores) {
  $('contador').classList.remove('oculto');
  $('contOk').textContent = ok;
  $('contFail').textContent = fail;
  if (prog) $('contProgreso').textContent = prog + ' procesadas';
  if (errores && errores.length) {
    $('detalleErrores').classList.remove('oculto');
    const ul = $('listaErrores');
    ul.innerHTML = '';
    for (const e of errores) {
      const li = document.createElement('li');
      li.textContent = `${e.modelo || e.url}${e.talle ? ' (' + e.talle + ')' : ''}: ${e.error}`;
      ul.appendChild(li);
    }
  }
}
