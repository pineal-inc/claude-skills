"""Read static heading text without a browser. No code execution or network access."""
from html.parser import HTMLParser
import json
from pathlib import Path
import sys

VOID = set('area base br col embed hr img input link meta param source track wbr'.split())


class Headings(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.page = None
        self.pages = set()
        self.chapters = {}
        self.empty_ends = set()
        self.rows = []
        self.active = None

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            return
        attr = dict(attrs)
        classes = (attr.get('class') or '').split()
        parent = self.stack[-1] if self.stack else ('', [], False, None)
        hidden = (parent[2] or 'hidden' in attr or attr.get('aria-hidden') == 'true'
                  or tag in ('pre', 'code', 'script', 'style', 'rt', 'template')
                  or 'lead' in classes or 's-lead' in classes
                  or any(c.endswith('-legend') for c in classes)
                  or (tag == 'span' and any(c == 'no' or c.endswith('-no') for c in classes)))
        self.stack.append((tag, classes, hidden, self.page))
        if hidden:
            return
        if 'slide' in classes and 'deck' in parent[1]:
            self.page = len(self.pages) + 1
            self.pages.add(self.page)
            if attr.get('data-chapter'):
                self.chapters[self.page] = attr['data-chapter']
            if 'end' in classes:
                self.empty_ends.add(self.page)
        if self.active:
            return
        heading = (tag in ('h1', 'h2', 'h3', 'h4', 'th') or attr.get('role') == 'heading'
                   or 'data-heading' in attr or 'title' in classes
                   or any(c.endswith('-title') for c in classes)
                   or (tag in ('div', 'span') and any(c.endswith('-label') for c in classes))
                   or ('nm' in classes and any('agenda-item' in a[1] for a in self.stack[:-1]))
                   or (any(c == 'jp' or c.endswith('-ja') for c in classes)
                       and any('agenda-panel' in a[1] for a in self.stack[:-1])))
        if heading:
            self.active = (len(self.stack), dict(page=self.page, kind=tag), [])

    def handle_data(self, data):
        if self.page and data.strip():
            self.empty_ends.discard(self.page)
        if not self.active or self.stack[-1][2]:
            return
        depth, _, parts = self.active
        parts.append((data, any(item[0] == 'a' for item in self.stack[depth:]), len(self.stack) == depth))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        end = next((i for i in range(len(self.stack)-1, -1, -1) if self.stack[i][0] == tag), None)
        if end is None:
            return
        if self.active and self.active[0] > end:
            depth, row, parts = self.active
            classes = self.stack[depth-1][1]
            label = row['kind'] == 'div' and any(c.endswith('-label') for c in classes)
            skip_links = label and any(direct and s.strip() for s, _, direct in parts)
            row['text'] = ' '.join(''.join(s for s, link, _ in parts if not (link and skip_links)).split())
            if row['text']:
                self.rows.append(row)
            self.active = None
        self.page = self.stack[end][3]
        del self.stack[end:]


if __name__ == '__main__':
    parser = Headings()
    parser.feed(Path(sys.argv[1]).read_text(encoding='utf-8'))
    parser.close()
    rows = [r for r in parser.rows if not parser.pages or r['page'] is not None]
    for page, chapter in parser.chapters.items():
        if not any(r['page'] == page and r['text'] == chapter for r in rows):
            rows.append(dict(page=page, kind='chapter', text=chapter))
    if parser.pages:
        rows.sort(key=lambda r: r['page'])
    missing = sorted((parser.pages - parser.empty_ends).difference(r['page'] for r in rows))
    print(json.dumps(dict(rows=rows, missing=missing)))
