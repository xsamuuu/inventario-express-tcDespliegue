'use strict';
// Pinta lo que devuelven /api/instancia, /api/estado y /api/despliegues. No contiene datos propios.

const $ = (selector) => document.querySelector(selector);
const SVG = 'http://www.w3.org/2000/svg';

function crear(ns, etiqueta, atributos = {}, hijos = []) {
  const e = ns ? document.createElementNS(ns, etiqueta) : document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) if (v !== null && v !== undefined) e.setAttribute(k, v);
  e.append(...hijos.filter((x) => x !== null && x !== undefined));
  return e;
}
const h = (etiqueta, atributos, ...hijos) => crear(null, etiqueta, atributos, hijos);
const s = (etiqueta, atributos, ...hijos) => crear(SVG, etiqueta, atributos, hijos);

const numero = (v, d = 0) => v.toLocaleString('es-EC', { minimumFractionDigits: d, maximumFractionDigits: d });
const hora = (t, segundos = true) => new Date(t).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: segundos ? '2-digit' : undefined, hour12: false });
function duracion(ms) {
  if (ms < 10000) return `${numero(ms / 1000, 1)} s`;
  const seg = Math.round(ms / 1000);
  return seg < 60 ? `${seg} s` : `${Math.floor(seg / 60)} min ${seg % 60} s`;
}
function hace(t) {
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  return min < 1440 ? `hace ${Math.round(min / 60)} h` : `el ${new Date(t).toLocaleDateString('es-EC')}`;
}
// Solo cambia el texto si es distinto, para que los lectores de pantalla no lo repitan
function escribir(selector, texto) {
  const e = $(selector);
  if (e.textContent !== texto) e.textContent = texto;
}

const ICONOS = {
  bien: () => s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('circle', { cx: 8, cy: 8, r: 8, fill: '#0aac23' }), s('path', { d: 'M4.5 8.3l2.4 2.4 4.6-5', fill: 'none', stroke: '#fff', 'stroke-width': 2 })),
  mal: () => s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('circle', { cx: 8, cy: 8, r: 8, fill: '#dc3c3d' }), s('path', { d: 'M5 5l6 6M11 5l-6 6', stroke: '#fff', 'stroke-width': 2 })),
  curso: () => s('svg', { viewBox: '0 0 16 16', class: 'gira', 'aria-hidden': 'true' }, s('circle', { cx: 8, cy: 8, r: 6.5, fill: 'none', stroke: '#d0d9e2', 'stroke-width': 3 }), s('path', { d: 'M8 1.5A6.5 6.5 0 0 1 14.5 8', fill: 'none', stroke: '#257de0', 'stroke-width': 3 })),
  espera: () => s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, s('circle', { cx: 8, cy: 8, r: 6.5, fill: 'none', stroke: '#8a97a5', 'stroke-width': 2 }))
};
const ESTADOS = {
  SUCCESS: ['bien', 'Completada', 'Correcto'], FAILED: ['mal', 'Falló'], FAILURE: ['mal', '', 'Falló'],
  IN_PROGRESS: ['curso', 'En curso'], 'EN CURSO': ['curso', '', 'En curso'],
  ABORTED: ['mal', 'Cancelada', 'Cancelado'], OMITIDA: ['espera', 'Omitida'], PENDIENTE: ['espera', 'Pendiente']
};
const marcaEstado = (estado, texto) => h('span', { class: 'marca-estado' }, ICONOS[(ESTADOS[estado] || ESTADOS.PENDIENTE)[0]](), texto);

// ------------------------------------------------------------------ Versión en línea
const COLORES = { 3000: 'Azul', 3001: 'Verde' };
const SITUACION = { activa: 'En línea', prueba: 'En prueba', retiro: 'Retirándose', fallo: 'No arrancó', caida: 'Detenida', libre: '' };

