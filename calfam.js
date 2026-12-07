// calfam.js — de GEDCOM a calendario familiar (ICS + páginas A3 para imprimir).
// Funciona igual en el navegador y en Node. No depende de nada ni envía datos a ningún sitio.

// ───────────────────────────────────────────────────────────── GEDCOM: lectura y escritura
const LINEA = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?:\s(.*))?$/;

export function leerGedcom(texto) {
  const raices = [], pila = [];
  for (const l of texto.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = LINEA.exec(l);
    if (!m) continue;
    const nodo = { nivel: +m[1], xref: m[2] || null, tag: m[3], valor: (m[4] || "").trimEnd(), hijos: [] };
    while (pila.length && pila.at(-1).nivel >= nodo.nivel) pila.pop();
    (pila.length ? pila.at(-1).hijos : raices).push(nodo);
    pila.push(nodo);
  }
  return raices;
}

export function escribirGedcom(raices) {
  const out = [];
  const rec = (n, nivel) => {
    out.push(`${nivel} ${n.xref ? n.xref + " " : ""}${n.tag}${n.valor ? " " + n.valor : ""}`);
    n.hijos.forEach(h => rec(h, nivel + 1));
  };
  raices.forEach(r => rec(r, 0));
  return out.join("\n") + "\n";
}

const sub = (n, t) => n && n.hijos.find(h => h.tag === t);
const subs = (n, t) => (n ? n.hijos.filter(h => h.tag === t) : []);
const tamano = n => 1 + n.hijos.reduce((a, h) => a + tamano(h), 0);
const clonar = n => ({ ...n, hijos: n.hijos.map(clonar) });

// ───────────────────────────────────────────────────────────── fechas
const MESES_GED = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const APROX = new Set(["ABT", "EST", "CAL", "BEF", "AFT", "BET", "FROM", "TO", "INT"]);

export function leerFecha(valor) {
  if (!valor) return null;
  let p = valor.toUpperCase().split(/\s+/).filter(Boolean);
  const aprox = APROX.has(p[0]);
  if (aprox) p = p.slice(1);
  let dia = null, mes = null, anio = null;
  const i = p.findIndex(x => MESES_GED.includes(x));
  if (i >= 0) {
    mes = MESES_GED.indexOf(p[i]) + 1;
    if (i > 0 && /^\d+$/.test(p[i - 1])) dia = +p[i - 1];
    if (/^\d+$/.test(p[i + 1] || "")) anio = +p[i + 1];
  } else {
    const n = p.filter(x => /^\d+$/.test(x));
    if (n.length) anio = +n.at(-1);
  }
  return { dia, mes, anio, aprox, texto: valor, exacta: !!(dia && mes && !aprox) };
}

// ───────────────────────────────────────────────────────────── personas
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "el", "san", "santa", "da", "do", "dos", "van", "von", "di"]);
export const normalizar = s => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function nombreDePila(completo, givn) {
  // Lineage exporta a veces el segundo nombre repetido («Celia Faustina Faustina»).
  completo = completo.replace(/\s+/g, " ").trim();
  if (givn && completo.startsWith(givn)) {
    const resto = completo.slice(givn.length).split(" ").filter(Boolean);
    if (resto.every(r => givn.split(" ").includes(r))) return givn;
  }
  const pal = completo.split(" ");
  return pal.filter((p, i) => i === 0 || p !== pal[i - 1]).join(" ") || givn;
}

function primerApellido(apellidos) {
  const primer = [];
  for (const p of apellidos.split(" ").filter(Boolean)) { primer.push(p); if (!PARTICULAS.has(p.toLowerCase())) break; }
  return primer.join(" ");
}

function personaDeNodo(n) {
  const nm = sub(n, "NAME");
  const valor = nm ? nm.valor : "";
  const [pila = "", ape = ""] = valor.split("/");
  const givn = (sub(nm, "GIVN")?.valor || "").trim();
  const surn = (sub(nm, "SURN")?.valor || "").trim();
  const b = sub(n, "BIRT"), d = sub(n, "DEAT");
  const nombre = nombreDePila(pila, givn) || "(sin nombre)";
  const apellidos = (ape || surn).trim();
  const primer = primerApellido(apellidos);
  // apodo: NICK del nombre principal o, si no hay, un segundo NAME de tipo AKA
  let apodo = "", apodoSolo = "";
  // (Lineage a veces cuelga el NICK de un segundo NAME vacío, así que se busca en todos)
  const nombres = subs(n, "NAME");
  const nick = ([nm, ...nombres.filter(x => x !== nm)].map(x => sub(x, "NICK")?.valor || "").find(v => v.trim()) || "").trim();
  // un apodo de una palabra lleva el primer apellido («Guasi Guerra»); uno de varias
  // palabras va tal cual («Abuelo Justo», «Titi Mana»)
  const conApellido = (a, ap) => a.trim().split(/\s+/).length > 1 ? a.trim() : [a.trim(), ap].filter(Boolean).join(" ");
  if (nick && normalizar(nick) !== normalizar(nombre)) { apodoSolo = nick.trim(); apodo = conApellido(nick, primer); }
  else {
    const aka = nombres.find(x => x !== nm && x.valor.trim() && /^(aka|alias|nickname)$/i.test(sub(x, "TYPE")?.valor || ""));
    if (aka) {
      const [ap = "", aa = ""] = aka.valor.split("/");
      const pilaAka = ap.replace(/\s+/g, " ").trim() || (sub(aka, "GIVN")?.valor || "").trim();
      if (pilaAka) { apodoSolo = pilaAka; apodo = aa.trim() ? [pilaAka, primerApellido(aa.trim())].join(" ") : conApellido(pilaAka, primer); }
    }
  }
  return {
    id: n.xref, nombre, apellidos, apodo, apodoSolo, primer,
    etiqueta: [nombre, primer].filter(Boolean).join(" "),
    completo: [nombre, apellidos].filter(Boolean).join(" "),
    sexo: sub(n, "SEX")?.valor || "U",
    nac: leerFecha(sub(b, "DATE")?.valor),
    fall: leerFecha(sub(d, "DATE")?.valor),
    fallecida: !!d,
    mascota: (sub(n, "SEX")?.valor || "") === "X",
  };
}

