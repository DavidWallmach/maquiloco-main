// src/scenes/DinamicaScene.js
import Phaser from 'phaser';
import { W, H, FUENTE, txt } from '../ui/ui.js';
import { AREAS } from '../data/areas.js';
import { SALAS } from '../data/mapa.js';
import { preguntasPorArea } from '../data/preguntas.js';
import { cargar, guardarProgreso } from '../systems/progreso.js';

const hex = c => '#' + c.toString(16).padStart(6, '0');
const LETRAS = ['A', 'B', 'C', 'D'];

// Fondo sólido que cubre todo el juego
function dibujarFondo(scene) {
  scene.add.rectangle(W / 2, H / 2, W, H, 0x0b1220).setDepth(1000);
  scene.add.graphics().setDepth(1001)
    .lineStyle(4, 0x00d2ff, 0.3)
    .strokeRect(20, 20, W - 40, H - 40);
}

export default class DinamicaScene extends Phaser.Scene {
  constructor() {
    super('Dinamica');
  }

  init(d) {
    this.areaIndex = d.areaIndex !== undefined ? d.areaIndex : 0;
    this.areaId = d.areaId ?? AREAS[this.areaIndex].id;
  }

  create() {
    dibujarFondo(this);

    // Datos del área: preguntas, nombre/mínimo (AREAS) y color de acento (SALAS)
    this.areaData = preguntasPorArea[this.areaIndex] || preguntasPorArea[0];
    this.areaInfo = AREAS.find(a => a.id === this.areaId) || AREAS[0];
    this.ac = SALAS.find(s => s.id === this.areaId)?.acento ?? 0x00d2ff;
    this.minimo = this.areaInfo.minimo ?? 8;

    // Se mezclan las preguntas y se toman las que indica el área (n)
    const banco = Phaser.Utils.Array.Shuffle([...this.areaData.preguntas]);
    this.preguntas = banco.slice(0, this.areaInfo.n || banco.length);
    this.i = 0;
    this.aciertos = 0;
    this.opciones = [];
    this.bloqueado = false;

    // Interfaz superior
    this.add.text(100, 50, this.areaInfo.nombre.toUpperCase() + ' · EVALUACIÓN', {
      fontFamily: FUENTE, fontSize: '34px', color: hex(this.ac), fontStyle: 'bold'
    }).setDepth(1002).setResolution(2);

    this.cont = this.add.text(W - 100, 50, '', {
      fontFamily: FUENTE, fontSize: '28px', color: '#9fb7cc'
    }).setOrigin(1, 0).setDepth(1002).setResolution(2);

    this.marcador = this.add.text(W - 100, 92, '', {
      fontFamily: FUENTE, fontSize: '26px', color: '#5cff9d', fontStyle: 'bold'
    }).setOrigin(1, 0).setDepth(1002).setResolution(2);

    this.barra = this.add.graphics().setDepth(1002);

    this.txtP = this.add.text(W / 2, 250, '', {
      fontFamily: FUENTE, fontSize: '40px', color: '#ffffff', fontStyle: 'bold', align: 'center', wordWrap: { width: 1300 }
    }).setOrigin(0.5).setDepth(1002).setResolution(2);

    this.add.text(W / 2, H - 70, 'Elige con el mouse o con las teclas 1-4 / A-D', {
      fontFamily: FUENTE, fontSize: '24px', color: '#5f7891'
    }).setOrigin(0.5).setDepth(1002).setResolution(2);

    // Responder con el teclado
    this.input.keyboard.on('keydown', e => {
      if (e.key.length !== 1) return;
      const k = '1234'.includes(e.key) ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
      if (k >= 0 && this.opciones[k]) this.responder(this.opciones[k].op, this.opciones[k]);
    });

    this.cameras.main.fadeIn(250, 11, 18, 32);
    this.mostrar();
  }

