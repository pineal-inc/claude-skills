"""Extract heading candidates from Office XML without executing macros or opening links."""
import json
import posixpath
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

NS = {
    'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
    'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
}


def word(doc):
    styles = {'Title', 'Subtitle', '表題'}
    if 'word/styles.xml' in doc.namelist():
        for style in ET.fromstring(doc.read('word/styles.xml')).findall('w:style', NS):
            name = style.find('w:name', NS)
            if name is not None and re.fullmatch(r'(?:heading|見出し)\s*[1-9]|title|表題', name.get('{%s}val'%NS['w'], ''), re.I):
                styles.add(style.get('{%s}styleId'%NS['w']))
    for i, p in enumerate(ET.fromstring(doc.read('word/document.xml')).iterfind('.//w:p', NS), 1):
        style = p.find('w:pPr/w:pStyle', NS)
        key = style.get('{%s}val'%NS['w'], '') if style is not None else ''
        level = p.find('w:pPr/w:outlineLvl', NS)
        if (key in styles or re.fullmatch(r'(?:heading|見出し)\s*[1-9]', key, re.I)
                or (level is not None and level.get('{%s}val'%NS['w']) in tuple('012345678'))):
            text = ''.join(t.text or '' for t in p.iterfind('.//w:t', NS)).strip()
            if text:
                yield dict(kind=f'段落{i}', text=text)


def powerpoint(doc, missing):
    # sldIdLst is presentation order, which can differ from the slide filenames.
    rels = ET.fromstring(doc.read('ppt/_rels/presentation.xml.rels'))
    paths = {e.get('Id'): e.get('Target') for e in rels if e.get('TargetMode') != 'External'}
    ids = ET.fromstring(doc.read('ppt/presentation.xml')).findall('p:sldIdLst/p:sldId', NS)
    for i, ref in enumerate(ids, 1):
        target = paths[ref.attrib['{%s}id' % NS['r']]]
        root = ET.fromstring(doc.read(posixpath.normpath(posixpath.join('ppt', target)).lstrip('/')))
        found = False
        for sp in root.iterfind('.//p:sp', NS):
            ph = sp.find('p:nvSpPr/p:nvPr/p:ph', NS)
            if ph is None or ph.get('type') not in ('title', 'ctrTitle'):
                continue
            text = ''.join(t.text or '' for t in sp.iterfind('.//a:t', NS)).strip()
            if text:
                found = True
                yield dict(page=i, kind='title', text=text)
        if not found:
            missing.append(i)


if __name__ == '__main__':
    file = Path(sys.argv[1])
    missing = []
    with ZipFile(file) as doc:
        rows = list(word(doc) if file.suffix.lower() == '.docx' else powerpoint(doc, missing))
    print(json.dumps(dict(rows=rows, missing=missing)))
