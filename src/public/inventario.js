'use strict';

const LIMITE_REPOSICION = 10; // unidades
const MAX_CAJAS = 100;        // por encima de esto se muestra solo el número
const ESPERA = 5000;          // cada cuánto se consulta el estado, en milisegundos

const $ = (selector) => document.querySelector(selector);
let productos = [];
let versionCargada = null;

function crear(etiqueta, clase, ...hijos) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  e.append(...hijos);
  return e;
}

const unidades = (n) => (n === 1 ? 'unidad' : 'unidades');

async function pedir(ruta) {
  const r = await fetch(ruta, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${ruta} respondió ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- Estantería
function cajas(cantidad) {
  const contenedor = crear('div', 'cajas');
  contenedor.setAttribute('aria-hidden', 'true');
  const total = Math.min(cantidad, MAX_CAJAS);
  for (let i = 0; i < total; i++) {
    if (i % 10 === 0) contenedor.append(crear('div', 'grupo'));
    const caja = crear('span', 'caja');
    caja.style.setProperty('--i', i);
    contenedor.lastChild.append(caja);
  }
  return contenedor;
}

function aviso() {
  const marca = crear('span', 'reponer');
  marca.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l7.5 14H.5z" fill="currentColor"/><path d="M8 6v4.2M8 12v1.6" stroke="#fff" stroke-width="1.8"/></svg>';
  marca.append('Reponer');
  return marca;
}

function nivel(p) {
  const cantidad = crear('p', 'cantidad', crear('strong', '', p.stock.toLocaleString('es-EC')), ` ${unidades(p.stock)}`);
  if (p.stock <= LIMITE_REPOSICION) cantidad.append(aviso());
  return crear('li', 'nivel',
    crear('p', 'producto', p.name, crear('small', '', `Código ${p.id}`)), cajas(p.stock), cantidad);
}

const sinTildes = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function pintar() {
  const texto = sinTildes($('#buscar').value.trim());
  const orden = $('#orden').value;
  const visibles = productos
    .filter((p) => sinTildes(p.name).includes(texto))
    .sort((a, b) => (orden === 'name' ? a.name.localeCompare(b.name, 'es') : a[orden] - b[orden]));
  if (visibles.length) {
    $('#productos').replaceChildren(...visibles.map(nivel));
  } else {
    const boton = crear('button', '', 'Ver todos los productos');
    boton.type = 'button';
    boton.addEventListener('click', () => { $('#buscar').value = ''; pintar(); $('#buscar').focus(); });
    $('#productos').replaceChildren(crear('li', 'vacio', crear('p', '', `Ningún producto se llama «${$('#buscar').value.trim()}».`), boton));
  }
}

function resumir() {
  const total = productos.reduce((suma, p) => suma + p.stock, 0);
  const porReponer = productos.filter((p) => p.stock <= LIMITE_REPOSICION).map((p) => p.name);
  const lista = new Intl.ListFormat('es').format(porReponer);
  $('#resumen').textContent = `${total.toLocaleString('es-EC')} ${unidades(total)} de ${productos.length} productos. `
    + (porReponer.length ? `Por reponer: ${lista}.` : 'Nada por reponer.');
}

async function cargarProductos() {
  try {
    productos = await pedir('products');
    $('#productos').classList.add('colocar');
    pintar();
    resumir();
    setTimeout(() => $('#productos').classList.remove('colocar'), 1500);
  } catch {
    const boton = crear('button', '', 'Volver a intentar');
    boton.type = 'button';
    boton.addEventListener('click', cargarProductos);
    $('#resumen').textContent = 'No se pudo cargar el inventario.';
    $('#productos').replaceChildren(crear('li', 'vacio', crear('p', '', 'El servidor no respondió. Comprueba la conexión.'), boton));
  }
}

// ---------------------------------------------------------------- Estado y versión
async function consultarEstado() {
  const estado = $('#estado');
  try {
    const [salud, v] = await Promise.all([pedir('health'), pedir('version')]);
    estado.className = 'estado activo';
    if (estado.textContent !== salud.message) estado.textContent = salud.message;

    const actual = `${v.version}-${v.build}`;
    if (!versionCargada) {
      versionCargada = actual;
      $('#version').textContent = `Versión ${v.version}, build ${v.build}`;
    } else if (actual !== versionCargada) {
      $('#novedad-texto').textContent = `Ya está en línea la versión ${v.version} (build ${v.build}).`;
      $('#novedad').hidden = false;
    }
  } catch {
    estado.className = 'estado caido';
    estado.textContent = 'Sin conexión con el servidor';
  }
  setTimeout(consultarEstado, ESPERA);
}

$('#buscar').addEventListener('input', pintar);
$('#orden').addEventListener('change', pintar);
$('#controles').addEventListener('submit', (e) => e.preventDefault());
$('#cargar').addEventListener('click', () => location.reload());
cargarProductos();
consultarEstado();
