// src/systems/progreso.js
const CLAVE = 'maquiloco_progreso';
const PRIMERA = 'produccion';   // la primera área siempre está desbloqueada

const base = () => ({
  desbloqueadas: [PRIMERA],
  superadas: [],
  info: {},
  puntajes: {},       // mejor calificación de cada área (base 10)
  personaje: 'hombre'
});

export function cargar() {
  const prog = base();
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado && typeof guardado === 'object') Object.assign(prog, guardado);
  } catch (e) {
    console.warn('Progreso dañado, se reinicia.', e);
  }
  // Reparación de partidas viejas (antes la primera área se guardaba con el id 0)
  if (!Array.isArray(prog.desbloqueadas)) prog.desbloqueadas = [];
  prog.desbloqueadas = prog.desbloqueadas.filter(id => typeof id === 'string');
  if (!prog.desbloqueadas.includes(PRIMERA)) prog.desbloqueadas.unshift(PRIMERA);
  if (!Array.isArray(prog.superadas)) prog.superadas = [];
  prog.info ||= {};
  prog.puntajes ||= {};
  return prog;
}

// Hay partida en curso si ya se eligió personaje o se avanzó algo
export function hayPartida() {
  const p = cargar();
  return localStorage.getItem(CLAVE) !== null && (p.superadas.length > 0 || Object.keys(p.info).length > 0);
}

export function guardarProgreso(progreso) {
  try { localStorage.setItem(CLAVE, JSON.stringify(progreso)); } catch (e) { console.warn('No se pudo guardar el progreso.', e); }
}

export function reiniciarProgreso() {
  try { localStorage.removeItem(CLAVE); } catch (e) { /* almacenamiento bloqueado */ }
}

// Alias para compatibilidad
export const obtenerProgreso = cargar;
export const guardar = guardarProgreso;
export const reiniciar = reiniciarProgreso;
