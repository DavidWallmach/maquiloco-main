import Phaser from 'phaser';
import { W, H, FUENTE, txt } from '../ui/ui.js';
import { MUNDO, INICIO, PASILLOS, SALAS } from '../data/mapa.js';
import { AREAS } from '../data/areas.js';
import { cargar } from '../systems/progreso.js';
import Personaje from '../systems/Personaje.js';
import { crearTexturas, lamparas, decorar, suelos } from '../systems/Decoracion.js';

const ESC = 1.2, PIE = 64 * ESC;   // escala del personaje y distancia del origen a los pies
// Movimiento: velocidad máxima (px/s), aceleración al arrancar y frenado al soltar (px/s²)
const VEL = 350, ACEL = 2400, FRENO = 3000;
const PASO = 6;                    // tamaño máximo de cada sub-paso de colisión (px)
const CAJA = { x: -16, y: -6, w: 32, h: 10 };   // caja de los pies
const MINI = { x: W - 360, y: 30, esc: 320 / MUNDO.w };
const hex = c => '#' + c.toString(16).padStart(6, '0');
const area = id => AREAS.find(a => a.id === id);

// Acerca v a 'meta' sin pasarse, a lo más 'max' unidades
const acercar = (v, meta, max) => v < meta ? Math.min(meta, v + max) : Math.max(meta, v - max);

export default class GameScene extends Phaser.Scene {
  constructor() { super('Juego'); }