function pintarEstado(e) {
  escribir('#conexion', e.conectado ? 'Conectada' : 'Sin conexión');
  escribir('#respuesta', !e.conectado ? 'Sin datos' : e.app.ok ? `Respuesta en ${numero(e.app.ms)} ms` : 'La aplicación no responde');

  const enLinea = e.ranuras[e.puertoActivo];
  let otra = null; // la versión que comparte servidor con la que está en línea, durante un despliegue
  for (const [puerto, color] of Object.entries(COLORES)) {
    const r = e.ranuras[puerto];
    let estado = 'libre';
    if (r && r === enLinea) estado = r.corre ? 'activa' : 'caida';
    else if (r) {
      if (r.cayo) estado = 'fallo';
      else estado = enLinea && Number(r.build) < Number(enLinea.build) ? 'retiro' : 'prueba';
      otra = { ...r, puerto, estado };
    }
    const ranura = $(`#ranura-${puerto}`);
    ranura.dataset.estado = estado;
    ranura.replaceChildren(
      h('p', { class: 'version' }, r ? `Versión ${r.version}` : e.conectado ? 'Libre' : 'Sin datos'),
      h('p', { class: 'situacion' }, SITUACION[estado]),
      h('p', {}, `${color}, puerto ${puerto}${r ? `, build ${r.build}` : ''}`));
    const via = $(`#via-${puerto}`);
    via.classList.toggle('activa', estado === 'activa');
    if (estado === 'activa' && via.nextElementSibling) via.parentNode.append(via); // la activa se dibuja encima
  }

  const activo = e.puertoActivo;
  const libre = activo === 3000 ? 3001 : 3000;
  if (!e.conectado) escribir('#explicacion', 'Sin conexión con el servidor. Para encenderlo, ejecuta docker compose up -d en la carpeta infra.');
  else if (otra?.estado === 'retiro') escribir('#explicacion', `Los visitantes ya reciben la versión ${enLinea.version} (build ${enLinea.build}). El build ${otra.build} se retira del puerto ${otra.puerto}.`);
  else if (otra?.estado === 'fallo') escribir('#explicacion', `El build ${otra.build} no arrancó en el puerto ${otra.puerto} y se descarta.${enLinea ? ` Los visitantes siguen en el ${activo}.` : ''}`);
  else if (otra) escribir('#explicacion', `El build ${otra.build} (versión ${otra.version}) se está probando en el puerto ${otra.puerto}.${enLinea ? ` Los visitantes siguen en el ${activo}.` : ''}`);
  else if (!enLinea) escribir('#explicacion', 'Todavía no hay ninguna versión desplegada. Aparecerá cuando termine el primer build de Jenkins.');
  else if (!enLinea.corre) escribir('#explicacion', `La versión ${enLinea.version} (build ${enLinea.build}) está detenida y los visitantes ven un error.`);
  else escribir('#explicacion', `Nginx envía a los visitantes al puerto ${activo}. La próxima versión arrancará en el ${libre} y solo tomará su lugar si responde bien.`);

  pintarMonitoreo(e);
}

// ------------------------------------------------------------------ Despliegues
const ETAPAS = ['Validación del código', 'Instalación de dependencias', 'Análisis estático (lint)', 'Ejecución de pruebas',
  'Construcción del proyecto', 'Construcción de imagen Docker', 'Despliegue en el servidor EC2', 'Verificación por HTTP'];
let urlJenkins = '';

function pintarDespliegues(lista) {
  const u = lista[0];
  if (!u) { escribir('#ultimo', 'Jenkins todavía no ha ejecutado ningún build.'); return; }
  const origen = u.automatico ? 'Lo inició un push al repositorio' : 'Se inició a mano';
  escribir('#ultimo', u.resultado === 'EN CURSO'
    ? `Build ${u.numero}: ${u.mensaje}. ${origen}.`
    : `Build ${u.numero}: ${u.mensaje}. ${origen}, ${hace(u.inicio)}, y tardó ${duracion(u.ms)}.`);

  $('#etapas').replaceChildren(...ETAPAS.map((nombre, i) => {
    const e = u.etapas[i];
    const estado = e ? e.estado : 'PENDIENTE';
    const texto = (ESTADOS[estado] || ESTADOS.PENDIENTE)[1];
    return h('li', { 'data-estado': estado }, h('strong', {}, `${i + 1}. ${nombre}`),
      marcaEstado(estado, estado === 'SUCCESS' ? duracion(e.ms) : texto));
  }));

  $('#tabla-despliegues').replaceChildren(...lista.map((d) => h('tr', {},
    h('td', {}, h('a', { href: `${urlJenkins}${d.numero}/console`, target: '_blank', rel: 'noopener' }, `#${d.numero}`)),
    h('td', {}, d.mensaje), h('td', {}, d.commit), h('td', {}, new Date(d.inicio).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'medium', hour12: false })),
    h('td', {}, d.resultado === 'EN CURSO' ? '–' : duracion(d.ms)),
    h('td', {}, marcaEstado(d.resultado, (ESTADOS[d.resultado] || [])[2] || d.resultado)))));
}

