// Shared with standalone decks. These are prompts for review, not editorial verdicts.
// Keep this file free of runtime dependencies. The policies live in document-tone-rules-headings.md.
// Skip ordinals, unit prices and ranges. A named standard may still need a human to confirm provenance.
const count = /(?<![第\d一二三四五六七八九十百千万~〜])(?:\d+|[一二三四五六七八九十百千万]+)(?:職種|つ|件|人(?!称)|名(?!称)|社(?!会)|部門|項目|ステップ|段階|種類|点|個|事例|パターン|工程|ページ(?!に)|拠点|箇所|か所|本(?!番|社|人|文|体|部|質|来|格|日|年|製品|化)|枚|選|施策|テーマ|案|チーム|回)(?!目|あたり|当たり|につき|ごと|以上|以下|未満|以内|ずつ)/u;
const date = /(?:19|20)\d{2}(?:年|[./-]\d{1,2}(?:[./-]\d{1,2})?)|(?:^|[^\d])(?:0?[1-9]|1[0-2])月(?!間)|(?:^|[^\d./])(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])(?![\d/])|(?:^|[^a-z])FY\d{2,4}\b/iu;
const period = /\d+(?:か月|カ月|ヶ月|ヵ月|週間|年間|日間)|\d+\s*[〜~～]\s*\d+(?:月|年|日)/u;
const state = /(?:募集中|公開中|対応中|進行中|作成中|実施中|検討中|準備中|対応済み?|完了済み?|未対応|時点の|^現在の|^最新版の|^新体制の)/u;

export function inspectHeading(text) {
  const s = text.normalize('NFKC').replace(/\s+/gu, '').replace(/[。!！?？]+$/u, '');
  const flags = [];
  if (date.test(s)) flags.push('R1 日付');
  if (period.test(s)) flags.push('R1 期間');
  if (state.test(s)) flags.push('R1 状態');
  if (count.test(s.replace(/一人ひとり|一人一人|一社一社/g, ' '))) flags.push('R1/R3 件数');
  if (/(?:ます|ましょう|てください|でください|しよう|みよう)$/u.test(s)) flags.push('R2 呼びかけ');
  return flags;
}

// Runs in the browser. Passing source uses an inert document, never the file's scripts.
export function readHeadings(source) {
  const root = typeof source === 'string'
    ? new DOMParser().parseFromString(source, 'text/html') : document;
  const slides = [...root.querySelectorAll('.deck > .slide')];
  const scope = slides.length ? slides : [root];
  const selector = [
    'h1,h2,h3,h4,th,[role="heading"],[data-heading]', '.title,[class$="-title"]',
    '.agenda-item .nm,.agenda-panel .jp,.agenda-panel [class$="-ja"]',
    'div[class$="-label"],span[class$="-label"]',
  ].join(',');
  const rows = [], missing = [];
  scope.forEach((slide, i) => {
    const page = slides.length ? i+1 : null;
    let found = false;
    const chapter = slide.getAttribute?.('data-chapter');
    for (const el of slide.querySelectorAll(selector)) {
      if (el.closest('[hidden], [aria-hidden="true"], template, pre, code, .lead, .s-lead')) continue;
      if (el.parentElement?.closest(selector)) continue;
      const copy = el.cloneNode(true);
      copy.querySelectorAll('script,style,rt,span.no,span[class$="-no"],[class$="-legend"],[aria-hidden="true"],[hidden]').forEach(n => n.remove());
      if (el.matches('div[class$="-label"]') && [...el.childNodes].some(n => n.nodeType===3 && n.textContent.trim())) {
        copy.querySelectorAll('a').forEach(a => a.remove());
      }
      const text = copy.textContent.replace(/\s+/gu, ' ').trim();
      if (!text) continue;
      rows.push({ page, kind: el.tagName.toLowerCase(), text });
      found = true;
    }
    if (chapter && !rows.some(r => r.page === page && r.text === chapter)) {
      rows.push({page,kind:'chapter',text:chapter});
      found = true;
    }
    if (!found && page && (slide.textContent.trim() || !slide.classList.contains('end'))) missing.push(page);
  });
  return { rows, missing };
}

export function reviewHeadings({rows, missing = []}) {
  const warnings = [];
  for (const row of rows) {
    const flags = inspectHeading(row.text);
    if (flags.length) warnings.push({...row, flags});
  }
  return {checked: rows.length, missing, warnings};
}

export function reportHeadings(file, result) {
  for (const row of result.warnings) {
    const loc = row.page ? 'p.' + row.page : row.line ? 'L' + row.line : row.kind;
    console.warn('[見出し・要確認] ' + file + ' ' + loc + ' ' + row.flags.join('、') + '「' + row.text + '」');
  }
  if (result.missing.length || !result.checked) {
    console.warn('[見出し・抽出なし] ' + file + ' ' + (result.missing.join(', ') || '全体') + ' 目視で確認');
  }
}