// ───────────────────────────────────────────────────────────── fusión de árboles
function compatibles(a, b) {
  if (normalizar(a.etiqueta) !== normalizar(b.etiqueta)) return false;
  if (a.sexo !== "U" && b.sexo !== "U" && a.sexo !== b.sexo) return false;
  for (const [x, y] of [[a.nac, b.nac], [a.fall, b.fall]]) {
    if (!x || !y || x.aprox || y.aprox) continue;
    for (const k of ["anio", "mes", "dia"]) if (x[k] && y[k] && x[k] !== y[k]) return false;
  }
  return true;
}

/** Une varios GEDCOM en uno. Quien aparece en más de un árbol (mismo nombre de pila y
 *  primer apellido, sin fechas que se contradigan) queda una sola vez, con el registro
 *  más completo; las parejas repetidas se unen y juntan a sus hijos. */
export function fusionar(textos, nombre = "Familia") {
  const indis = [], fams = [], elegidos = [], duplicados = [];
  textos.forEach((texto, k) => {
    const raices = leerGedcom(texto).map(clonar);
    const mapa = new Map();
    for (const n of raices.filter(r => r.tag === "INDI")) {
      const p = personaDeNodo(n);
      const igual = elegidos.find(q => q.k !== k && compatibles(p, q.p));
      if (igual) {
        mapa.set(n.xref, igual.id);
        duplicados.push(p.etiqueta);
        let kept = igual.nodo, drop = n;
        if (tamano(n) > tamano(igual.nodo)) {
          n.xref = igual.id;
          indis[indis.indexOf(igual.nodo)] = n;
          igual.nodo = n;
          [kept, drop] = [n, kept];
        }
        // que no se pierdan apodos ni alias del registro descartado
        const nmK = sub(kept, "NAME"), nmD = sub(drop, "NAME");
        if (nmK && nmD && !sub(nmK, "NICK") && sub(nmD, "NICK")) nmK.hijos.push(sub(nmD, "NICK"));
        const akas = valor => subs(valor, "NAME").filter(x => /^aka$/i.test(sub(x, "TYPE")?.valor || ""));
        for (const a of akas(drop)) if (!akas(kept).some(x => x.valor === a.valor)) kept.hijos.push(a);
        igual.p = personaDeNodo({ ...kept, xref: igual.id });
      } else {
        const nuevo = `@A${k}${n.xref.replace(/@/g, "")}@`;
        mapa.set(n.xref, nuevo);
        n.xref = nuevo;
        elegidos.push({ id: nuevo, nodo: n, p: { ...p, id: nuevo }, k });
        indis.push(n);
      }
    }
    for (const f of raices.filter(r => r.tag === "FAM")) {
      f.xref = `@A${k}${f.xref.replace(/@/g, "")}@`;
      f.hijos.forEach(h => { if (["HUSB", "WIFE", "CHIL"].includes(h.tag) && mapa.has(h.valor)) h.valor = mapa.get(h.valor); });
      fams.push(f);
    }
  });
  const porPareja = new Map(), finales = [];
  for (const f of fams) {
    const clave = f.hijos.filter(h => h.tag === "HUSB" || h.tag === "WIFE").map(h => h.valor).sort().join("+");
    if (clave && porPareja.has(clave)) {
      const base = porPareja.get(clave);
      const ya = new Set(subs(base, "CHIL").map(h => h.valor));
      subs(f, "CHIL").forEach(h => { if (!ya.has(h.valor)) base.hijos.push(h); });
      continue;
    }
    if (clave) porPareja.set(clave, f);
    finales.push(f);
  }
  const validas = new Set(finales.map(f => f.xref));
  indis.forEach(n => { n.hijos = n.hijos.filter(h => !["FAMS", "FAMC"].includes(h.tag) || validas.has(h.valor)); });
  const cab = { nivel: 0, tag: "HEAD", valor: "", xref: null, hijos: [
    { tag: "GEDC", valor: "", hijos: [{ tag: "VERS", valor: "5.5.1", hijos: [] }, { tag: "FORM", valor: "LINEAGE-LINKED", hijos: [] }] },
    { tag: "CHAR", valor: "UTF-8", hijos: [] },
    { tag: "SOUR", valor: "calendario-familiar", hijos: [{ tag: "NAME", valor: nombre, hijos: [] }] },
  ] };
  const raices = [cab, ...indis, ...finales, { tag: "TRLR", valor: "", xref: null, hijos: [] }];
  return { raices, texto: escribirGedcom(raices), duplicados: [...new Set(duplicados)] };
}

// ───────────────────────────────────────────────────────────── JSON (Lineage) → GEDCOM
const SEXO = { MALE: "M", FEMALE: "F", OTHER: "X", UNKNOWN: "U" };
const MOD = { ABT: "ABT", EST: "EST", CAL: "CAL", BEF: "BEF", AFT: "AFT" };

function fechaJSON(f) {
  if (!f || (!f.year && !f.month)) return null;
  const partes = [f.day, f.month ? MESES_GED[f.month - 1] : null, f.year].filter(Boolean).join(" ");
  const mod = MOD[f.modifier] || (f.approximate ? "ABT" : "");
  return (mod ? mod + " " : "") + partes;
}

/** Convierte la exportación JSON de Lineage (y formatos parecidos: persons +
 *  parentChildRelations + partnerships) en texto GEDCOM. */