// ------------------------------------------------------------------ Instancia
const ESTADO_EC2 = { pending: 'Iniciando', running: 'En ejecución', stopping: 'Deteniéndose', stopped: 'Detenida' };

function pintarInstancia({ simulado, region, enlaces, instancia: i }) {
  $('#aviso').hidden = !simulado;
  urlJenkins = enlaces.jenkins;
  $('#ir-app').href = enlaces.app;
  $('#ir-jenkins').href = enlaces.jenkins;
  escribir('#region', simulado ? `${region} (simulada)` : region);
  if (!i) { escribir('#resumen', 'La API no tiene ninguna instancia con este nombre. Ejecuta crear-ec2.sh para crearla.'); return; }
  escribir('#cuenta', simulado ? `${i.cuenta} (de ejemplo)` : i.cuenta);
  escribir('#resumen', `${simulado ? 'Instancia simulada' : 'Instancia'} ${i.id}. Estado: ${(ESTADO_EC2[i.estado] || i.estado).toLowerCase()}.`);

  const ejemplo = simulado ? 'Valor de ejemplo de Moto' : null;
  const datos = [
    ['ID de la instancia', i.id], ['Estado', ESTADO_EC2[i.estado] || i.estado], ['Tipo', i.tipo, '2 vCPU y 1 GiB de memoria'],
    ['Imagen (AMI)', i.ami, 'Amazon Linux 2023'], ['IP elástica', i.ipPublica || 'Sin asignar', ejemplo], ['IP privada', i.ipPrivada, ejemplo],
    ['Zona de disponibilidad', i.zona], ['VPC', i.vpc], ['Subred', i.subred], ['Par de claves', i.clave],
    ['Grupo de seguridad', i.grupos.map((g) => g.nombre).join(', ')],
    ['Lanzamiento', new Date(i.lanzamiento).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short', hour12: false })]
  ];
  $('#ficha').replaceChildren(...datos.map(([dt, dd, nota]) =>
    h('div', {}, h('dt', {}, dt), h('dd', {}, dd || '–', nota ? h('small', {}, nota) : null))));

  $('#seguridad').replaceChildren(...i.grupos.flatMap((g) => [
    h('p', {}, h('strong', {}, g.nombre), ` (${g.id}). Reglas de entrada:`),
    h('table', {}, h('thead', {}, h('tr', {}, ...['Puerto', 'Protocolo', 'Origen', 'Uso'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...g.reglas.map((r) => h('tr', {}, h('td', {}, String(r.puerto)), h('td', {}, r.protocolo.toUpperCase()),
        h('td', {}, r.origen === '0.0.0.0/0' ? '0.0.0.0/0 (cualquiera)' : r.origen), h('td', {}, r.uso || '–')))))
  ]), simulado ? h('p', { class: 'sub' }, 'Moto guarda estas reglas, pero no las aplica. En la simulación se logra lo mismo publicando solo el puerto 80.') : '');
  escribir('#user-data', i.userData);
}

// ------------------------------------------------------------------ Monitoreo
const MIB = 1048576;
const GRAFICOS = [
  { titulo: 'Uso de CPU', valor: (m) => m.cpu, formato: (v) => `${numero(v, 1)} %`, tope: () => 100, eje: (v) => `${v} %`, nota: (e) => `de ${numero(e.cpus)} vCPU` },
  { titulo: 'Memoria en uso', valor: (m) => m.mem / MIB, formato: (v) => `${numero(v)} MiB`, tope: (e) => e.memMax / MIB, eje: (v) => numero(v), nota: (e) => `de ${numero(e.memMax / MIB)} MiB` },
  { titulo: 'Tiempo de respuesta', valor: (m) => m.resp, formato: (v) => `${numero(v)} ms`, eje: (v) => numero(v), nota: () => 'en /version',
    tope: (e, valores) => { const max = Math.max(20, ...valores); const paso = 10 ** Math.floor(Math.log10(max)); return [1, 2, 4, 5, 10].map((k) => k * paso).find((t) => t >= max); } }
];
const VENTANA = 5 * 60000;
const MARGEN = { izq: 46, der: 12, sup: 10, inf: 24 };
const ALTO = 170;

for (const g of GRAFICOS) {
  g.svg = s('svg', { tabindex: 0, role: 'img' });
  g.cifra = h('p', { class: 'valor' });
  g.lectura = h('div', { class: 'lectura', hidden: '' });
  $('#graficos').append(h('figure', { class: 'grafico' }, h('h3', {}, g.titulo), g.cifra, g.svg, g.lectura));
  g.svg.addEventListener('pointermove', (ev) => {
    const x = ev.clientX - g.svg.getBoundingClientRect().left;
    if (g.puntos?.length) leer(g, g.puntos.reduce((a, b, i) => (Math.abs(b.x - x) < Math.abs(g.puntos[a].x - x) ? i : a), 0));
  });
  g.svg.addEventListener('pointerleave', () => leer(g, null));
  g.svg.addEventListener('blur', () => leer(g, null));
  g.svg.addEventListener('keydown', (ev) => {
    const salto = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!salto || !g.puntos?.length) return;
    ev.preventDefault();
    leer(g, Math.min(g.puntos.length - 1, Math.max(0, (g.indice ?? g.puntos.length - 1) + salto)));
  });
}

function leer(g, indice) {
  g.indice = indice;
  g.svg.querySelectorAll('.guia, .marcado').forEach((x) => x.remove());
  g.lectura.hidden = indice === null;
  if (indice === null) return;
  const p = g.puntos[indice];
  g.svg.append(s('line', { class: 'guia', x1: p.x, x2: p.x, y1: MARGEN.sup, y2: ALTO - MARGEN.inf }), s('circle', { class: 'punto marcado', cx: p.x, cy: p.y, r: 5 }));
  g.lectura.replaceChildren(h('strong', {}, g.formato(p.v)), hora(p.t));
  const ancho = g.svg.clientWidth;
  g.lectura.style.left = `${g.svg.offsetLeft + Math.min(ancho - 44, Math.max(44, p.x))}px`;
  g.lectura.style.top = `${g.svg.offsetTop + p.y - 12}px`;
}

function dibujar(g, e) {
  const datos = e.muestras.map((m) => ({ t: m.t, v: m.resp === null && g.titulo === 'Tiempo de respuesta' ? null : g.valor(m) }));
  const ultimo = datos.at(-1);
  g.cifra.replaceChildren(ultimo.v === null ? 'Sin respuesta' : g.formato(ultimo.v), ' ', h('small', {}, g.nota(e)));

  const ancho = g.svg.clientWidth;
  const tope = g.tope(e, datos.filter((d) => d.v !== null).map((d) => d.v));
  const x = (t) => MARGEN.izq + (1 - (ultimo.t - t) / VENTANA) * (ancho - MARGEN.izq - MARGEN.der);
  const y = (v) => MARGEN.sup + (1 - Math.min(v, tope) / tope) * (ALTO - MARGEN.sup - MARGEN.inf);
  g.puntos = datos.filter((d) => d.v !== null && ultimo.t - d.t <= VENTANA).map((d) => ({ ...d, x: x(d.t), y: y(d.v) }));

  const partes = [];
  for (const v of [0, tope / 2, tope]) {
    partes.push(s('line', { class: 'rejilla', x1: MARGEN.izq, x2: ancho - MARGEN.der, y1: y(v), y2: y(v) }),
      s('text', { x: MARGEN.izq - 8, y: y(v) + 4, 'text-anchor': 'end' }, g.eje(v)));
  }
  for (let t = Math.ceil((ultimo.t - VENTANA) / 60000) * 60000; t <= ultimo.t; t += 60000) {
    if (x(t) < ancho - 30 && x(t) > MARGEN.izq + 14) partes.push(s('text', { x: x(t), y: ALTO - 6, 'text-anchor': 'middle' }, hora(t, false)));
  }
  // Un hueco de más de ocho segundos sin medidas corta la línea en lugar de unirla
  const tramos = [];
  g.puntos.forEach((p, i) => { if (!i || p.t - g.puntos[i - 1].t > 8000) tramos.push([]); tramos.at(-1).push(p); });
  for (const tramo of tramos) {
    const linea = tramo.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
    partes.push(s('path', { class: 'area', d: `${linea}V${y(0)}H${tramo[0].x.toFixed(1)}Z` }), s('path', { class: 'linea', d: linea }));
  }
  const fin = g.puntos.at(-1);
  if (fin) partes.push(s('circle', { class: 'punto', cx: fin.x, cy: fin.y, r: 5 }));
  g.svg.setAttribute('viewBox', `0 0 ${ancho} ${ALTO}`);
  g.svg.setAttribute('aria-label', `${g.titulo} en los últimos cinco minutos. Ahora: ${g.cifra.textContent}. Usa las flechas para recorrer los valores.`);
  g.svg.replaceChildren(...partes);
  if (g.indice !== null && g.indice !== undefined && g.puntos[g.indice]) leer(g, g.indice);
}

function pintarMonitoreo(e) {
  if ($('#monitoreo').hidden || !e.muestras.length) return;
  GRAFICOS.forEach((g) => dibujar(g, e));
  $('#tabla-muestras').replaceChildren(...e.muestras.filter((_, i) => (e.muestras.length - 1 - i) % 10 === 0).reverse().map((m) => h('tr', {},
    h('td', {}, hora(m.t)), h('td', {}, `${numero(m.cpu, 1)} %`), h('td', {}, `${numero(m.mem / MIB)} MiB`),
    h('td', {}, m.resp === null ? 'Sin respuesta' : `${numero(m.resp)} ms`))));
}

// ------------------------------------------------------------------ Pestañas
const pestanas = [...document.querySelectorAll('[role=tab]')];
function abrir(id, enfocar) {
  for (const p of pestanas) {
    const activa = p.getAttribute('aria-controls') === id;
    p.setAttribute('aria-selected', activa);
    p.tabIndex = activa ? 0 : -1;
    $(`#${p.getAttribute('aria-controls')}`).hidden = !activa;
    if (activa && enfocar) p.focus();
  }
  // Lleva "ver-" porque, si coincide con el id de un elemento, el navegador baja solo hasta él al cargar
  history.replaceState(null, '', `#ver-${id}`);
  if (ultimoEstado) pintarMonitoreo(ultimoEstado);
}
pestanas.forEach((p, i) => {
  p.addEventListener('click', () => abrir(p.getAttribute('aria-controls')));
  p.addEventListener('keydown', (ev) => {
    const salto = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (salto) abrir(pestanas[(i + salto + pestanas.length) % pestanas.length].getAttribute('aria-controls'), true);
  });
});

// ------------------------------------------------------------------ Actualización
let ultimoEstado = null;
async function cada(ms, ruta, pintar, fallo) {
  try {
    const r = await fetch(ruta);
    const datos = await r.json();
    if (!r.ok) throw new Error(datos.error);
    pintar(datos);
  } catch (error) {
    fallo(error);
  }
  setTimeout(cada, ms, ms, ruta, pintar, fallo);
}

const inicial = location.hash.replace('#ver-', '');
abrir(pestanas.some((p) => p.getAttribute('aria-controls') === inicial) ? inicial : 'detalles');
cada(30000, 'api/instancia', pintarInstancia, () => escribir('#resumen', 'La API de AWS no responde. Comprueba que el contenedor aws-simulado esté encendido.'));
cada(1000, 'api/estado', (e) => { ultimoEstado = e; pintarEstado(e); }, () => escribir('#conexion', 'Consola detenida'));
cada(3000, 'api/despliegues', pintarDespliegues, () => escribir('#ultimo', 'Jenkins no responde todavía. Tarda alrededor de un minuto en arrancar.'));
window.addEventListener('resize', () => ultimoEstado && pintarMonitoreo(ultimoEstado));