  create() {
    this.prog = cargar();

    this.obst = [];
    this.puertas = SALAS.map(s => ({
      ...s.puerta,
      id: s.id,
      abierta: this.prog.desbloqueadas.includes(s.id),
      obj: []
    }));
    this.zonas = [...PASILLOS, ...SALAS, ...this.puertas.filter(d => d.abierta)];

    this.cameras.main.setBackgroundColor('#04070d').setBounds(0, 0, MUNDO.w, MUNDO.h).fadeIn(700);
    crearTexturas(this);
    this.texturasUI();
    this.dibujarMapa();
    PASILLOS.forEach(p => lamparas(this, p));
    SALAS.forEach(s => decorar(this, s));
    this.puertas.forEach(d => this.dibujarPuerta(d));
    this.crearIconos();

    // El personaje empieza en producción con su indumentaria; cambia de ropa al entrar a cada área
    this.atuendoActual = AREAS[0].atuendo;
    this.pj = new Personaje(this, INICIO.x, INICIO.y - PIE, this.prog.personaje || 'hombre', this.atuendoActual).setScale(ESC).setDepth(50);
    this.vel = new Phaser.Math.Vector2();
    this.mira = new Phaser.Math.Vector2();      // desplazamiento de cámara hacia donde se camina
    this.tPolvo = 0;
    this.salaActual = null;
    this.cameras.main.startFollow(this.pj, true, 0.09, 0.09);

    this.k = this.input.keyboard.addKeys({ W: 'W', A: 'A', S: 'S', D: 'D', arr: 'UP', aba: 'DOWN', izq: 'LEFT', der: 'RIGHT', E: 'E', SPC: 'SPACE' });
    this.input.keyboard.on('keydown-ESC', () => this.scene.start('Menu'));

    // Interfaz fija en pantalla
    this.add.image(W / 2, H / 2, 'vineta').setDisplaySize(W, H).setScrollFactor(0).setDepth(90);
    const est = { fontFamily: FUENTE, fontSize: '34px', color: '#ffffff', fontStyle: 'bold', backgroundColor: 'rgba(11,26,43,0.85)', padding: { x: 24, y: 12 } };
    this.meta = this.add.text(40, 30, '', est).setScrollFactor(0).setDepth(100).setResolution(2);
    this.prompt = this.add.text(W / 2, H - 130, '', est).setOrigin(0.5).setScrollFactor(0).setDepth(100).setVisible(false).setResolution(2);
    this.add.text(40, H - 56, 'Mover: W A S D / flechas   ·   Interactuar: E / Espacio   ·   Esc: menú', { fontFamily: FUENTE, fontSize: '24px', color: '#9fb7cc' }).setScrollFactor(0).setDepth(100).setResolution(2);
    this.toast = this.add.text(W / 2, 150, '', { ...est, backgroundColor: 'rgba(160,30,30,0.92)' }).setOrigin(0.5).setScrollFactor(0).setDepth(100).setAlpha(0).setResolution(2);
    this.banner = txt(this, W / 2, 260, '', 64, '#ffffff', { fontStyle: 'bold', stroke: '#04070d', strokeThickness: 8 }).setScrollFactor(0).setDepth(100).setAlpha(0);
    this.flecha = this.add.graphics().fillStyle(0xff9f1c).fillTriangle(-14, -16, 18, 0, -14, 16).lineStyle(3, 0xffffff, 0.6).strokeTriangle(-14, -16, 18, 0, -14, 16).setDepth(60);
    this.tweens.add({ targets: this.flecha, alpha: 0.55, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.crearMinimapa();
    this.actualizarObjetivo();
    this.refrescarIconos();

    // Al volver de la información o de la dinámica se sincroniza el avance
    this.events.off('resume', this.alReanudar, this);
    this.events.on('resume', this.alReanudar, this);
    this.events.once('shutdown', () => this.events.off('resume', this.alReanudar, this));
  }

  // Texturas propias de esta escena: viñeta de pantalla y partícula de polvo
  texturasUI() {
    const T = this.textures;
    if (!T.exists('vineta')) {
      const c = T.createCanvas('vineta', 480, 270), ctx = c.getContext();
      const gd = ctx.createRadialGradient(240, 135, 90, 240, 135, 290);
      gd.addColorStop(0, 'rgba(0,0,0,0)'); gd.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = gd; ctx.fillRect(0, 0, 480, 270); c.refresh();
    }
    if (!T.exists('polvo')) {
      const g = this.make.graphics({ add: false });
      g.fillStyle(0xffffff, 0.5).fillCircle(8, 8, 8).fillStyle(0xffffff, 0.7).fillCircle(8, 8, 5);
      g.generateTexture('polvo', 16, 16); g.destroy();
    }
  }

  // ---------- Mapa ----------
  dibujarMapa() {
    const g = this.add.graphics().setDepth(-10);
    const todo = [...PASILLOS, ...SALAS, ...this.puertas];
    g.fillStyle(0x0d1420);                                           // paredes
    todo.forEach(r => g.fillRoundedRect(r.x - 26, r.y - 26, r.w + 52, r.h + 52, 20));
    g.lineStyle(4, 0x00d2ff, 0.3);
    todo.forEach(r => g.strokeRoundedRect(r.x - 26, r.y - 26, r.w + 52, r.h + 52, 20));
    PASILLOS.forEach(p => g.fillStyle(0x2c3646).fillRect(p.x, p.y, p.w, p.h));   // piso base (respaldo)
    SALAS.forEach(s => g.fillStyle(s.color).fillRect(s.x, s.y, s.w, s.h));

    suelos(this);                                                    // texturas de piso, marcas, charolas y luces

    const b = this.add.graphics().setDepth(-7.5);
    SALAS.forEach(s => {                                             // borde de color y rótulo de cada área
      b.lineStyle(6, s.acento, 0.5).strokeRect(s.x + 8, s.y + 8, s.w - 16, s.h - 16);
      txt(this, s.x + s.w / 2, s.puerta.lado === 'arriba' ? s.y + 55 : s.y + s.h - 55, area(s.id).nombre.toUpperCase(), 50, hex(s.acento), { fontStyle: 'bold' }).setAlpha(0.45).setDepth(-7);
    });
    txt(this, 190, 1500, 'ENTRADA', 44, '#ffd166', { fontStyle: 'bold' }).setAngle(-90).setAlpha(0.55).setDepth(-7);
  }

  dibujarPuerta(d) {
    const vert = d.lado === 'izq' || d.lado === 'der';
    const c = d.abierta ? 0x5cff9d : 0xff4d4d;
    const g = this.add.graphics().setDepth(5);
    if (d.abierta) g.fillStyle(0x3a4658).fillRect(d.x, d.y, d.w, d.h);
    g.fillStyle(c, d.abierta ? 0.12 : 0.5).fillRect(d.x, d.y, d.w, d.h).lineStyle(4, c, 0.9).strokeRect(d.x, d.y, d.w, d.h);
    const t = txt(this, d.x + d.w / 2, d.y + d.h / 2, d.abierta ? area(d.id).nombre.toUpperCase() : 'BLOQUEADA', 16, hex(c), { fontStyle: 'bold' })
      .setDepth(6).setAngle(vert ? 90 : 0);
    if (!d.abierta) this.tweens.add({ targets: g, alpha: 0.45, yoyo: true, repeat: -1, duration: 700 });
    d.obj = [g, t];
  }

  abrirPuerta(id) {
    const d = this.puertas.find(p => p.id === id);
    if (!d || d.abierta) return;
    d.abierta = true;
    this.zonas.push(d);
    d.obj.forEach(o => { this.tweens.killTweensOf(o); o.destroy(); });
    this.dibujarPuerta(d);
    // Destello verde al desbloquearse
    const f = this.add.rectangle(d.x + d.w / 2, d.y + d.h / 2, d.w, d.h, 0x5cff9d, 0.8).setDepth(7);
    this.tweens.add({ targets: f, scale: 2.2, alpha: 0, duration: 900, ease: 'Quad.easeOut', onComplete: () => f.destroy() });
  }

  // ---------- Iconos de cada área: INFORMACIÓN (primero) y DINÁMICA ----------
  crearIconos() {
    this.iconos = [];
    SALAS.forEach(s => {
      const cx = s.x + s.w / 2, y = s.y + s.h / 2 + (s.puerta.lado !== 'arriba' ? 40 : -40);
      [['info', cx - 140, 'INFORMACIÓN', 'i'], ['din', cx + 140, 'DINÁMICA', '▶']].forEach(([tipo, x, etiqueta, glifo]) => {
        const c = this.add.container(x, y).setDepth(3);
        const aro = this.add.circle(0, 0, 46).setStrokeStyle(4, s.acento, 0.9);
        const base = this.add.circle(0, 0, 38, s.acento, 0.95);
        const ok = txt(this, 30, -32, '✔', 30, '#5cff9d', { fontStyle: 'bold' }).setVisible(false);
        c.add([aro, base, txt(this, 0, -2, glifo, 44, '#0b1220', { fontStyle: 'bold' }), txt(this, 0, 74, etiqueta, 20, hex(s.acento), { fontStyle: 'bold' }), ok]);
        this.tweens.add({ targets: aro, scale: 1.25, alpha: 0.2, duration: 1200, repeat: -1 });
        this.iconos.push({ id: s.id, tipo, x, y, c, ok });
      });
    });
  }

  refrescarIconos() {
    this.iconos.forEach(ic => {
      const visto = !!this.prog.info[ic.id];
      if (ic.tipo === 'info') ic.ok.setVisible(visto);
      else {
        ic.c.setAlpha(visto ? 1 : 0.5);   // la dinámica se ve apagada hasta leer la información
        ic.ok.setVisible(this.prog.superadas.includes(ic.id));
      }
    });
  }

  usar(ic) {
    if (ic.tipo === 'info') {
      this.scene.launch('Info', { areaId: ic.id });
      this.scene.pause();
    } else if (!this.prog.info[ic.id]) {
      this.aviso('Primero debes ver la información del área.');
    } else {
      this.scene.launch('Dinamica', { areaId: ic.id, areaIndex: AREAS.findIndex(a => a.id === ic.id) });
      this.scene.pause();
    }
  }

  alReanudar() {
    this.input.keyboard.resetKeys();
    this.vel.reset();
    this.prog = cargar();
    this.puertas.forEach(d => this.prog.desbloqueadas.includes(d.id) && this.abrirPuerta(d.id));
    this.actualizarObjetivo();
    this.refrescarIconos();
    this.dibujarMinimapa();
  }

  // ---------- Minimapa ----------
  crearMinimapa() {
    const { x, y, esc } = MINI;
    this.mini = this.add.graphics().setScrollFactor(0).setDepth(100);
    this.miniPj = this.add.circle(0, 0, 5, 0xffffff).setStrokeStyle(2, 0x04070d).setScrollFactor(0).setDepth(102);
    this.miniObj = this.add.circle(0, 0, 7).setStrokeStyle(3, 0xff9f1c).setScrollFactor(0).setDepth(101);
    this.tweens.add({ targets: this.miniObj, scale: 1.6, alpha: 0.3, duration: 800, repeat: -1 });
    this.miniPos = (wx, wy) => [x + wx * esc, y + wy * esc];
    this.dibujarMinimapa();
  }

  dibujarMinimapa() {
    const { x, y, esc } = MINI, g = this.mini.clear();
    g.fillStyle(0x04070d, 0.75).fillRoundedRect(x - 10, y - 10, MUNDO.w * esc + 20, MUNDO.h * esc + 20, 10)
      .lineStyle(2, 0x00d2ff, 0.5).strokeRoundedRect(x - 10, y - 10, MUNDO.w * esc + 20, MUNDO.h * esc + 20, 10);
    const r = (o, c, a) => g.fillStyle(c, a).fillRect(x + o.x * esc, y + o.y * esc, Math.max(2, o.w * esc), Math.max(2, o.h * esc));
    PASILLOS.forEach(p => r(p, 0x56637a, 0.9));
    SALAS.forEach(s => {
      const sup = this.prog.superadas.includes(s.id), des = this.prog.desbloqueadas.includes(s.id);
      r(s, des ? s.acento : 0x2a3140, sup ? 0.95 : des ? 0.55 : 0.8);
      r(s.puerta, des ? 0x5cff9d : 0xff4d4d, 0.9);
    });
    const o = this.objetivo(), s = o && SALAS.find(z => z.id === o.id);
    this.miniObj?.setVisible(!!s);
    if (s) this.miniObj.setPosition(...this.miniPos(s.x + s.w / 2, s.y + s.h / 2));
  }

  // ---------- Lógica ----------
  objetivo() { return AREAS.find(a => !this.prog.superadas.includes(a.id)); }

  actualizarObjetivo() {
    const o = this.objetivo();
    this.meta.setText(o ? `Objetivo: ve al área de ${o.nombre.toUpperCase()}` : '¡Has superado todas las áreas!');
  }

  // ¿La caja de los pies (con el origen en los pies) cabe en este punto?
  libre(px, py) {
    const x0 = px + CAJA.x, y0 = py + CAJA.y, x1 = x0 + CAJA.w, y1 = y0 + CAJA.h;
    // Cada esquina y punto medio debe caer en alguna zona caminable (pasillos, salas y puertas abiertas)
    const en = (x, y) => this.zonas.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    const xm = (x0 + x1) / 2;
    if (![[x0, y0], [xm, y0], [x1, y0], [x0, y1], [xm, y1], [x1, y1]].every(([x, y]) => en(x, y))) return false;
    // Y no debe traslaparse con ningún obstáculo
    return !this.obst.some(o => x0 < o.x + o.w && x1 > o.x && y0 < o.y + o.h && y1 > o.y);
  }

  // Mueve los pies en un eje; si choca intenta rodear esquinas pequeñas (facilita entrar por las puertas)
  moverEje(eje, d, fx, fy) {
    const lat = eje === 'x' ? [0, 1] : [1, 0];
    const nx = fx + (eje === 'x' ? d : 0), ny = fy + (eje === 'y' ? d : 0);
    if (this.libre(nx, ny)) return [nx, ny, false];
    for (let off = 2; off <= 14; off += 2) {
      for (const sg of [1, -1]) {
        const ox = lat[0] * off * sg, oy = lat[1] * off * sg;
        if (this.libre(nx + ox, ny + oy) && this.libre(fx + ox, fy + oy)) {
          const paso = Math.min(off, Math.abs(d)) * sg;     // se desliza hacia el hueco sin dar saltos
          return [fx + lat[0] * paso, fy + lat[1] * paso, false];
        }
      }
    }
    return [fx, fy, true];
  }

  aviso(t) {
    if (this.time.now < (this.tAviso || 0)) return;
    this.tAviso = this.time.now + 3000;
    this.tweens.killTweensOf(this.toast);
    this.toast.setText(t).setAlpha(1);
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 2200, duration: 600 });
  }

