#!/usr/bin/env node
// Genera calendarios (PDF, ICS, JSON y GEDCOM fusionado) desde la línea de órdenes o en
// GitHub Actions, con el mismo motor que la página web.
//
//   node cli.mjs --config calendarios.json [--out dist]
//
// El PDF necesita Playwright (npm install) y un Chromium (npx playwright install chromium,
// o la variable CHROME_PATH apuntando a un Chrome ya instalado).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as C from "./calfam.js";

const args = process.argv.slice(2);
const arg = (n, def) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : def; };
const cfgPath = path.resolve(arg("--config", "calendarios.json"));
const outDir = path.resolve(arg("--out", "dist"));
const base = path.dirname(cfgPath);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
fs.mkdirSync(outDir, { recursive: true });

const leer = f => {
  const r = C.leerArchivo(fs.readFileSync(path.resolve(base, f), "utf8"));
  if (r.tipo !== "arbol") throw new Error(`${f} no es un árbol (GEDCOM o JSON de personas)`);
  return r.gedcom;
};
const clave = e => `${e.t}|${e.m}|${e.d}|${e.n}`;

let navegador = null;
async function pdf(html, destino) {
  if (navegador === false) return false;
  if (!navegador) {
    try {
      const { chromium } = await import("playwright");
      navegador = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    } catch (e) {
      console.warn(`  (sin PDF: no encuentro Playwright/Chromium — ${e.message.split("\n")[0]})`);
      navegador = false; return false;
    }
  }
  const tmp = path.join(outDir, `.tmp-${Date.now()}.html`);
  fs.writeFileSync(tmp, html);
  const pg = await navegador.newPage();
  await pg.goto(pathToFileURL(tmp).href);
  await pg.evaluate(() => document.fonts.ready);
  await pg.pdf({ path: destino, preferCSSPageSize: true, printBackground: true });
  await pg.close();
  fs.rmSync(tmp);
  return true;
}

for (const cal of cfg.calendarios) {
  const o = { anio: cfg.anio ?? new Date().getFullYear() + 1, luna: true, papel: "A3", orientacion: "horizontal",
    zona: "Atlantic/Canary", recordatorios: true, politica: true, ...cfg.comun, ...cal };
  const id = cal.id || C.normalizar(o.titulo || "calendario").replace(/[^a-z0-9]+/g, "-");
  console.log(`▸ ${o.titulo || id}`);
  const fuentes = (cal.fuentes || []).map(leer);
  const arbol = fuentes.length ? C.cargarArbol(fuentes) : null;
  let ids = new Set();
  if (arbol) {
    let yo = null;
    if (cal.yo) {
      const q = C.normalizar(cal.yo);
      yo = [...arbol.personas.values()].find(p => C.normalizar(p.completo) === q || C.normalizar(p.etiqueta) === q)?.id;
      if (!yo) throw new Error(`No encuentro a «${cal.yo}» en el árbol`);
    }
    ids = C.seleccionar(arbol, yo, cal.todo || !yo ? { grado: "todo" } : { desde: o.desde ?? 0, hasta: o.hasta ?? 4, politica: o.politica });
    for (const n of cal.incluir || []) { const p = [...arbol.personas.values()].find(x => C.normalizar(x.completo) === C.normalizar(n) || C.normalizar(x.etiqueta) === C.normalizar(n)); if (p) ids.add(p.id); else console.warn(`  (no encuentro a «${n}» para incluir)`); }
    for (const n of cal.excluir || []) for (const [k, p] of arbol.personas) if (C.normalizar(p.completo) === C.normalizar(n) || C.normalizar(p.etiqueta) === C.normalizar(n)) ids.delete(k);
    // apodos fijados en la configuración (por si el programa de genealogía no los guarda)
    for (const [quien, ap] of Object.entries({ ...(cfg.comun?.apodosFijos || {}), ...(cal.apodosFijos || {}) })) {
      const p = [...arbol.personas.values()].find(x => C.normalizar(x.completo) === C.normalizar(quien) || C.normalizar(x.etiqueta) === C.normalizar(quien));
      if (!p) { console.warn(`  (no encuentro a «${quien}» para su apodo)`); continue; }
      p.apodoSolo = ap.trim();
      p.apodo = ap.trim().split(/\s+/).length > 1 ? ap.trim() : [ap.trim(), p.primer].filter(Boolean).join(" ");
    }
    if (arbol.duplicados.length) console.log(`  ${arbol.duplicados.length} personas en más de un árbol, unidas`);
  }
  let ev = arbol ? C.eventos(arbol, ids, { recordatorios: o.recordatorios, apodos: o.apodos !== false, formato: o.nombres || "completo", renombres: { ...(cfg.comun?.renombrar || {}), ...(cal.renombrar || {}) } }).ev : [];
  // eventos añadidos a mano: lista en el propio config o un JSON exportado desde la web
  const extra = [...(cal.eventos || []), ...(cal.eventosArchivo ? JSON.parse(fs.readFileSync(path.resolve(base, cal.eventosArchivo), "utf8")).eventos : [])];
  const vistos = new Set(ev.map(clave));
  ev.push(...extra.filter(e => !vistos.has(clave(e))));
  const quitar = new Set(cal.quitarEventos || []);
  ev = ev.filter(e => !quitar.has(clave(e))).sort((a, b) => a.m - b.m || a.d - b.d || a.n.localeCompare(b.n, "es"));

  if (o.simbolos === true) o.simbolos = { m: "†", n: "*" };
  const nombre = path.join(outDir, id);
  fs.writeFileSync(`${nombre}.ics`, C.generarICS(ev, { nombre: o.titulo, anio: o.anio, zona: o.zona, avisos: o.avisos !== false, simbolos: o.simbolos || null }));
  fs.writeFileSync(`${nombre}.json`, C.exportarJSON(ev, { anio: o.anio, titulo: o.titulo, dedicatoria: o.dedicatoria, acento: o.acento, paleta: o.paleta, colores: o.colores, simbolos: o.simbolos, edad: o.edad, aniosRecuerdo: o.aniosRecuerdo, luna: o.luna, papel: o.papel, orientacion: o.orientacion }));
  if (fuentes.length > 1) fs.writeFileSync(`${nombre}.ged`, arbol.gedcom);
  const papeles = Array.isArray(o.papel) ? o.papel : [o.papel];
  for (const papel of papeles) {
    const html = C.generarHTML(ev, { ...o, papel, fuentes: pathToFileURL(path.join(aqui, "fonts")).href + "/" });
    const suf = papeles.length > 1 ? `-${papel}` : "";
    if (await pdf(html, `${nombre}${suf}.pdf`)) console.log(`  PDF ${papel} ${o.orientacion}`);
  }
  const c = ev.filter(e => e.t === "c").length;
  console.log(`  ${c} cumpleaños, ${ev.length - c} otras fechas → ${path.relative(process.cwd(), nombre)}.{pdf,ics,json}`);
}
if (navegador) await navegador.close();