export function jsonAGedcom(obj) {
  const t = obj.tree || obj;
  const id = new Map((t.persons || []).map((p, i) => [p.id, `@I${i + 1}@`]));
  const L = ["0 HEAD", "1 GEDC", "2 VERS 5.5.1", "1 CHAR UTF-8", `1 SOUR ${t.name ? "Lineage" : "JSON"}`];
  for (const p of t.persons || []) {
    if (p.deletedAt) continue;
    const nm = (p.names || []).find(n => n.isPrimary) || (p.names || [])[0] || {};
    const pila = [nm.givenName, nm.middleName && !(nm.givenName || "").includes(nm.middleName) ? nm.middleName : ""].filter(Boolean).join(" ")
      || p.displayName || "";
    L.push(`0 ${id.get(p.id)} INDI`, `1 NAME ${pila} /${nm.familyName || ""}/`);
    if (nm.givenName) L.push(`2 GIVN ${pila}`);
    if (nm.familyName) L.push(`2 SURN ${nm.familyName}`);
    const nick = p.nickname || p.nickName || nm.nickname || "";
    if (nick) L.push(`2 NICK ${nick}`);
    for (const otro of (p.names || []).filter(x => x !== nm && x.givenName && /aka|alias|nick|known|other/i.test(x.nameType || "")))
      L.push(`1 NAME ${otro.givenName} /${otro.familyName || ""}/`, "2 TYPE AKA");
    L.push(`1 SEX ${SEXO[p.gender] || "U"}`);
    const b = fechaJSON(p.birthDate), d = fechaJSON(p.deathDate);
    if (b) L.push("1 BIRT", `2 DATE ${b}`);
    if (d || p.isLiving === false) { L.push("1 DEAT"); if (d) L.push(`2 DATE ${d}`); }
  }
  // familias: parejas y, para cada hijo, el conjunto de sus padres
  const padresDe = new Map();
  for (const r of t.parentChildRelations || []) {
    if (!id.has(r.parentId) || !id.has(r.childId)) continue;
    if (!padresDe.has(r.childId)) padresDe.set(r.childId, new Set());
    padresDe.get(r.childId).add(r.parentId);
  }
  const fams = new Map();
  const fam = clave => { if (!fams.has(clave)) fams.set(clave, { padres: clave.split("+"), hijos: [] }); return fams.get(clave); };
  for (const pa of t.partnerships || []) {
    const ids = (pa.partnerIds || []).filter(x => id.has(x));
    if (ids.length) fam(ids.sort().join("+"));
  }
  for (const [hijo, ps] of padresDe) fam([...ps].sort().join("+")).hijos.push(hijo);
  let n = 0;
  for (const f of fams.values()) {
    L.push(`0 @F${++n}@ FAM`);
    f.padres.forEach((x, i) => L.push(`1 ${i ? "WIFE" : "HUSB"} ${id.get(x)}`));
    f.hijos.forEach(h => L.push(`1 CHIL ${id.get(h)}`));
  }
  L.push("0 TRLR");
  return L.join("\n") + "\n";
}

/** Reconoce el contenido de un archivo: GEDCOM, JSON de árbol o JSON de calendario
 *  exportado por esta herramienta. */
export function leerArchivo(texto) {
  const limpio = texto.replace(/^\uFEFF/, "").trim();
  if (limpio.startsWith("{") || limpio.startsWith("[")) {
    const obj = JSON.parse(limpio);
    if (obj.formato === "calendario-familiar") return { tipo: "calendario", datos: obj };
    if (obj.tree?.persons || obj.persons) return { tipo: "arbol", gedcom: jsonAGedcom(obj) };
    throw new Error("El JSON no parece ni un árbol (persons) ni un calendario de esta herramienta.");
  }
  if (/^0\s+HEAD/m.test(limpio)) return { tipo: "arbol", gedcom: limpio };
  throw new Error("No reconozco el formato: sube un archivo GEDCOM (.ged) o JSON.");
}

/** JSON del calendario para guardarlo, compartirlo o volver a cargarlo aquí. */
export function exportarJSON(ev, opciones = {}) {
  return JSON.stringify({ formato: "calendario-familiar", version: 1, ...opciones,
    eventos: ev.map(({ t, m, d, n, y, manual }) => ({ t, m, d, n, ...(y ? { y } : {}), ...(manual ? { manual } : {}) })) }, null, 2);
}

// ───────────────────────────────────────────────────────────── modelo del árbol
export function cargarArbol(textos) {
  const { raices, texto, duplicados } = fusionar(Array.isArray(textos) ? textos : [textos]);
  const personas = new Map(), padres = new Map(), hijos = new Map(), parejas = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  raices.filter(r => r.tag === "INDI").forEach(n => personas.set(n.xref, personaDeNodo(n)));
  for (const f of raices.filter(r => r.tag === "FAM")) {
    const pr = f.hijos.filter(h => h.tag === "HUSB" || h.tag === "WIFE").map(h => h.valor).filter(id => personas.has(id));
    const ch = subs(f, "CHIL").map(h => h.valor).filter(id => personas.has(id));
    if (pr.length === 2) { add(parejas, pr[0], pr[1]); add(parejas, pr[1], pr[0]); }
    for (const c of ch) for (const p of pr) { add(padres, c, p); add(hijos, p, c); }
  }
  return { personas, padres, hijos, parejas, gedcom: texto, duplicados };
}

// ───────────────────────────────────────────────────────────── parentesco
function antepasados(arbol, id) {
  const dist = new Map([[id, 0]]), cola = [id];
  while (cola.length) {
    const x = cola.shift();
    for (const p of arbol.padres.get(x) || []) if (!dist.has(p)) { dist.set(p, dist.get(x) + 1); cola.push(p); }
  }
  return dist;
}

function consanguinidad(arbol, yo) {
  // Para cada pariente de sangre: generaciones que hay que subir desde ti (sube) y bajar
  // hasta él (baja) pasando por el antepasado común más cercano. Grado civil = sube + baja.
  const mios = antepasados(arbol, yo), res = new Map();
  for (const [anc, sube] of mios) {
    const dist = new Map([[anc, 0]]), cola = [anc];
    while (cola.length) {
      const x = cola.shift();
      const prev = res.get(x);
      const baja = dist.get(x);
      if (!prev || sube + baja < prev.sube + prev.baja) res.set(x, { sube, baja });
      for (const h of arbol.hijos.get(x) || []) if (!dist.has(h)) { dist.set(h, baja + 1); cola.push(h); }
    }
  }
  return res;
}

