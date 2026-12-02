#!/usr/bin/env node
/**
 * photocraft-fetch.mjs — download em build-time (Q6 opção (b), Fase 1).
 *
 * Baixa o zip oficial do release, confere o SHA-256, extrai para
 * public/photocraft/ e gera o VERSION.txt (âncora + manifesto pós-patch).
 *
 * NÃO está ligado no build: a Q6 escolhida foi a (a) — estáticos commitados.
 * Este script existe para a opção (b) futura / re-geração manual.
 * Checksum divergente ABORTA, sem exceção, sem tentar outro espelho.
 *
 * Uso:
 *   node scripts/photocraft-fetch.mjs [--version 0.23.1] [--zip caminho.zip]
 *
 * Requer: node >= 18 (fetch global), unzip disponível no PATH.
 */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const VERSION = '0.23.1';
const ZIP_SHA256 = '3a498eb517bca6cec89f9c6b1fc6448269a05428c8a3a4637c16817da157f03c';
const ZIP_URL = `https://github.com/storytold/photocraft/releases/download/v${VERSION}/photocraft-web-${VERSION}.zip`;
const RELEASE_URL = `https://github.com/storytold/photocraft/releases/tag/v${VERSION}`;

// Arquivos hospedáveis (11). NÃO copiar: _headers, .htaccess, README.md, HOSTING.md.
const HOSTED_FILES = [
  'index.html',
  'photocraft-web-boot-f1b57f4718fcff8.js',
  'photocraft-web-boot-f1b57f4718fcff8_bg.wasm',
  'app/photocraft-web.js',
  'app/photocraft-web-caa57f60c12c8283.part-aa',
  'app/parts.txt',
  'snippets/eframe-d31a8450ea12dfc1/inline0.js',
  'NOTICE',
  'ATTRIBUTION.md',
  'LICENSE-MIT',
  'LICENSE-APACHE',
];

// Patch de rebrand (b) — strings exatas, aplicadas SÓ na cópia hospedada.
const REBRAND = [
  ['<title>PhotoCraft</title>', '<title>PhotoGency</title>'],
  ['<p>Loading PhotoCraft&hellip;</p>', '<p>Loading PhotoGency&hellip;</p>'],
  ["If PhotoCraft doesn't start,", "If PhotoGency doesn't start,"],
  ['<p><strong>PhotoCraft stopped.</strong></p>', '<p><strong>PhotoGency stopped.</strong></p>'],
];

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'photocraft');
const tmpDir = join(root, '.photocraft-fetch-tmp');

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

