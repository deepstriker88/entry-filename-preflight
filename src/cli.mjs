#!/usr/bin/env node
import { stdin, stdout, stderr } from 'node:process';

const maxBytes = 64 * 1024;
import { findCollisions } from './core.mjs';

async function readConfig() {
  const chunks = [];
  let size = 0;
  for await (const chunk of stdin) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Input exceeds 64 KiB.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new Error('Provide a UTF-8 JSON object on standard input.');
  }
}


try {
  const args = process.argv.slice(2);
  if ((args.length && !(args.length === 1 && args[0] === '--portable')) || stdin.isTTY) {
    throw new Error('Usage: entry-filename-preflight [--portable] < config.json');
  }
  const collisions = findCollisions(await readConfig(), args.length === 1);
  stdout.write(JSON.stringify({ collisions }) + '\n');
  process.exitCode = collisions.length ? 1 : 0;
} catch (error) {
  stderr.write(error.message + '\n');
  process.exitCode = 2;
}
