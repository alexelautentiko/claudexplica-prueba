// Genera, en la raíz del sitio (este repositorio):
//   guia/index.html  la guía en HTML, para que la encuentren los buscadores (y Claude con su búsqueda)
//   sitemap.xml      la página, la guía en HTML y la guía en texto, con la fecha del último cambio de cada una
//   robots.txt       deja fuera las carpetas de prueba
//   llms.txt         qué es el sitio y dónde está cada parte de la guía, para los asistentes de IA
//
// Lo lanza solo la Action .github/workflows/guia.yml en cada push que toque guia.md o index.html.
// A mano:  npm install --no-save marked@14.1.4 && node scripts/guia-html.mjs .
//
// La norma (21-nov-2026): la guía vive siempre en las mismas direcciones, /guia.md y /guia/. La versión va en su
// texto (línea 3) y las anteriores, en el historial de git. Las carpetas vN/ son solo para probar y no entran aquí.
//
// Por qué: en una conversación nueva, Claude no puede abrir la dirección de la guía que tiene en su memoria;
// solo las que escribe la persona o las que salen en una búsqueda. Si la guía sale en el buscador, la abre.
//
// Desde el 29-nov-2026 (SEO, ciclo 1; docs/seo/ del proyecto del canal):
//   - cada encabezado lleva su ancla (#parte-a, #receta-12…) y las menciones «receta 12» o «parte D» del texto
//     enlazan a ellas. Solo en el HTML: guia.md no cambia;
//   - title y description fijos, que no se cortan a media frase;
//   - datos estructurados (TechArticle, WebSite y Organization), con la fecha de la línea de la versión;
//   - imagen para compartir (/og.png) y llms.txt.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { marked } from 'marked';

const sitio = process.argv[2];
if (!sitio) {
  console.error('Uso: node scripts/guia-html.mjs <carpeta del sitio>');
  process.exit(1);
}

const DOMINIO = 'https://claudexplica.xyz';
// La frase de la marca: la misma en la portada, la guía, llms.txt y los perfiles del canal.
const MARCA = 'Claudexplica';
const FRASE_MARCA = 'Claudexplica (@claudexplica) es un canal en español, sin presentador, que enseña a crear con Claude paso a paso. Cuenta no oficial, sin relación con Anthropic.';
const PERFILES = [
  'https://www.instagram.com/claudexplica/',
  'https://www.youtube.com/@claudexplica',
  'https://www.tiktok.com/@claudexplica'
];

