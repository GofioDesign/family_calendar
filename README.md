# Calendario familiar

Convierte un árbol genealógico en un **calendario de cumpleaños y recuerdos**:

- **ICS** para el móvil, Google Calendar, Apple o Outlook, con avisos.
- **PDF** para imprimir y poner en la nevera, en A3, A4, Carta o Tabloide, horizontal o vertical. Cada mes ocupa una página, con los eventos escritos dentro de cada día y las fases de la luna.
- **JSON** con la lista de eventos, para guardarla, compartirla o volver a cargarla.

**Úsalo en el navegador:** abre `index.html` (o la web de GitHub Pages de este repositorio). Todo se procesa en tu ordenador y el árbol no se envía a ningún sitio.

## Editor del árbol

`editor.html` sirve para revisar y corregir el árbol antes de hacer el calendario, o simplemente para tenerlo limpio. Abres un `.ged` o el `.json` de Lineage y aparece una tabla con todas las personas.

- **Qué se edita en la tabla:** nombre, apellidos, apodo, sexo, fecha y lugar de nacimiento, si ha fallecido, y fecha y lugar de defunción.
- **Fechas:** escribe `13/01/1979`, `01/1979`, `1979`, `c. 1980`, `est. 06/01/2027` o directamente en GEDCOM (`ABT 1980`). Si la fecha no es válida (un 31 de febrero, por ejemplo), la casilla se marca.
- **Relaciones (👪):** padres, parejas e hijos, que se pueden añadir o quitar. Si dos familias tienen la misma pareja, se unen solas.
- **Altas y bajas:** puedes añadir y borrar personas. Al borrar a alguien, se quita también de sus familias.
- **Filtros para encontrar lo que falta:**
  - vivos sin fecha completa;
  - fechas aproximadas;
  - fallecidos sin fechas;
  - nombres repetidos (el fallo de Lineage «Celia Faustina Faustina»);
  - posibles duplicados;
  - personas sin familia;
  - personas con apodo;
  - personas que has cambiado.
- **Ordenar y buscar:** clic en la cabecera de una columna para ordenar, y un buscador por nombre o lugar.
- **Deshacer** los últimos cambios.
- **Descargar el GEDCOM corregido**, o **pasarlo directamente al calendario**.

Se conserva todo lo que el editor no toca (notas, fuentes, otros eventos…). Al guardar, se regeneran las referencias `FAMS`/`FAMC` para que el archivo sea coherente.

Desde el calendario, con un árbol cargado, el enlace «Revisar o corregir el árbol en el editor» lo abre ya cargado.

## Cómo funciona

1. **Sube tu árbol** en **GEDCOM** (`.ged`) o en **JSON**: la exportación de Lineage o cualquier JSON con `persons`, `parentChildRelations` y `partnerships`.
   - Si subes varios árboles, se fusionan. Quien aparece en más de uno (mismo nombre de pila y primer apellido, sin fechas que se contradigan) cuenta una sola vez.
   - Puedes descargar el árbol fusionado en GEDCOM.
2. **Elige quién eres**. El parentesco de cada persona se calcula desde ti.
3. **Elige la amplitud**: un rango de grados, por ejemplo del 0 al 4. Se cuentan como en el código civil:
   - **0:** tú y tu pareja
   - **1:** padres e hijos
   - **2:** hermanos, abuelos y nietos
   - **3:** tíos, sobrinos y bisabuelos
   - **4:** primos y tíos abuelos
   - **5:** hijos de primos y tíos segundos
   - **6:** primos segundos
   - …y así hasta el 8.

   Si activas **familia política**, entran también las parejas de tus parientes y la familia de tu pareja (suegros, cuñados…), con el mismo grado. También puedes marcar **todo el árbol**.
4. **Revisa a las personas**: puedes marcar o desmarcar a cualquiera.
5. **Revisa los eventos**: puedes quitar los que no quieras y añadir otros a mano (aniversarios, santos, una fecha aproximada que sí quieras poner…).
6. **Diseño**: año, título, dedicatoria, papel y orientación. También la **paleta**: seis predefinidas (una en blanco y negro) o la tuya propia, color a color. Los recuerdos pueden ir **con texto o con símbolos** (por defecto † y \*, cambiables). Y la opción de mostrar las fases de la luna.
7. **Descarga** el PDF, el ICS o el JSON. El PDF se genera directamente en el tamaño elegido, sin necesitar una impresora A3 instalada: cada página se dibuja a unos 200 ppp. «Imprimir» abre el diálogo del navegador, por si prefieres imprimir directamente o guardar un PDF vectorial.

### Qué fechas entran

| Persona | Evento |
|---|---|
| Viva, con fecha de nacimiento completa | 🎂 Cumpleaños |
| Fallecida, con fecha de defunción completa | 🕯️ En memoria de… |
| Fallecida, con fecha de nacimiento completa | 🕯️ Nacimiento de… |

Las fechas **aproximadas** (`ABT`, `EST`, «hacia 1980»…) o **sin día** no entran solas, pero se pueden añadir a mano. Las mascotas (`SEX X`) no entran.

Los nombres aparecen como nombre de pila y primer apellido; las partículas van unidas («Oafa El Mahil», «María de la Cruz»).