const G = (sexo, m, f) => (sexo === "M" ? m : sexo === "F" ? f : `${m}/${f.slice(-1) === "a" ? "a" : f}`);
const PREF = ["", "", "", "bis", "tatara"];

export function nombreParentesco(sube, baja, sexo) {
  const g = (m, f) => G(sexo, m, f);
  if (sube === 0 && baja === 0) return "Tú";
  if (baja === 0) {
    if (sube === 1) return g("padre", "madre");
    if (sube === 2) return g("abuelo", "abuela");
    return sube <= 4 ? g(PREF[sube] + "abuelo", PREF[sube] + "abuela") : `antepasado (${sube} gen.)`;
  }
  if (sube === 0) {
    if (baja === 1) return g("hijo", "hija");
    if (baja === 2) return g("nieto", "nieta");
    return baja <= 4 ? g(PREF[baja] + "nieto", PREF[baja] + "nieta") : `descendiente (${baja} gen.)`;
  }
  if (sube === 1 && baja === 1) return g("hermano", "hermana");
  if (baja === 1) return sube === 2 ? g("tío", "tía") : sube === 3 ? g("tío abuelo", "tía abuela") : g("tío bisabuelo", "tía bisabuela");
  if (sube === 1) return baja === 2 ? g("sobrino", "sobrina") : baja === 3 ? g("sobrino nieto", "sobrina nieta") : g("sobrino bisnieto", "sobrina bisnieta");
  if (sube === 2 && baja === 2) return g("primo", "prima");
  if (sube === 3 && baja === 3) return g("primo segundo", "prima segunda");
  if (sube === 2 && baja === 3) return g("sobrino segundo", "sobrina segunda");
  if (sube === 3 && baja === 2) return g("tío segundo", "tía segunda");
  return `pariente de ${sube + baja}.º grado`;
}

/** Clasifica a todo el árbol respecto a «yo».
 *  tipo: "yo" | "sangre" | "politica" | "otro"; grado: grado civil (null para "otro"). */
export function parentescos(arbol, yo) {
  const out = new Map();
  const sangre = consanguinidad(arbol, yo);
  for (const [id, { sube, baja }] of sangre) {
    const p = arbol.personas.get(id);
    out.set(id, { tipo: id === yo ? "yo" : "sangre", grado: sube + baja, rel: nombreParentesco(sube, baja, p.sexo) });
  }
  const poner = (id, grado, rel) => {
    const prev = out.get(id);
    if (!prev || (prev.tipo === "politica" && grado < prev.grado)) out.set(id, { tipo: "politica", grado, rel });
  };
  // parejas de tus parientes de sangre
  for (const [id, r] of [...out]) {
    for (const q of arbol.parejas.get(id) || []) {
      if (out.get(q)?.tipo === "sangre" || q === yo) continue;
      const s = arbol.personas.get(q).sexo;
      const quien = arbol.personas.get(id).nombre;
      let rel;
      if (id === yo) rel = "pareja";
      else if (r.rel.startsWith("herman")) rel = G(s, "cuñado", "cuñada");
      else if (r.rel.startsWith("hij")) rel = G(s, "yerno", "nuera");
      else if (r.rel === "padre" || r.rel === "madre") rel = G(s, "padrastro", "madrastra");
      else rel = `pareja de ${quien} (${r.rel})`;
      poner(q, id === yo ? 0 : r.grado, rel);
    }
  }
  // parientes de sangre de tu(s) pareja(s)
  for (const pj of arbol.parejas.get(yo) || []) {
    for (const [id, { sube, baja }] of consanguinidad(arbol, pj)) {
      if (id === pj || out.get(id)?.tipo === "sangre") continue;
      const s = arbol.personas.get(id).sexo;
      let rel;
      if (sube === 1 && baja === 0) rel = G(s, "suegro", "suegra");
      else if (sube === 1 && baja === 1) rel = G(s, "cuñado", "cuñada");
      else if (sube === 0 && baja === 1) rel = G(s, "hijastro", "hijastra");
      else rel = `${nombreParentesco(sube, baja, s)} de tu pareja`;
      poner(id, sube + baja, rel);
    }
  }
  for (const id of arbol.personas.keys()) if (!out.has(id)) out.set(id, { tipo: "otro", grado: null, rel: "otros del árbol" });
  return out;
}

/** Ids que entran según la amplitud: rango de grados [desde, hasta] (0 = tú y tu pareja),
 *  o grado "todo" para todo el árbol. */
export function seleccionar(arbol, yo, { grado, desde = 0, hasta = 4, politica = true } = {}) {
  if (typeof grado === "number") hasta = grado;
  const rels = yo ? parentescos(arbol, yo) : null;
  const sel = new Set();
  for (const [id, p] of arbol.personas) {
    if (p.mascota) continue;
    if (grado === "todo" || !rels) { sel.add(id); continue; }
    const r = rels.get(id);
    const dentro = r.grado !== null && r.grado >= desde && r.grado <= hasta;
    if ((r.tipo === "yo" || r.tipo === "sangre") && dentro) sel.add(id);
    else if (politica && r.tipo === "politica" && dentro) sel.add(id);
  }
  return sel;
}

// ───────────────────────────────────────────────────────────── eventos
/** c = cumpleaños (vivos), m = aniversario de fallecimiento, n = nacimiento de alguien fallecido.
 *  Las fechas aproximadas o incompletas no entran. */
/** Formas posibles del nombre, de la más corta a la más larga. */
function formasNombre(p, apodos) {
  const base = (apodos && p.apodoSolo) || p.nombre;
  const largo = (apodos && p.apodo) || p.etiqueta;
  return [base, largo, [base, p.apellidos].filter(Boolean).join(" "), p.completo];
}