const md = readFileSync(join(sitio, 'guia.md'), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const git = (...a) => execFileSync('git', ['-C', sitio, ...a], { encoding: 'utf8' }).trim();

// La fecha de cada dirección es la del último commit que cambió su fichero (hoy, si tiene cambios sin guardar).
// Así el sitemap solo dice «ha cambiado» cuando de verdad ha cambiado la guía o la página.
const hoy = new Date().toISOString().slice(0, 10);
function ultimoCambio(fichero) {
  try {
    if (git('status', '--porcelain', '--', fichero)) return hoy;
    return git('log', '-1', '--format=%cs', '--', fichero) || hoy;
  } catch {
    return hoy;
  }
}

const version = (md.match(/Versión (D\d+(?:\.\d+)?)/) || [])[1] || '';
const titulo = ((md.match(/^# (.+)$/m) || [])[1] || 'Guía para crear con Claude').trim();
const recetas = (md.match(/^### Receta \d+\./gm) || []).length;

// La fecha de la versión sale de su línea («Versión D13, del 28 de noviembre de 2026»); si no se lee, la del commit.
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const dos = (n) => String(n).padStart(2, '0');
const f = md.match(/Versión D[\d.]+, del (\d{1,2}) de ([a-záéíóú]+) de (\d{4})/i);
const fechaVersion = f && MESES[f[2].toLowerCase()] ? `${f[3]}-${dos(MESES[f[2].toLowerCase()])}-${dos(f[1])}` : ultimoCambio('guia.md');
let fechaPrimera = '';
try { fechaPrimera = git('log', '--diff-filter=A', '--format=%cs', '--', 'guia.md').split('\n').filter(Boolean).pop() || ''; } catch { /* sin historial: se omite */ }

const tituloPagina = 'Guía para crear con Claude paso a paso · Claudexplica';
const descripcion = `Guía gratis en español para crear con Claude paso a paso: ${recetas} recetas para vídeos sin cámara, tienda online, voz y agentes, WhatsApp, redes y más.`;

// Anclas: «Parte D. …» → #parte-d; «Receta 12. …» → #receta-12; lo demás, su texto (con la parte delante dentro de cada parte).
const usados = new Map();
let parteActual = '';
function idDe(texto, nivel) {
  const limpio = texto.replace(/[*_`]/g, '');
  const receta = limpio.match(/^Receta (\d+)\b/i);
  if (receta) return 'receta-' + receta[1];
  const parte = limpio.match(/^Parte ([A-Z])\b/);
  if (parte) { parteActual = 'parte-' + parte[1].toLowerCase(); return parteActual; }
  if (nivel <= 2) parteActual = '';
  const base = limpio.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'seccion';
  return (nivel >= 3 && parteActual ? parteActual + '-' : '') + base;
}
function idUnico(base) {
  const n = (usados.get(base) || 0) + 1;
  usados.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
}
const partes = []; // [id, texto] de cada H2, para llms.txt
marked.use({
  gfm: true,
  renderer: {
    heading({ tokens, depth, text }) {
      const id = depth === 1 ? '' : idUnico(idDe(text, depth));
      if (depth === 2) partes.push([id, text.replace(/[*_`]/g, '')]);
      return `<h${depth}${id ? ` id="${id}"` : ''}>${this.parser.parseInline(tokens)}</h${depth}>\n`;
    }
  }
});
const crudo = marked.parse(md);

// Las menciones «receta 12», «recetas 1 y 2», «recetas 17 a 19» o «parte D» del texto enlazan a su ancla.
// Nunca dentro de un enlace, un encabezado o un bloque de código.
const ids = new Set(usados.keys());
function enlazar(html) {
  let dentro = 0;
  return html.split(/(<[^>]+>)/).map((t) => {
    if (t.startsWith('<')) {
      const m = t.match(/^<(\/?)([a-z0-9]+)/i);
      if (m && /^(a|h[1-6]|code|pre)$/i.test(m[2])) dentro = Math.max(0, dentro + (m[1] ? -1 : 1));
      return t;
    }
    if (dentro > 0 || !t.trim()) return t;
    return t
      .replace(/\b([Pp]artes?) ([A-L])(?![\wáéíóúñ])/g, (s, palabra, letra) => {
        const id = 'parte-' + letra.toLowerCase();
        return ids.has(id) ? `<a href="#${id}">${palabra} ${letra}</a>` : s;
      })
      .replace(/\b([Rr]ecetas?) (\d+(?:(?:, | y | a | o )\d+)*)/g, (s, palabra, numeros) => {
        if (/^\d+$/.test(numeros)) return ids.has('receta-' + numeros) ? `<a href="#receta-${numeros}">${palabra} ${numeros}</a>` : s;
        return palabra + ' ' + numeros.replace(/\d+/g, (n) => (ids.has('receta-' + n) ? `<a href="#receta-${n}">${n}</a>` : n));
      });
  }).join('');
}
const cuerpo = enlazar(crudo);

const org = {
  '@type': 'Organization',
  '@id': `${DOMINIO}/#org`,
  name: MARCA,
  alternateName: '@claudexplica',
  url: `${DOMINIO}/`,
  logo: `${DOMINIO}/logo.png`,
  description: FRASE_MARCA,
  sameAs: PERFILES
};
const datos = {
  '@context': 'https://schema.org',
  '@graph': [
    org,
    { '@type': 'WebSite', '@id': `${DOMINIO}/#website`, url: `${DOMINIO}/`, name: MARCA, inLanguage: 'es', publisher: { '@id': `${DOMINIO}/#org` } },
    {
      '@type': 'TechArticle',
      '@id': `${DOMINIO}/guia/#guia`,
      url: `${DOMINIO}/guia/`,
      mainEntityOfPage: `${DOMINIO}/guia/`,
      headline: titulo,
      description: descripcion,
      inLanguage: 'es',
      ...(version ? { version } : {}),
      ...(fechaPrimera ? { datePublished: fechaPrimera } : {}),
      dateModified: fechaVersion,
      image: `${DOMINIO}/og.png`,
      author: { '@id': `${DOMINIO}/#org` },
      publisher: { '@id': `${DOMINIO}/#org` },
      isPartOf: { '@id': `${DOMINIO}/#website` },
      encoding: { '@type': 'MediaObject', contentUrl: `${DOMINIO}/guia.md`, encodingFormat: 'text/markdown' }
    }
  ]
};
const jsonld = JSON.stringify(datos).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FFF4E6">
<title>${esc(tituloPagina)}</title>
<meta name="description" content="${esc(descripcion)}">
<link rel="canonical" href="${DOMINIO}/guia/">
<link rel="alternate" type="text/markdown" href="${DOMINIO}/guia.md">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${MARCA}">
<meta property="og:locale" content="es_ES">
<meta property="og:url" content="${DOMINIO}/guia/">
<meta property="og:title" content="Guía para crear con Claude, paso a paso">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:image" content="${DOMINIO}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="La mascota de Claudexplica, un enchufe naranja, y el texto «Crea con Claude, paso a paso»">
<meta property="article:modified_time" content="${fechaVersion}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/icono.png">
<link rel="preload" href="/fuentes/inter.woff2" as="font" type="font/woff2" crossorigin>
<script type="application/ld+json">${jsonld}</script>
<style>
  @font-face { font-family: "Inter"; src: url("/fuentes/inter.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }
  @font-face { font-family: "JetBrains Mono"; src: url("/fuentes/jetbrains-mono.woff2") format("woff2"); font-weight: 400; font-display: swap; }

  :root { --papel: #FFF4E6; --tinta: #15110D; --naranja: #E8590C; --verde: #0B7A43; --linea: #E9D8C2; --suave: #6B5E50; }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; scroll-padding-top: 16px; }
  body { margin: 0; background: var(--papel); color: var(--tinta);
         font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 17px; line-height: 1.55; }
  .cabecera { max-width: 720px; margin: 0 auto; padding: 24px 16px 0; display: flex; align-items: center; gap: 14px; }
  .cabecera img { width: 56px; height: auto; flex: none; }
  .marca { margin: 0; font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-size: 13px; letter-spacing: .06em;
           text-transform: uppercase; color: var(--naranja); }
  .boton { display: inline-flex; align-items: center; gap: 8px; margin-top: 6px; padding: 10px 16px; border-radius: 12px;
           background: var(--naranja); color: var(--tinta); font-weight: 800; text-decoration: none; }
  .boton:focus-visible { outline: 3px solid var(--tinta); outline-offset: 3px; }
  main { max-width: 720px; margin: 0 auto; padding: 8px 16px 48px; overflow-wrap: anywhere; }
  h1 { margin: 24px 0 8px; font-size: 34px; line-height: 1.1; font-weight: 850; letter-spacing: -.02em; text-wrap: balance; }
  h2 { margin: 48px 0 10px; padding-top: 20px; border-top: 2px solid var(--linea); font-size: 25px; line-height: 1.2; font-weight: 800; }
  h3 { margin: 30px 0 8px; font-size: 19px; line-height: 1.25; font-weight: 800; }
  p, li { text-wrap: pretty; }
  ul, ol { padding-left: 1.3em; }
  li { margin: 4px 0; }
  a { color: var(--tinta); text-decoration-color: var(--naranja); text-decoration-thickness: 2px; text-underline-offset: 3px; }
  code { font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-size: .88em; background: #fff;
         border: 1px solid var(--linea); border-radius: 6px; padding: 1px 5px; }
  pre { background: #fff; border: 1px solid var(--linea); border-radius: 12px; padding: 12px 14px; overflow-x: auto; }
  pre code { border: 0; padding: 0; }
  hr { border: 0; margin: 0; }
  table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
  th, td { border: 1px solid var(--linea); padding: 6px 10px; text-align: left; }
  .pie { max-width: 720px; margin: 0 auto; padding: 0 16px 32px; font-size: 14px; color: var(--suave); }
</style>
</head>
<body>
<header class="cabecera">
  <img src="/mascota.webp" width="360" height="337" alt="">
  <div>
    <p class="marca">@claudexplica${version ? ' · ' + version : ''}</p>
    <a class="boton" href="/">Abrir Claude con esta guía →</a>
  </div>
</header>
<main>
${cuerpo}
</main>
<footer class="pie">
  <p>${esc(FRASE_MARCA)}</p>
  <p>La misma guía, en texto: <a href="/guia.md">${DOMINIO.replace('https://', '')}/guia.md</a>. El canal: <a href="${PERFILES[0]}">Instagram</a>, <a href="${PERFILES[1]}">YouTube</a> y <a href="${PERFILES[2]}">TikTok</a>.</p>
</footer>
</body>
</html>
`;

mkdirSync(join(sitio, 'guia'), { recursive: true });
writeFileSync(join(sitio, 'guia', 'index.html'), html);

const urls = [
  ['/', ultimoCambio('index.html')],
  ['/guia/', ultimoCambio('guia.md')],
  ['/guia.md', ultimoCambio('guia.md')]
];
writeFileSync(join(sitio, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, fecha]) => `  <url><loc>${DOMINIO}${u}</loc><lastmod>${fecha}</lastmod></url>`).join('\n')}
</urlset>
`);

// Fuera de los buscadores: las versiones de prueba (v2, v3…), las pruebas de enlaces y las recetas sueltas antiguas.
const pruebas = readdirSync(sitio)
  .filter((n) => statSync(join(sitio, n)).isDirectory() && (/^v\d+$/.test(n) || n === 'pruebas' || n === 'recetas'))
  .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
writeFileSync(join(sitio, 'robots.txt'), `User-agent: *
${pruebas.map((n) => `Disallow: /${n}/`).join('\n')}

Sitemap: ${DOMINIO}/sitemap.xml
`);

// llms.txt (llmstxt.org): qué es el sitio y un enlace a cada parte de la guía. Su efecto no está demostrado;
// cuesta poco y dice lo mismo que la guía.
const fechaLarga = f ? `${f[1]} de ${f[2]} de ${f[3]}` : fechaVersion;
writeFileSync(join(sitio, 'llms.txt'), `# ${MARCA}

> ${descripcion}

${FRASE_MARCA}

- La guía completa, en texto: ${DOMINIO}/guia.md${version ? ` (versión ${version}, del ${fechaLarga})` : ''}
- La misma guía, en HTML: ${DOMINIO}/guia/
- La página que abre Claude con el mensaje ya escrito: ${DOMINIO}/

## Partes de la guía

${partes.map(([id, texto]) => `- [${texto}](${DOMINIO}/guia/#${id})`).join('\n')}
`);

console.log(`guia/index.html (${version}, ${recetas} recetas, ${ids.size} anclas), sitemap.xml, robots.txt y llms.txt escritos en ${sitio}`);
console.log(`Fuera de los buscadores: ${pruebas.join(', ')}`);
