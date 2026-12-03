#!/usr/bin/env node
/**
 * photogency-manifest.mjs — gera public/photocraft/VERSION.txt do build do fork.
 *
 * Uso:
 *   node scripts/photogency-manifest.mjs --commit <hash-do-fork> --zip <caminho-do-zip-do-build>
 *
 * O que faz:
 *   1. Lista todos os arquivos sob public/photocraft/ (exceto o próprio
 *      VERSION.txt), ordenados, e calcula o SHA-256 de cada um.
 *   2. Escreve VERSION.txt com o cabeçalho de procedência do fork (repo,
 *      branch, commit, zip do build com sha256 + tamanho, Trunk) + a seção
 *      de manifesto no formato que scripts/verify-photocraft.mjs lê
 *      (linhas "<sha256>  <caminho relativo>" após o separador de traços).
 *
 * Regra: o manifesto é gerado A PARTIR dos arquivos hospedados — nunca o
 * contrário. Rode-o logo depois de copiar os estáticos do build para
 * public/photocraft/ e antes do commit. Se verify-photocraft.mjs falhar
 * depois, regenere (ou restaure os arquivos); nunca edite os hashes à mão.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'public', 'photocraft');
const versionFile = join(dir, 'VERSION.txt');

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function fail(msg) {
  console.error(`[photogency-manifest] ERRO: ${msg}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const getArg = (name) => {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : null;
};
const commit = getArg('--commit');
const zipPath = getArg('--zip');
if (!commit) fail('falta --commit <hash-do-fork> (ex.: o HEAD da branch photogency-v0.23.1)');
if (!zipPath || !existsSync(zipPath)) fail(`falta --zip <caminho-do-zip-do-build> (não encontrado: ${zipPath})`);

if (!existsSync(dir)) fail(`public/photocraft/ não encontrado em ${dir}`);

const zipHash = sha256(zipPath);
const zipSize = statSync(zipPath).size;
const today = new Date().toISOString().slice(0, 10);

// Lista recursiva dos arquivos hospedados, exceto VERSION.txt.
function listFiles(d) {
  const out = [];
  for (const entry of readdirSync(d).sort()) {
    const full = join(d, entry);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (entry !== 'VERSION.txt' || d !== dir) out.push(full);
  }
  return out;
}
const files = listFiles(dir).filter((f) => f !== versionFile);
if (files.length === 0) fail('nenhum arquivo em public/photocraft/ — copie os estáticos do build antes de rodar.');
const rel = (f) => relative(dir, f).split(sep).join('/');

const header = `PhotoGency — editor hospedado (fork do PhotoCraft v0.23.1)
==================================================

(a) Âncora upstream + fork
--------------------------
Versão upstream: v0.23.1 (tag 45066c4, publicada 12/11/2026)
Fork: https://github.com/oficialtechify-stack/photocraft
Branch do fork: photogency-v0.23.1
Commit do fork: ${commit}
Build: Trunk 0.21.14 (release), gerado ${today}
Link: LTO=thin via CARGO_PROFILE_WASM_RELEASE_LTO=thin (o perfil do repo é
  lto=fat; o link fat do binário final passa de 5,6 GB e morre por OOM na VM
  de 6 GB — mesmo código, só a otimização muda; primeira carga 14.418.020 bytes).
Artefato: ${relative(root, zipPath)}
SHA-256 do zip: ${zipHash}
Tamanho do zip: ${zipSize} bytes
Origem do código: fork acima (não o release oficial — o fork já nasce
  com a tela inicial do print velho, o rebrand PhotoGency e a ponte
  postMessage para o AgencyOS; não há patch de rebrand aplicado depois).
Licença upstream: MIT OU Apache-2.0 (ver NOTICE, ATTRIBUTION.md, LICENSE-MIT, LICENSE-APACHE)

Workaround de hospedagem (issue #10017, específico da v0.23.1):
  app/photocraft-web.js importa ./snippets/eframe-d31a8450ea12dfc1/inline0.js,
  mas snippets/ só existe no topo do zip. O rewrite em vercel.json
  "/photocraft/app/snippets/(.*)" -> "/photocraft/snippets/$1" resolve isso.
  Nenhuma cópia duplicada de snippets/ dentro de app/ foi commitada.

(b) Manifesto dos arquivos hospedados (sha256 + caminho relativo)
    Gerado A PARTIR dos arquivos hospedados por scripts/photogency-manifest.mjs.
    Conferido em build por scripts/verify-photocraft.mjs — divergência falha o build.
----------------------------------------------------------------------
`;

const manifest = files
  .map((f) => `${sha256(f)}  ${rel(f)}`)
  .join('\n');

writeFileSync(versionFile, `${header}${manifest}\n`);
console.log(`[photogency-manifest] OK: VERSION.txt gerado com ${files.length} arquivos (commit ${commit.slice(0, 7)}, zip ${zipHash.slice(0, 12)}…).`);