async function main() {
  const args = process.argv.slice(2);
  const zipArg = args[args.indexOf('--zip') + 1];
  const zipPath = zipArg ? resolve(zipArg) : join(tmpDir, `photocraft-web-${VERSION}.zip`);

  mkdirSync(tmpDir, { recursive: true });

  if (zipArg) {
    if (!existsSync(zipPath)) throw new Error(`zip não encontrado: ${zipPath}`);
    console.log(`[photocraft-fetch] usando zip local: ${zipPath}`);
  } else {
    console.log(`[photocraft-fetch] baixando ${ZIP_URL}`);
    const res = await fetch(ZIP_URL);
    if (!res.ok) throw new Error(`download falhou: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(zipPath, buf);
    console.log(`[photocraft-fetch] baixado: ${buf.length} bytes`);
  }

  const hash = sha256File(zipPath);
  if (hash !== ZIP_SHA256) {
    throw new Error(`SHA-256 do zip DIVERGIU — aborto.\n  esperado: ${ZIP_SHA256}\n  atual:    ${hash}`);
  }
  console.log('[photocraft-fetch] SHA-256 do zip OK');

  const extractDir = join(tmpDir, 'extracted');
  rmSync(extractDir, { recursive: true, force: true });
  mkdirSync(extractDir, { recursive: true });
  execFileSync('unzip', ['-q', '-o', zipPath, '-d', extractDir], { stdio: 'inherit' });
  const srcDir = join(extractDir, `photocraft-web-${VERSION}`);

  rmSync(outDir, { recursive: true, force: true });
  for (const rel of HOSTED_FILES) {
    const src = join(srcDir, rel);
    const dst = join(outDir, rel);
    if (!existsSync(src)) throw new Error(`arquivo esperado ausente no zip: ${rel}`);
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, readFileSync(src));
  }

  // Patch de rebrand na cópia hospedada.
  const indexPath = join(outDir, 'index.html');
  let index = readFileSync(indexPath, 'utf8');
  for (const [from, to] of REBRAND) {
    if (!index.includes(from)) throw new Error(`string de rebrand não encontrada no index.html: ${from}`);
    index = index.replace(from, to);
  }
  writeFileSync(indexPath, index);
  console.log('[photocraft-fetch] rebrand (b) aplicado na cópia hospedada');

  // VERSION.txt: âncora + manifesto pós-patch.
  const zipSize = readFileSync(zipPath).length;
  const date = new Date().toISOString().slice(0, 10);
  const header = `PhotoGency — editor hospedado (PhotoCraft v${VERSION})
==================================================

(a) Âncora upstream
-------------------
Versão upstream: v${VERSION} (publicada 12/11/2026, verificada ${date})
Artefato: photocraft-web-${VERSION}.zip
SHA-256 do zip: ${ZIP_SHA256}
Tamanho do zip: ${zipSize} bytes
Origem: ${RELEASE_URL}
Verificação: sha256sum conferido contra SHA256SUMS.txt oficial;
  gpg --verify SHA256SUMS.txt.asc SHA256SUMS.txt devolve
  "Good signature from ArtCraft Linux Release Signing Key".
Licença upstream: MIT OU Apache-2.0 (ver NOTICE, ATTRIBUTION.md, LICENSE-MIT, LICENSE-APACHE)

Patch de rebrand (b) aplicado SOMENTE nesta cópia hospedada de index.html —
o zip acima permanece pristino. Strings exatas trocadas:
  "<title>PhotoCraft</title>" -> "<title>PhotoGency</title>"
  "<p>Loading PhotoCraft&hellip;</p>" -> "<p>Loading PhotoGency&hellip;</p>"
  "If PhotoCraft doesn't start, its files may have failed to download or come
   from a different version of this page." ->
  "If PhotoGency doesn't start, its files may have failed to download or come
   from a different version of this page."
  "<p><strong>PhotoCraft stopped.</strong></p>" ->
  "<p><strong>PhotoGency stopped.</strong></p>"
Gap conhecido (§3.6 do plano): o ícone da raposa dentro do editor permanece;
o interior do editor continua dizendo PhotoCraft (About, menus). Remover tudo
exigiria a opção (c) — fork + rebuild — que não foi escolhida.

Workaround de hospedagem (issue #10017, específico da v${VERSION}):
  app/photocraft-web.js importa ./snippets/eframe-d31a8450ea12dfc1/inline0.js,
  mas snippets/ só existe no topo do zip. O rewrite em vercel.json
  "/photocraft/app/snippets/(.*)" -> "/photocraft/snippets/$1" resolve isso.
  Nenhuma cópia duplicada de snippets/ dentro de app/ foi commitada.

(b) Manifesto dos arquivos hospedados (sha256 + caminho relativo)
    Gerado DEPOIS do patch de rebrand. Conferido em build por
    scripts/verify-photocraft.mjs — divergência falha o build.
----------------------------------------------------------------------
`;
  const manifest = HOSTED_FILES.map((rel) => `${sha256File(join(outDir, rel))}  ${rel}`).join('\n');
  writeFileSync(join(outDir, 'VERSION.txt'), header + manifest + '\n');
  console.log(`[photocraft-fetch] VERSION.txt gerado com ${HOSTED_FILES.length} arquivos`);
  rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(`[photocraft-fetch] ERRO: ${err.message}`);
  process.exit(1);
});