/** Nombre con el que sale alguien en el calendario.
 *  - renombres (por nombre completo o id): se usa tal cual.
 *  - formato "completo": apodo o nombre de pila + primer apellido.
 *  - formato "corto": solo el apodo o el nombre; si coincide con otro, se alarga lo
 *    justo (primer apellido, los dos apellidos…). Para eso, «nivel» viene de nombresDe(). */
export function nombreVisible(p, { apodos = true, renombres = {}, formato = "completo", nivel = 0 } = {}) {
  const r = renombres instanceof Map ? (renombres.get(p.completo) ?? renombres.get(p.id)) : (renombres[p.completo] ?? renombres[p.id]);
  if (r && r.trim()) return r.trim();
  const f = formasNombre(p, apodos);
  return formato === "corto" ? f[nivel] : f[Math.max(1, nivel)];
}

/** Nombres de un grupo de personas, alargando solo los que coinciden entre sí. */
export function nombresDe(arbol, ids, { apodos = true, renombres = {}, formato = "completo" } = {}) {
  const ps = [...ids].map(id => arbol.personas.get(id)).filter(p => p && !p.mascota);
  const nivel = new Map(ps.map(p => [p.id, formato === "corto" ? 0 : 1]));
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const grupos = new Map();
    for (const p of ps) {
      const n = normalizar(nombreVisible(p, { apodos, renombres, formato, nivel: nivel.get(p.id) }));
      if (!grupos.has(n)) grupos.set(n, []);
      grupos.get(n).push(p);
    }
    let cambio = false;
    for (const g of grupos.values()) if (g.length > 1) for (const p of g) {
      const r = renombres[p.completo] ?? renombres[p.id];
      if ((r && r.trim()) || nivel.get(p.id) >= 3) continue;
      nivel.set(p.id, nivel.get(p.id) + 1); cambio = true;
    }
    if (!cambio) break;
  }
  return new Map(ps.map(p => [p.id, nombreVisible(p, { apodos, renombres, formato, nivel: nivel.get(p.id) })]));
}

export function eventos(arbol, ids, { recordatorios = true, apodos = true, renombres = {}, formato = "completo" } = {}) {
  const ev = [], sinFecha = [];
  // para decidir quién necesita apellido solo cuentan quienes de verdad salen en el calendario
  const conFecha = [...ids].filter(id => { const p = arbol.personas.get(id);
    return p && !p.mascota && (p.fallecida ? recordatorios && (p.fall?.exacta || p.nac?.exacta) : p.nac?.exacta); });
  const nombres = nombresDe(arbol, conFecha, { apodos, renombres, formato });
  for (const id of ids) {
    const p = arbol.personas.get(id);
    if (!p || p.mascota) continue;
    const base = { id, n: nombres.get(id) || nombreVisible(p, { apodos, renombres, formato }) };
    if (!p.fallecida) {
      if (p.nac?.exacta) ev.push({ ...base, t: "c", m: p.nac.mes, d: p.nac.dia, y: p.nac.anio });
      else sinFecha.push({ ...base, motivo: p.nac ? `fecha incompleta o aproximada (${p.nac.texto})` : "sin fecha de nacimiento" });
    } else if (recordatorios) {
      if (p.fall?.exacta) ev.push({ ...base, t: "m", m: p.fall.mes, d: p.fall.dia, y: p.fall.anio });
      if (p.nac?.exacta) ev.push({ ...base, t: "n", m: p.nac.mes, d: p.nac.dia, y: p.nac.anio });
      if (!p.fall?.exacta && !p.nac?.exacta) sinFecha.push({ ...base, motivo: "fallecido/a sin fechas exactas" });
    }
  }
  ev.sort((a, b) => a.m - b.m || a.d - b.d || a.t.localeCompare(b.t) || a.n.localeCompare(b.n, "es"));
  return { ev, sinFecha };
}

// ───────────────────────────────────────────────────────────── ICS
const escICS = s => s.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;");
const slug = s => normalizar(s).replace(/[^a-z0-9]+/g, "");
const dos = n => String(n).padStart(2, "0");