  anunciar(sala) {
    const a = area(sala.id);
    this.tweens.killTweensOf(this.banner);
    this.banner.setText(a.nombre.toUpperCase()).setColor(hex(sala.acento)).setAlpha(0).setScale(0.8);
    this.tweens.add({ targets: this.banner, alpha: 1, scale: 1, duration: 350, ease: 'Back.easeOut' });
    this.tweens.add({ targets: this.banner, alpha: 0, delay: 1600, duration: 500 });
  }

  polvo(x, y, n = 2, color = 0xc9bfae) {
    for (let i = 0; i < n; i++) {
      const p = this.add.image(x + Phaser.Math.Between(-8, 8), y + Phaser.Math.Between(-2, 3), 'polvo').setTint(color).setAlpha(0.45).setScale(0.5).setDepth(49);
      this.tweens.add({
        targets: p, x: p.x - this.vel.x * 0.06 + Phaser.Math.Between(-10, 10), y: p.y - Phaser.Math.Between(6, 16),
        scale: 1.4, alpha: 0, duration: 550, ease: 'Quad.easeOut', onComplete: () => p.destroy()
      });
    }
  }

  update(time, dt) {
    // Se limita el delta para que no haya saltos si el navegador pausa la pestaña
    const s = Math.min(dt, 50) / 1000;
    const k = this.k, pj = this.pj;

    // 1. Dirección de entrada, normalizada (en diagonal no se camina más rápido)
    const dx = (k.D.isDown || k.der.isDown ? 1 : 0) - (k.A.isDown || k.izq.isDown ? 1 : 0);
    const dy = (k.S.isDown || k.aba.isDown ? 1 : 0) - (k.W.isDown || k.arr.isDown ? 1 : 0);
    const len = Math.hypot(dx, dy) || 1;

    // 2. Aceleración y frenado suaves por eje
    const v = this.vel;
    v.x = acercar(v.x, dx / len * VEL, (dx ? ACEL : FRENO) * s);
    v.y = acercar(v.y, dy / len * VEL, (dy ? ACEL : FRENO) * s);

    // 3. Movimiento en sub-pasos: nunca atraviesa obstáculos delgados, y al chocar se anula la velocidad en ese eje
    let fx = pj.x, fy = pj.y + PIE;
    const mx = v.x * s, my = v.y * s, n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my)) / PASO));
    for (let i = 0; i < n; i++) {
      let choque;
      if (mx) { [fx, fy, choque] = this.moverEje('x', mx / n, fx, fy); if (choque) v.x = 0; }
      if (my) { [fx, fy, choque] = this.moverEje('y', my / n, fx, fy); if (choque) v.y = 0; }
    }
    pj.setPosition(fx, fy - PIE);

    // 4. Animación de marcha acorde a la velocidad real + polvo en cada paso
    const rapidez = v.length();
    pj.caminar(rapidez > 25);
    if (pj.tw) pj.tw.timeScale = Phaser.Math.Clamp(rapidez / VEL, 0.45, 1);
    if (rapidez > 200 && time > this.tPolvo) {
      this.tPolvo = time + 300;
      this.polvo(fx, fy);
    }

    // 5. La cámara se adelanta un poco hacia donde camina el personaje
    this.mira.lerp(new Phaser.Math.Vector2(-v.x * 0.35, -v.y * 0.3), 1 - Math.pow(0.03, s));
    this.cameras.main.setFollowOffset(this.mira.x, this.mira.y);

    // 6. Cambio de indumentaria y rótulo al entrar a un área
    const sala = SALAS.find(z => fx >= z.x && fx <= z.x + z.w && fy >= z.y && fy <= z.y + z.h);
    if (sala && sala !== this.salaActual) this.anunciar(sala);
    this.salaActual = sala;
    if (sala) {
      const a = area(sala.id).atuendo;
      if (a !== this.atuendoActual) {
        this.atuendoActual = a;
        pj.vestir(a);
        this.polvo(fx, fy - 40, 8, sala.acento);
      }
    }

    // 7. Aviso de puertas bloqueadas
    this.puertas.forEach(d => {
      if (!d.abierta && fy > d.y - 50 && fy < d.y + d.h + 50 && fx > d.x - 50 && fx < d.x + d.w + 50) {
        const idx = AREAS.findIndex(a => a.id === d.id);
        this.aviso(`Área bloqueada: primero supera el área de ${AREAS[Math.max(0, idx - 1)].nombre}`);
      }
    });

    // 8. Interacción con iconos (E o Espacio); el icono cercano crece
    const cerca = sala && this.iconos.find(ic => ic.id === sala.id && Phaser.Math.Distance.Between(fx, fy, ic.x, ic.y) < 95);
    this.iconos.forEach(ic => { if (ic.id === sala?.id) ic.c.setScale(Phaser.Math.Linear(ic.c.scale, ic === cerca ? 1.15 : 1, 0.2)); });
    this.prompt.setVisible(!!cerca);
    if (cerca) {
      this.prompt.setText(cerca.tipo === 'info' ? 'Presiona E · Ver información del área' : 'Presiona E · Iniciar dinámica');
      if (Phaser.Input.Keyboard.JustDown(k.E) || Phaser.Input.Keyboard.JustDown(k.SPC)) this.usar(cerca);
    }

    // 9. Flecha guía hacia el objetivo
    const o = this.objetivo();
    const d = o && this.puertas.find(p => p.id === o.id);
    if (d && !(sala && sala.id === o.id)) {
      const ang = Math.atan2(d.y + d.h / 2 - (pj.y + 30), d.x + d.w / 2 - pj.x);
      const dist = Phaser.Math.Distance.Between(pj.x, pj.y + 30, d.x + d.w / 2, d.y + d.h / 2);
      this.flecha.setVisible(dist > 450).setPosition(pj.x + Math.cos(ang) * 150, pj.y + 30 + Math.sin(ang) * 150).setRotation(ang);
    } else {
      this.flecha.setVisible(false);
    }

    // 10. Posición en el minimapa
    this.miniPj.setPosition(...this.miniPos(fx, fy));
  }
}