### Apodos y nombres a mano

A veces conocemos a alguien por otro nombre. Hay dos maneras de que salga así en el calendario:

- **En el árbol.** Puedes ponerle un apodo (`NICK`) dentro del nombre o añadirle un segundo nombre de tipo alias (`TYPE AKA`):
  ```
  1 NAME Juan Alberto /González Rodríguez/
  2 NICK Juanal
  1 NAME Mercedita /Pérez/
  2 TYPE AKA
  ```
  Con «Usar apodos» activado (es lo normal), sale «Juanal González». En el JSON de Lineage cuentan los nombres secundarios de tipo alias o apodo.
- **En la herramienta.** Pulsa ✎ junto a la persona o al evento y escribe cómo quieres que salga. Este cambio va por delante del apodo. Se recuerda en tu navegador y va incluido en el JSON que descargas.

En el ICS, los cumpleaños avisan la víspera y el mismo día a las 9:00, y los recordatorios, el mismo día a las 9:00. Los eventos se repiten cada año.

## En la línea de órdenes o en GitHub Actions

```sh
npm install                      # instala Playwright (solo hace falta para el PDF)
npx playwright install chromium  # o usa CHROME_PATH=/ruta/a/chrome
node cli.mjs --config calendarios.json --out dist
```

Por cada calendario del archivo de configuración genera `id.pdf` (o un PDF por papel), `id.ics` y `id.json`; si hay varias fuentes, también `id.ged` con la fusión.

### Repositorio de una familia

La carpeta [`plantilla-repo-familia/`](plantilla-repo-familia/) es la base para que cada familia tenga su propio repositorio (privado), con su árbol, que regenere los calendarios automáticamente:

1. Copia `calendarios.json` y `.github/workflows/calendario.yml` en el repositorio de la familia, junto a su `.ged` o `.json`.
2. Ajusta `calendarios.json` con los campos que necesites:
   - `fuentes`: los archivos del árbol.
   - `yo`: quién eres. Puede ser el nombre completo o el nombre de pila con el primer apellido.
   - `desde` y `hasta`: el rango de grados. Con `todo: true` entra el árbol entero.
   - `politica`: si entra la familia política.
   - `incluir` y `excluir`: personas que añadir o quitar a mano.
   - `eventos`: eventos añadidos a mano. También puedes usar `eventosArchivo`, que apunta a un JSON exportado desde la web.
   - `quitarEventos`: eventos que no quieres, con el formato `"t|mes|día|Nombre"`.
   - `renombrar`: cómo quieres que salga alguien, por ejemplo `{ "Antonio González Carlos": "Abuelo Antonio" }`. La clave es su nombre completo en el árbol. Va dentro de cada calendario o en `comun`.
   - `apodos`: con `false` no se usan los apodos del árbol.
   - `apodosFijos`: apodos que se aplican aunque el árbol no los traiga, por ejemplo `{ "Guacimara Guerra Esponda": "Guasi" }`.
   - `nombres`: con `"corto"` sale solo el nombre o el apodo, y el apellido únicamente si dos personas coinciden. Con `"completo"` (la opción por defecto) sale el nombre o apodo con el primer apellido.
   - `simbolos`: `{ "m": "†", "n": "*" }` (o `true`) pone símbolos en lugar de «En memoria de…» y «Nacimiento de…».
   - `edad`: con `true` sale la edad que cumple cada uno («Guasi · 48»). Con `aniosRecuerdo: true` salen también los años en los recuerdos.
   - `paleta`: `clasica`, `atlantico`, `laurisilva`, `buganvilla`, `arena` o `bn` (blanco y negro).
   - `colores`: los cambios sueltos sobre la paleta, por ejemplo `{ "cumple": "#F4D35E" }`. Las claves son:
     - `acento`: el nombre del mes y los domingos;
     - `texto` y `secundario`: el texto principal y el secundario;
     - `cumple`, `recuerdo` y `otro`: los cumpleaños, los recuerdos y las otras fechas;
     - `fondo` y `finde`: el fondo de la página y el de sábados y domingos;
     - `vacio`: los días de otro mes;
     - `lineas` y `luna`: las líneas de la cuadrícula y las fases de la luna.
3. Cada vez que subas un árbol nuevo, la acción genera los calendarios y los publica en la release **«calendario»** del repositorio. Desde ahí se descargan el PDF y el ICS.

Tipos de evento en JSON: `c` (cumpleaños), `m` (en memoria de), `n` (nacimiento de), `o` (otra fecha).

## Archivos

- `index.html`: la herramienta web del calendario.
- `editor.html`: el editor del árbol.
- `calfam.js`: el motor, que funciona igual en el navegador y en Node, sin dependencias. Hace lo siguiente:
  - lee y fusiona GEDCOM;
  - convierte el JSON de Lineage;
  - calcula parentescos;
  - saca los eventos;
  - genera el ICS y el calendario imprimible;
  - calcula las fases de la luna (Meeus, cap. 49).
- `cli.mjs`: la versión de línea de órdenes, la que usan las acciones.
- `fonts/`: Inter y Bricolage Grotesque, con licencia SIL Open Font License.
