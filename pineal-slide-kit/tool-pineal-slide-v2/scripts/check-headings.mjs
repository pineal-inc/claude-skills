#!/usr/bin/env node
// Read-only review of existing sources. Do not execute a document's JavaScript.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { readHeadings, reviewHeadings, reportHeadings } from '../templates/html/scripts/heading-check.mjs';

const args = process.argv.slice(2);
const files = args.filter(x => !x.startsWith('--'));
if (args.includes('--help') || !files.length || args.some(x => x.startsWith('--') && !['--json','--strict'].includes(x))) {
  console.error('node scripts/check-headings.mjs [--json] [--strict] <file.{html,md,pptx,docx}> ...');
  process.exit(args.includes('--help') ? 0 : 2);
}

function markdown(text) {
  const rows = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let fence = null, comment = false;
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  for (let i = end+1; i < lines.length; i++) {
    let line = lines[i];
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    const block = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (block) {
      fence = new RegExp('^ {0,3}'+block[1][0]+'{'+block[1].length+',}\\s*$');
      continue;
    }
    if (comment) {
      if (line.includes('-->')) comment = false;
      continue;
    }
    line = line.replace(/<!--.*?-->/g, '');
    if (line.includes('<!--')) comment = true;
    const atx = line.match(/^ {0,3}#{1,6}\s+(.+?)\s*$/);
    const setext = /^ {0,3}[^#>\s*-]/.test(line) && /^ {0,3}(?:=+|-+)\s*$/.test(lines[i+1] || '');
    if (!atx && !setext) continue;
    const title = (atx ? atx[1] : line).replace(/\s+#+\s*$/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>|[*_`]/g, '').trim();
    if (title) rows.push({line:i+1,kind:'markdown',text:title});
  }
  return {rows};
}

function extractPython(script, file) {
  const helper = fileURLToPath(new URL(script, import.meta.url));
  return JSON.parse(execFileSync('python3',[helper,file],{encoding:'utf8',maxBuffer:16*1024*1024}));
}

let browser, staticOnly = false;
async function extract(file) {
  const ext = path.extname(file).toLowerCase();
  if (['.docx','.pptx'].includes(ext)) {
    return extractPython('extract-office-headings.py', file);
  }
  const text = fs.readFileSync(file, 'utf8');
  if (['.md','.markdown'].includes(ext)) return markdown(text);
  if (!['.html','.htm'].includes(ext)) throw new Error('対象外の形式。編集元の HTML、Markdown、PPTX、DOCX を指定してください。');
  if (!browser && !staticOnly) {
    try {
      const { chromium } = createRequire(new URL('../templates/html/package.json', import.meta.url))('playwright');
      browser = await chromium.launch();
    } catch {
      staticOnly = true;
      console.warn('ブラウザが使えないので Python で静的 HTML の見出しを抽出します。');
    }
  }
  if (staticOnly) return extractPython('extract-html-headings.py', file);
  const page = await browser.newPage({offline:true});
  try {
    await page.route('**/*', route => route.abort());
    return await page.evaluate(readHeadings,text);
  } finally { await page.close(); }
}

const results = [];
try {
  for (const file of files) {
    try {
      const data = await extract(file);
      const result = reviewHeadings(data);
      results.push({file, ...result, rows:data.rows});
      if (!args.includes('--json')) {
        console.log(file+'  見出し '+result.checked+' 件  要確認 '+result.warnings.length+' 件');
        reportHeadings(file, result);
      }
      if (args.includes('--strict') && (result.warnings.length || result.missing.length || !result.checked)) {
        process.exitCode ||= 1;
      }
    } catch (error) {
      process.exitCode = 2;
      results.push({file,error:error.message});
      console.error(file+' '+error.message);
    }
  }
} finally { await browser?.close(); }
if (args.includes('--json')) console.log(JSON.stringify(results, null, 2));
