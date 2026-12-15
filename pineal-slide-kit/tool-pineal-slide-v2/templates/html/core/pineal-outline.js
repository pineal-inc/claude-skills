/* pineal-outline.js
 * 教科書型の部品（矢羽、目次、章の扉、ページ番号）を、スライドに書いた属性から組み立てる。
 * 章の並びとページ番号を手で書き写さないための道具で、属性のない資料では何もしない。
 *
 * 書く属性
 *   data-chapter="章名"   章の始まり。章の扉（class="slide section chap"）か、扉を置かない資料ではその章の最初の本文ページに付ける
 *   data-nav="短い名前"    本文ページ。矢羽と目次に出す名前を書く
 *   data-outline          組み立て先。<nav class="cnav md" data-outline> は章の矢羽、<div class="toc-rows" data-outline> は目次になる
 *   data-pageno           そのスライドのページ番号が入る
 *   data-pageref="id"     その id を持つスライドのページ番号が入る
 *
 * 縮小画像は assets/thumbs/<HTMLファイル名>-NN.jpg を読む。npm run check が作る。
 * 読み込みは </body> の直前、pineal-viewer.js の前に置く。
 */
(function () {
  'use strict';

  var deck = document.querySelector('.deck');
  if (!deck) return;
  var slides = Array.prototype.slice.call(deck.querySelectorAll(':scope > .slide'));

  // ---- 章と本文ページの並びを読む
  var chapters = [];
  var pages = [];
  var current = null;
  slides.forEach(function (slide, i) {
    if (slide.hasAttribute('data-chapter')) {
      current = {
        name: slide.getAttribute('data-chapter'),
        no: chapters.length + 1,
        door: slide.classList.contains('chap') ? slide : null,
        pages: []
      };
      chapters.push(current);
    }
    if (slide.hasAttribute('data-nav')) {
      var title = slide.querySelector('.title');
      var page = {
        slide: slide,
        n: i + 1,
        nav: slide.getAttribute('data-nav'),
        title: title ? title.textContent.replace(/\s+/g, ' ').trim() : slide.getAttribute('data-nav'),
        chapter: current
      };
      pages.push(page);
      if (current) current.pages.push(page);
    }
  });

  // ---- ページ番号とページ参照（属性だけの資料でも働く）
  slides.forEach(function (slide, i) {
    slide.querySelectorAll('[data-pageno]').forEach(function (e) { e.textContent = String(i + 1); });
  });
  deck.querySelectorAll('[data-pageref]').forEach(function (e) {
    var target = document.getElementById(e.getAttribute('data-pageref'));
    var slide = target && target.closest('.deck > .slide');
    var at = slides.indexOf(slide);
    if (at >= 0) e.textContent = String(at + 1);
  });

  if (!pages.length) return;
  var flat = chapters.length === 0;

  var file = decodeURIComponent(location.pathname.split('/').pop() || '');
  var base = file.replace(/\.html?$/, '') || 'index';
  function thumb(page) {
    var img = document.createElement('img');
    img.src = 'assets/thumbs/' + base + '-' + String(page.n).padStart(2, '0') + '.jpg';
    img.alt = '';
    return img;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---- 矢羽。章がある資料は章を並べ、現在の章の中にページを出す。章がない資料はページを並べる
  function fillChevrons(nav, onChapter, onPage) {
    nav.textContent = '';
    nav.setAttribute('aria-label', flat ? 'ページの並びと現在位置' : '章の並びと現在位置');
    if (flat) {
      pages.forEach(function (p, i) {
        var cv = el('span', 'cv' + (p === onPage ? ' on' : ''));
        cv.appendChild(el('b', '', String(i + 1)));
        cv.appendChild(document.createTextNode(p.nav));
        nav.appendChild(cv);
      });
      return;
    }
    // 章の数で幅を切り替える（CSS の .cnav.n6 と .cnav.n7）
    nav.classList.add('n' + chapters.length);
    chapters.forEach(function (c) {
      var on = c === onChapter;
      var cv = el('span', 'cv' + (on ? ' on' : ''));
      cv.appendChild(el('b', '', String(c.no)));
      cv.appendChild(document.createTextNode(c.name));
      if (on && onPage && c.pages.length) {
        var pgs = el('span', 'pgs');
        c.pages.forEach(function (p) { pgs.appendChild(el('i', p === onPage ? 'on' : '', p.nav)); });
        cv.appendChild(pgs);
      }
      nav.appendChild(cv);
    });
  }

  // 本文ページ: 見出しの先頭に矢羽を入れる
  pages.forEach(function (p) {
    var head = p.slide.querySelector('.slide-head');
    if (!head || head.querySelector('.cnav')) return;
    var nav = el('nav', 'cnav');
    fillChevrons(nav, p.chapter, p);
    head.insertBefore(nav, head.firstChild);
  });

  // 章の扉: 中身をすべて組み立てる
  chapters.forEach(function (c) {
    if (!c.door) return;
    c.door.textContent = '';
    var nav = el('nav', 'cnav lg');
    fillChevrons(nav, c, null);
    c.door.appendChild(nav);
    var head = el('div', 'chap-head');
    head.appendChild(el('div', 'sec-en', 'CHAPTER ' + c.no));
    head.appendChild(el('h2', 'sec-title', c.name));
    c.door.appendChild(head);
    var list = el('div', 'chap-pages n' + c.pages.length);
    c.pages.forEach(function (p) {
      var cp = el('div', 'cp');
      cp.appendChild(thumb(p));
      var cap = el('div', 'cap');
      cap.appendChild(el('span', 'n', String(p.n)));
      cap.appendChild(el('span', 't', p.title));
      cp.appendChild(cap);
      list.appendChild(cp);
    });
    c.door.appendChild(list);
    c.door.appendChild(el('div', 'sec-no', String(c.no)));
  });

  // 表紙の矢羽と目次
  function tocPage(p) {
    var tp = el('div', 'tp');
    tp.appendChild(thumb(p));
    tp.appendChild(el('span', 'n', String(p.n)));
    tp.appendChild(el('span', 't', p.nav));
    return tp;
  }
  deck.querySelectorAll('[data-outline]').forEach(function (box) {
    if (box.classList.contains('cnav')) {
      fillChevrons(box, null, null);
      return;
    }
    box.textContent = '';
    if (flat) {
      box.classList.remove('toc-rows');
      box.classList.add('toc-grid');
      pages.forEach(function (p) { box.appendChild(tocPage(p)); });
      return;
    }
    // n は章の数、m は1章のページ数の最大。CSS が行の高さと縮小画像の幅を切り替える
    box.classList.add('n' + chapters.length);
    box.classList.add('m' + Math.max.apply(null, chapters.map(function (c) { return c.pages.length; })));
    chapters.forEach(function (c) {
      var row = el('div', 'toc-row');
      var ch = el('div', 'toc-ch');
      ch.appendChild(el('span', 'no', '第' + c.no + '章'));
      ch.appendChild(el('span', 'nm', c.name));
      row.appendChild(ch);
      var list = el('div', 'toc-pages');
      c.pages.forEach(function (p) { list.appendChild(tocPage(p)); });
      row.appendChild(list);
      box.appendChild(row);
    });
  });
})();