  mostrar() {
    this.opciones.forEach(o => o.destroy());
    this.opciones = [];
    const q = this.preguntas[this.i];

    this.txtP.setText(q.p).setAlpha(0).setY(230);
    this.tweens.add({ targets: this.txtP, alpha: 1, y: 250, duration: 250, ease: 'Quad.easeOut' });
    this.cont.setText(`Pregunta ${this.i + 1} / ${this.preguntas.length}`);
    this.marcador.setText(`Aciertos: ${this.aciertos}`);

    // Barra de progreso
    this.barra.clear()
      .fillStyle(0x16283d).fillRoundedRect(100, 110, 1080, 12, 6)
      .fillStyle(this.ac).fillRoundedRect(100, 110, Math.max(12, 1080 * this.i / this.preguntas.length), 12, 6);

    // Se mezclan las opciones para que la correcta no siempre esté en el mismo lugar
    const ops = Phaser.Utils.Array.Shuffle(q.opciones.map((t, idx) => ({ t, ok: idx === q.correcta })));
    ops.forEach((op, k) => this.opciones.push(this.crearOpcion(op, k)));
    this.bloqueado = false;
  }

  crearOpcion(op, k) {
    const ancho = 1100;
    const y = 400 + k * 120;
    const c = this.add.container(W / 2 + 60, y).setDepth(1002).setAlpha(0);
    const g = this.add.graphics();

    const pintar = (fill, linea, a = 1) => {
      g.clear()
        .fillStyle(fill).fillRoundedRect(-ancho / 2, -44, ancho, 88, 18)
        .lineStyle(3, linea, a).strokeRoundedRect(-ancho / 2, -44, ancho, 88, 18)
        .fillStyle(linea, a * 0.9).fillRoundedRect(-ancho / 2 + 18, -26, 52, 52, 12);
    };
    pintar(0x0b1a2b, this.ac, 0.5);

    const letra = this.add.text(-ancho / 2 + 44, 0, LETRAS[k], {
      fontFamily: FUENTE, fontSize: '30px', color: '#0b1220', fontStyle: 'bold'
    }).setOrigin(0.5).setResolution(2);
    const t = this.add.text(-ancho / 2 + 96, 0, op.t, {
      fontFamily: FUENTE, fontSize: '30px', color: '#ffffff', wordWrap: { width: ancho - 130 }
    }).setOrigin(0, 0.5).setResolution(2);

    c.add([g, letra, t]).setSize(ancho, 88).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: c, alpha: 1, x: W / 2, duration: 260, delay: 60 * k, ease: 'Quad.easeOut' });

    c.on('pointerover', () => { if (!this.bloqueado) { pintar(0x12263b, this.ac, 1); this.tweens.add({ targets: c, scale: 1.02, duration: 100 }); } });
    c.on('pointerout', () => { if (!this.bloqueado) { pintar(0x0b1a2b, this.ac, 0.5); this.tweens.add({ targets: c, scale: 1, duration: 100 }); } });
    c.on('pointerup', () => this.responder(op, c));

    c.op = op;
    c.pintar = pintar;
    return c;
  }

  responder(op, elegida) {
    if (this.bloqueado) return;
    this.bloqueado = true;

    if (op.ok) this.aciertos++;
    this.marcador.setText(`Aciertos: ${this.aciertos}`);

    // Correcta en verde; la elegida en rojo si fue incorrecta
    this.opciones.forEach(o => {
      o.setScale(1);
      if (o.op.ok) o.pintar(0x12361f, 0x5cff9d);
      else if (o.op === op) o.pintar(0x3a1616, 0xff5c5c);
      else o.setAlpha(0.45);
    });
    const correcta = this.opciones.find(o => o.op.ok);
    this.tweens.add({ targets: correcta, scale: 1.04, duration: 140, yoyo: true });
    if (!op.ok && elegida) {
      this.tweens.add({ targets: elegida, x: W / 2 + 14, duration: 50, yoyo: true, repeat: 3 });
      this.cameras.main.shake(160, 0.004);
    }

    this.time.delayedCall(1100, () => {
      this.i++;
      if (this.i < this.preguntas.length) this.mostrar();
      else this.finalizar(Math.round((this.aciertos / this.preguntas.length) * 100) / 10);
    });
  }

  finalizar(calif) {
    const p = cargar();
    const ok = calif >= this.minimo;
    const num = Number.isInteger(calif) ? calif : calif.toFixed(1);
    const nombre = this.areaInfo.nombre;

    p.puntajes[this.areaId] = Math.max(p.puntajes[this.areaId] ?? 0, calif);
    if (ok) {
      if (!p.superadas.includes(this.areaId)) p.superadas.push(this.areaId);
      const sig = AREAS[this.areaIndex + 1];
      if (sig && !p.desbloqueadas.includes(sig.id)) p.desbloqueadas.push(sig.id);
    }
    guardarProgreso(p);

    const volver = ['VOLVER AL MAPA', () => this.volver()];

    if (!ok) {
      return this.panel('NO APROBASTE', '#ff5c5c',
        [`Calificación: ${num}/10`, `Mínimo: ${this.minimo}/10`, 'Repasa la información y vuelve a intentarlo.'],
        [['REINTENTAR', () => this.scene.restart({ areaId: this.areaId, areaIndex: this.areaIndex })], volver]
      );
    }

    // La última área (Gerencia) lleva a la escena final
    if (this.areaIndex === AREAS.length - 1) {
      return this.panel('¡FELICIDADES!', '#ffd166',
        [`Calificación final: ${num}/10`, '¡Has superado todas las áreas!'],
        [['CONTINUAR', () => { this.scene.stop('Juego'); this.scene.start('Final'); }]]
      );
    }

    const sig = AREAS[this.areaIndex + 1];
    this.panel('¡ÁREA SUPERADA!', '#5cff9d', [`Área: ${nombre}`, `Calificación: ${num}/10`, `Se desbloqueó: ${sig.nombre.toUpperCase()}`], [volver]);
  }

  panel(titulo, color, lineas, botones) {
    this.tweens.killAll();
    this.input.keyboard.removeAllListeners('keydown');
    this.children.removeAll(true);
    dibujarFondo(this);

    const t = txt(this, W / 2, 200, titulo, 80, color, { fontStyle: 'bold' }).setDepth(1002).setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });
    lineas.forEach((l, i) =>
      txt(this, W / 2, 350 + i * 70, l, 36, '#ffffff', { align: 'center', wordWrap: { width: 1000 } }).setDepth(1002)
    );

    const y0 = 350 + lineas.length * 70 + 80;
    botones.forEach(([tx, cb], i) => this.crearBoton(W / 2, y0 + i * 100, tx, cb, 420, i === 0 ? this.ac : 0x7f8c99));
    // Enter activa el botón principal
    this.input.keyboard.once('keydown-ENTER', () => botones[0][1]());
  }

  crearBoton(x, y, texto, callback, ancho, color) {
    const c = this.add.container(x, y).setDepth(1002);
    const g = this.add.graphics();
    const pintar = (fill) => g.clear().fillStyle(fill).fillRoundedRect(-ancho / 2, -35, ancho, 70, 16);

    pintar(color);
    const t = this.add.text(0, 0, texto, {
      fontFamily: FUENTE, fontSize: '32px', color: '#ffffff', fontStyle: 'bold'
    }).setOrigin(0.5).setResolution(2);

    c.add([g, t]).setSize(ancho, 70).setInteractive({ useHandCursor: true });

    const claro = Phaser.Display.Color.ValueToColor(color).lighten(15).color;
    c.on('pointerover', () => { pintar(claro); this.tweens.add({ targets: c, scale: 1.05, duration: 100 }); });
    c.on('pointerout', () => { pintar(color); this.tweens.add({ targets: c, scale: 1, duration: 100 }); });
    c.on('pointerup', () => callback());
  }

  volver() {
    this.scene.stop();
    this.scene.resume('Juego');
  }
}
