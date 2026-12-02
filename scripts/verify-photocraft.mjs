#!/usr/bin/env node
/**
 * verify-photocraft.mjs — re-checagem dos arquivos commitados (B6, §3 passo 1b).
 *
 * Recalcula o SHA-256 de cada arquivo listado no manifesto de
 * public/photocraft/VERSION.txt e confere contra o manifesto.
 * Divergência FALHA o build (exit 1). Rodado dentro do comando de build
 * (vercel.json buildCommand e script "build" do package.json).
 *
 * O manifesto é gerado DEPOIS do patch de rebrand (§3.6 b), então o
 * index.html patchado é o esperado — não o do zip pristino.
 */
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'public', 'photocraft');
const versionFile = join(dir, 'VERSION.txt');

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function fail(msg) {
  console.error(`[verify-photocraft] ERRO: ${msg}`);
  process.exit(1);
}

if (!existsSync(versionFile)) fail(`VERSION.txt não encontrado em ${versionFile}`);

const lines = readFileSync(versionFile, 'utf8').split('\n');
// Manifesto: linhas "<sha256>  <caminho relativo>" após o separador de traços.
const sepIdx = lines.findIndex((l) => /^-{10,}$/.test(l.trim()));
if (sepIdx === -1) fail('VERSION.txt sem seção de manifesto (separador de traços não encontrado)');

const entries = [];
for (const line of lines.slice(sepIdx + 1)) {
  const m = line.match(/^([0-9a-f]{64})\s+(\S+)\s*$/);
  if (m) entries.push({ hash: m[1], rel: m[2] });
}
if (entries.length === 0) fail('VERSION.txt sem nenhuma entrada de manifesto');

let errors = 0;
for (const { hash, rel } of entries) {
  const file = join(dir, rel);
  if (!existsSync(file)) {
    console.error(`[verify-photocraft] FALTANDO: ${rel}`);
    errors++;
    continue;
  }
  const actual = sha256(file);
  if (actual !== hash) {
    console.error(`[verify-photocraft] DIVERGENTE: ${rel}\n  esperado: ${hash}\n  atual:    ${actual}`);
    errors++;
  }
}

if (errors > 0) {
  fail(`${errors} problema(s) no manifesto — build abortado. Regenere VERSION.txt a partir da cópia hospedada ou restaure os arquivos.`);
}

console.log(`[verify-photocraft] OK: ${entries.length} arquivos conferidos contra o manifesto.`);