export function generarICS(ev, { nombre = "Familia", anio = new Date().getFullYear() + 1, zona = "Atlantic/Canary", avisos = true, simbolos = null } = {}) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//calendario-familiar//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${escICS(nombre)}`, `X-WR-TIMEZONE:${zona}`];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  for (const e of ev) {
    // el 29 de febrero se pasa al 28 en los años no bisiestos
    const dia = e.m === 2 && e.d === 29 && !esBisiesto(anio) ? 28 : e.d;
    let s, al;
    if (e.t === "c") { s = `🎂 Cumple de ${e.n}`; al = [["-PT15H", `Mañana es el cumple de ${e.n}`], ["PT9H", `Hoy es el cumple de ${e.n}`]]; }
    else if (e.t === "o") { s = `📅 ${e.n}`; al = [["-PT15H", `Mañana: ${e.n}`], ["PT9H", `Hoy: ${e.n}`]]; }
    else { s = textoRecuerdo(e, simbolos, true); al = [["PT9H", s]]; }
    const desc = e.y ? (e.t === "c" ? `Nació en ${e.y}` : e.t === "m" ? `Falleció en ${e.y}` : e.t === "n" ? `Nació en ${e.y}` : "") : "";
    L.push("BEGIN:VEVENT", `UID:${e.t}-${slug(e.n)}-${dos(e.m)}${dos(e.d)}@calendario-familiar`, `DTSTAMP:${stamp}`,
      ...(desc ? [`DESCRIPTION:${escICS(desc)}`] : []),
      `DTSTART;VALUE=DATE:${anio}${dos(e.m)}${dos(dia)}`, "RRULE:FREQ=YEARLY", `SUMMARY:${escICS(s)}`, "TRANSP:TRANSPARENT");
    if (avisos) for (const [t, x] of al) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:${t}`, `DESCRIPTION:${escICS(x)}`, "END:VALARM");
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.join("\r\n") + "\r\n";
}

/** Texto de un recuerdo: «En memoria de X» / «Nacimiento de X», o con símbolos («† X», «* X»). */
export function textoRecuerdo(e, simbolos, ics = false) {
  const sim = simbolos && (e.t === "m" ? simbolos.m : simbolos.n);
  if (sim) return `${sim} ${e.n}`;
  return `${ics ? "🕯️ " : ""}${e.t === "m" ? "En memoria de" : "Nacimiento de"} ${e.n}`;
}

const esBisiesto = a => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

// ───────────────────────────────────────────────────────────── fases de la luna (Meeus, cap. 49)
const rad = x => (x * Math.PI) / 180;

function faseJDE(k, tipo) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = rad(2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3);
  const Mp = rad(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
  const F = rad(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
  const O = rad(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
  const sin = Math.sin, cos = Math.cos;
  let c;
  if (tipo === 0 || tipo === 2) {
    const n = tipo === 0;
    c = (n ? -0.4072 : -0.40614) * sin(Mp) + (n ? 0.17241 : 0.17302) * E * sin(M) + (n ? 0.01608 : 0.01614) * sin(2 * Mp)
      + (n ? 0.01039 : 0.01043) * sin(2 * F) + (n ? 0.00739 : 0.00734) * E * sin(Mp - M) - (n ? 0.00514 : 0.00515) * E * sin(Mp + M)
      + (n ? 0.00208 : 0.00209) * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F)
      + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F)
      - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O) - 0.00007 * sin(Mp + 2 * M) + 0.00004 * sin(2 * Mp - 2 * F)
      + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F)
      + 0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
  } else {
    c = -0.62801 * sin(Mp) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mp + M) + 0.00862 * sin(2 * Mp) + 0.00804 * sin(2 * F)
      + 0.00454 * E * sin(Mp - M) + 0.00204 * E * E * sin(2 * M) - 0.0018 * sin(Mp - 2 * F) - 0.0007 * sin(Mp + 2 * F)
      - 0.0004 * sin(3 * Mp) - 0.00034 * E * sin(2 * Mp - M) + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F)
      - 0.00028 * E * E * sin(Mp + 2 * M) + 0.00027 * E * sin(2 * Mp + M) - 0.00017 * sin(O) - 0.00005 * sin(Mp - M - 2 * F)
      + 0.00004 * sin(2 * Mp + 2 * F) - 0.00004 * sin(Mp + M + 2 * F) + 0.00004 * sin(Mp - 2 * M) + 0.00003 * sin(Mp + M - 2 * F)
      + 0.00003 * sin(3 * M) + 0.00002 * sin(2 * Mp - 2 * F) + 0.00002 * sin(Mp - M + 2 * F) - 0.00002 * sin(3 * Mp + M);
    const W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mp) - 0.00002 * cos(Mp - M) + 0.00002 * cos(Mp + M) + 0.00002 * cos(2 * F);
    c += tipo === 1 ? W : -W;
  }
  const A = [[299.77, 0.107408, 0.000325], [251.88, 0.016321, 0.000165], [251.83, 26.651886, 0.000164], [349.42, 36.412478, 0.000126],
    [84.66, 18.206239, 0.00011], [141.74, 53.303771, 0.000062], [207.14, 2.453732, 0.00006], [154.84, 7.30686, 0.000056],
    [34.52, 27.261239, 0.000047], [207.19, 0.121824, 0.000042], [291.34, 1.844379, 0.00004], [161.72, 24.198154, 0.000037],
    [239.56, 25.513099, 0.000035], [331.55, 3.592518, 0.000023]];
  let extra = 0;
  A.forEach(([a, b, f], i) => { extra += f * sin(rad(a + b * k - (i === 0 ? 0.009173 * T2 : 0))); });
  return jde + c + extra;
}

const NOMBRES_FASE = ["nueva", "creciente", "llena", "menguante"];

/** Fases de la luna del año, con el día en la zona horaria indicada. */
export function fasesLuna(anio, zona = "Atlantic/Canary") {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const out = [];
  const k0 = Math.floor((anio - 2000) * 12.3685) - 2;
  for (let k = k0; k < k0 + 16; k++) {
    for (let t = 0; t < 4; t++) {
      const jde = faseJDE(k + t / 4, t);
      const ms = (jde - 2440587.5) * 86400000 - 69000; // TT → UTC (ΔT ≈ 69 s)
      const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
      if (+p.year !== anio) continue;
      out.push({ m: +p.month, d: +p.day, f: NOMBRES_FASE[t], h: `${p.hour}:${p.minute}` });
    }
  }
  return out.sort((a, b) => a.m - b.m || a.d - b.d);
}

// ───────────────────────────────────────────────────────────── calendario imprimible (A3 apaisado)
// ancho y alto en px a 96 ppp (horizontal) y nombre para @page
/** Tamaño de cada papel en milímetros (horizontal). */
export const PAPELES_MM = { A3: [420, 297], A4: [297, 210], Carta: [279.4, 215.9], Tabloide: [431.8, 279.4] };
export const PAPELES = { A3: [1587, 1123, "A3"], A4: [1123, 794, "A4"], Carta: [1056, 816, "letter"], Tabloide: [1632, 1056, "ledger"] };

/** Paletas de color del calendario. Claves:
 *  acento (mes, domingos), texto, secundario (días de la semana, pie), cumple, recuerdo,
 *  otro (otras fechas), fondo, finde (fondo de sábado y domingo), vacio (días de otro mes),
 *  lineas, luna. */
export const PALETAS = {
  clasica: { nombre: "Clásica (teja)", acento: "#B5432F", texto: "#1E2A3A", secundario: "#5F6B78", cumple: "#B5432F", recuerdo: "#4A5868", otro: "#B5432F", fondo: "#FFFFFF", finde: "#FAF6F4", vacio: "#F4F5F7", lineas: "#AEB6BF", luna: "#4A5868" },
  atlantico: { nombre: "Atlántico (azul)", acento: "#1D5D8C", texto: "#14212B", secundario: "#56697A", cumple: "#1D5D8C", recuerdo: "#3E4C59", otro: "#1F8A7E", fondo: "#FFFFFF", finde: "#EEF5FA", vacio: "#F1F3F5", lineas: "#A7B7C5", luna: "#3E4C59" },
  laurisilva: { nombre: "Laurisilva (verde)", acento: "#2E6B3B", texto: "#1B261D", secundario: "#5C6B5E", cumple: "#2E6B3B", recuerdo: "#4A5548", otro: "#A8741A", fondo: "#FFFFFF", finde: "#F1F6EF", vacio: "#F2F3F0", lineas: "#ADB9AA", luna: "#4A5548" },
  buganvilla: { nombre: "Buganvilla (malva)", acento: "#8E3B78", texto: "#24182A", secundario: "#6A5D70", cumple: "#8E3B78", recuerdo: "#4D4558", otro: "#C2571C", fondo: "#FFFFFF", finde: "#FAF2F8", vacio: "#F4F2F5", lineas: "#BBAFBF", luna: "#4D4558" },
  arena: { nombre: "Arena (cálida)", acento: "#9A5B13", texto: "#2B2218", secundario: "#6E6356", cumple: "#9A5B13", recuerdo: "#5A5045", otro: "#3F6E8C", fondo: "#FFFDF8", finde: "#F8F1E4", vacio: "#F3EFE8", lineas: "#C7BCAA", luna: "#5A5045" },
  bn: { nombre: "Blanco y negro", acento: "#000000", texto: "#000000", secundario: "#444444", cumple: "#000000", recuerdo: "#000000", otro: "#000000", fondo: "#FFFFFF", finde: "#F0F0F0", vacio: "#E2E2E2", lineas: "#8C8C8C", luna: "#000000" },
};

// texto blanco o negro según lo claro que sea el fondo
function textoSobre(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#fff";
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#111" : "#fff";
}

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const escHTML = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function generarHTML(ev, {
  anio = new Date().getFullYear() + 1, titulo = "Familia", dedicatoria = "", acento = null,
  luna = true, zona = "Atlantic/Canary", fuentes = "fonts/", papel = "A3", orientacion = "horizontal",
  paleta = "clasica", colores = {}, simbolos = null, captura = false, edad = false, aniosRecuerdo = false,
} = {}) {
  // edad que cumple / años desde el recuerdo, en el año del calendario
  const anos = e => (e.y && anio - e.y > 0 && ((e.t === "c" && edad) || ((e.t === "m" || e.t === "n") && aniosRecuerdo))) ? ` <span class="ed">${anio - e.y}</span>` : "";
  // colores: paleta elegida + los cambios sueltos; «acento» (versiones anteriores) tiñe mes, domingos, cumples y otras fechas
  const P = { ...PALETAS.clasica, ...(PALETAS[paleta] || {}), ...(acento ? { acento, cumple: acento, otro: acento } : {}), ...colores };
  const INK = P.texto, GREY = P.recuerdo, MUTED = P.secundario, LUNA = P.luna;
  const pp = PAPELES[papel] || PAPELES.A3;
  const vertical = orientacion === "vertical";
  const W = vertical ? pp[1] : pp[0], H = vertical ? pp[0] : pp[1];
  // El diseño está hecho para A3 apaisado (1587×1123 px a 96 ppp); para otros tamaños se
  // escala con zoom, con algo más de letra en vertical para que los nombres quepan.
  const z = Math.min(W / (vertical ? 1300 : 1587), H / (vertical ? 1840 : 1123));
  const LW = Math.round(W / z), LH = Math.round(H / z);
  const RING = `<circle cx="10" cy="10" r="8" fill="none" stroke="${LUNA}" stroke-width="1.5"/>`;
  const MOON = {
    nueva: `<circle cx="10" cy="10" r="8" fill="${LUNA}" stroke="${LUNA}" stroke-width="1.5"/>`,
    creciente: RING + `<path d="M10 2 A8 8 0 0 1 10 18 Z" fill="${LUNA}"/>`,
    llena: RING,
    menguante: RING + `<path d="M10 2 A8 8 0 0 0 10 18 Z" fill="${LUNA}"/>`,
  };
  const svg = (k, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 20 20">${MOON[k]}</svg>`;
  const lunas = new Map(luna ? fasesLuna(anio, zona).map(l => [`${l.m}-${l.d}`, l.f]) : []);
  const ff = (fam, w, file) => `@font-face{font-family:${fam};font-weight:${w};src:url(${fuentes}${file})}`;
  const css = [
    ff("Inter", 400, "inter-latin-400-normal.woff2"), ff("Inter", 500, "inter-latin-500-normal.woff2"), ff("Inter", 600, "inter-latin-600-normal.woff2"),
    ff("Brico", 500, "bricolage-grotesque-latin-500-normal.woff2"), ff("Brico", 700, "bricolage-grotesque-latin-700-normal.woff2"),
    `@page{size:${pp[2]} ${vertical ? "portrait" : "landscape"};margin:0}*{box-sizing:border-box}
body{margin:0;font-family:Inter,sans-serif;color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact;background:${P.fondo}}
.page{width:${LW}px;height:${LH}px;zoom:${captura ? 1 : z};padding:52px 56px 44px;display:flex;flex-direction:column;gap:22px;break-after:page;overflow:hidden;background:${P.fondo}}
.page:last-child{break-after:auto}
header{display:flex;align-items:flex-end;justify-content:space-between}
h1{margin:0;display:inline;font-family:Brico;font-weight:700;font-size:84px;line-height:.95;color:${P.acento}}
.yr{font-family:Brico;font-weight:500;font-size:44px;margin-left:20px}
.para{margin:0 0 6px;font-size:16px;color:${MUTED}}
.wk{display:grid;grid-template-columns:repeat(7,1fr);font-size:14px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${MUTED};padding-bottom:8px}
.wk span{padding-left:10px}
.grid{display:grid;grid-template-columns:repeat(7,1fr);flex-grow:1;border-top:2px solid ${INK};border-left:1px solid ${P.lineas}}
.c{border-right:1px solid ${P.lineas};border-bottom:1px solid ${P.lineas};padding:8px 8px 6px 10px;display:flex;flex-direction:column;gap:5px;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:flex-start}
.n{font-size:20px;font-weight:600;line-height:26px}
.nb{width:30px;height:30px;margin:-2px 0 0 -4px;border-radius:50%;background:${P.cumple};color:${textoSobre(P.cumple)};font-size:18px;font-weight:600;line-height:30px;text-align:center}
.nm{width:30px;height:30px;margin:-2px 0 0 -4px;border-radius:50%;border:2px solid ${GREY};font-size:18px;font-weight:600;line-height:26px;text-align:center}
.chip{padding:3px 8px;border-radius:5px;background:${P.cumple};color:${textoSobre(P.cumple)};font-size:14px;line-height:18px;font-weight:600}
.otro{padding:2px 7px;border-radius:5px;border:1.5px solid ${P.otro};color:${P.otro};font-size:14px;line-height:18px;font-weight:600}
.ed{font-weight:500;opacity:.85;white-space:nowrap}
.ed::before{content:"·";margin:0 4px 0 1px}
.sim{font-size:17px;line-height:14px;font-weight:700;margin-right:1px}
.mem{padding:2px 7px;border-radius:5px;border:1.5px solid ${GREY};color:${GREY};font-size:14px;line-height:18px;font-weight:600}
footer{display:flex;justify-content:space-between;align-items:center;gap:20px;font-size:13px;color:${MUTED}}
footer .l{flex-wrap:wrap}
footer .l{display:flex;gap:22px;align-items:center}
footer span{display:flex;gap:6px;align-items:center}
${captura ? "" : "@media screen{body{background:#e9ebee}.page{margin:0 auto 24px;box-shadow:0 2px 12px rgba(0,0,0,.12)}}"}
@media print{body{background:${P.fondo}}}`].join("\n");

  const conSim = simbolos && (simbolos.m || simbolos.n);
  const leyenda = `<span><span style="width:14px;height:14px;border-radius:50%;background:${P.cumple}"></span>Cumpleaños</span>`
    + (!conSim && ev.some(e => e.t === "m" || e.t === "n") ? `<span><span style="width:14px;height:14px;border-radius:50%;border:2px solid ${GREY}"></span>En memoria</span>` : "")
    + (conSim && simbolos.n && ev.some(e => e.t === "n") ? `<span><b style="color:${GREY};font-size:17px">${escHTML(simbolos.n)}</b>Nacimiento</span>` : "")
    + (conSim && simbolos.m && ev.some(e => e.t === "m") ? `<span><b style="color:${GREY};font-size:17px">${escHTML(simbolos.m)}</b>Fallecimiento</span>` : "")
    + (ev.some(e => e.t === "o") ? `<span><span style="width:14px;height:14px;border-radius:4px;border:2px solid ${P.otro}"></span>Otras fechas</span>` : "")
    + (luna ? [["nueva", "Nueva"], ["creciente", "Creciente"], ["llena", "Llena"], ["menguante", "Menguante"]].map(([k, l]) => `<span>${svg(k, 14)}${l}</span>`).join("") : "");
  const pie = [titulo, dedicatoria].filter(Boolean).map(escHTML).join(" · ");

  const paginas = MESES.map((mes, i) => {
    const mi = i + 1;
    const offset = (new Date(Date.UTC(anio, i, 1)).getUTCDay() + 6) % 7;
    const dias = new Date(Date.UTC(anio, mi, 0)).getUTCDate();
    const filas = Math.ceil((offset + dias) / 7);
    const celdas = [];
    for (let k = 0; k < filas * 7; k++) {
      const d = k - offset + 1;
      if (d < 1 || d > dias) { celdas.push(`<div class="c" style="background:${P.vacio}"></div>`); continue; }
      const de = ev.filter(e => e.m === mi && (e.d === d || (mi === 2 && e.d === 29 && d === 28 && dias === 28)));
      const cumple = de.some(e => e.t === "c"), mem = !cumple && de.some(e => e.t === "m" || e.t === "n");
      const wd = k % 7;
      const num = cumple ? `<div class="nb">${d}</div>` : mem ? `<div class="nm">${d}</div>`
        : `<div class="n" style="color:${wd === 6 ? P.acento : INK}">${d}</div>`;
      const f = lunas.get(`${mi}-${d}`);
      const items = de.map(e => e.t === "c" ? `<div class="chip">${escHTML(e.n)}${anos(e)}</div>`
        : e.t === "o" ? `<div class="otro">${escHTML(e.n)}</div>`
        : `<div class="mem">${(() => { const sim = simbolos && (e.t === "m" ? simbolos.m : simbolos.n);
            return (sim ? `<span class="sim">${escHTML(sim)}</span> ${escHTML(e.n)}` : escHTML(textoRecuerdo(e, null))) + anos(e); })()}</div>`).join("");
      celdas.push(`<div class="c" style="background:${wd >= 5 ? P.finde : P.fondo}"><div class="top">${num}${f ? svg(f) : ""}</div>${items}</div>`);
    }
    return `<section class="page">
<header><div><h1>${mes}</h1><span class="yr">${anio}</span></div><p class="para">${escHTML(titulo)}</p></header>
<div style="display:flex;flex-direction:column;flex-grow:1;min-height:0"><div class="wk">${DIAS.map(x => `<span>${x}</span>`).join("")}</div>
<div class="grid" style="grid-template-rows:repeat(${filas},minmax(0,1fr))">${celdas.join("")}</div></div>
<footer><div class="l">${leyenda}</div><span>${pie}</span></footer>
</section>`;
  });
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escHTML(titulo)} ${anio}</title><style>${css}</style></head><body>${paginas.join("")}</body></html>`;
}
