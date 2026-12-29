/* 云端送水 · 界面 */
(function () {
  'use strict';
  var E = window.Engine, A = window.Art, app = document.getElementById('app'), dlg = document.getElementById('dlg'), toastEl = document.getElementById('toast');

  /* ---------- 存储：不可用时退回内存 ---------- */
  var mem = {}, store = {
    get: function (k) { try { var v = localStorage.getItem('yunduan.' + k); return v === null ? (k in mem ? mem[k] : null) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : null; } },
    set: function (k, v) { mem[k] = v; try { localStorage.setItem('yunduan.' + k, JSON.stringify(v)); } catch (e) { /* 仅存内存 */ } },
    del: function (k) { delete mem[k]; try { localStorage.removeItem('yunduan.' + k); } catch (e) { /* 仅存内存 */ } }
  };

  var g = null, sel = null, mode = store.get('mode'), lockUntil = 0, focus = null, newBest = false, at = null, byKey = false;
  // at：结算回看的轮次，null 为终局；byKey：最近一次操作来自键盘
  var view = 'home', leaving = false, invite = null, usedHash = '', fromLog = false;
  // view：当前页面；invite：链接带来的同题挑战 {m, seed, t}；fromLog：结算页是从战绩打开的
  if (!E.MODES[mode]) mode = 'base';
  // sel: {src, id, legal:{格:[朝向]}, c, k, backup}；backup 为改放前的本轮放置

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function randomSeed() { return String(Math.floor(Math.random() * 900000) + 100000); }
  var tt;
  function toast(m) { toastEl.textContent = m; toastEl.className = 'on'; clearTimeout(tt); tt = setTimeout(function () { toastEl.className = ''; }, 2600); }
  function save() { store.set('game', g); }
  function show(cls, html) { app.className = cls; app.innerHTML = html; }
  function screen(cls, html) { show(cls, html); window.scrollTo(0, 0); }

  function ask(title, text, buttons) {
    dlg.innerHTML = '<h2 id="dlg-t">' + title + '</h2><p>' + text + '</p><div class="col">' + buttons.map(function (b, i) {
      return '<button data-i="' + i + '" class="' + (b.cls || '') + '">' + b.t + '</button>';
    }).join('') + '</div>';
    dlg.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      dlg.close();
      if (buttons[b.dataset.i].f) buttons[b.dataset.i].f();
    };
    if (!dlg.open) dlg.showModal();
  }

  /* ---------- 返回键：首页在底层，其余页面占一条历史记录 ---------- */
  function inside() { return !!(history.state && history.state.inside); }
  function nav(v) {
    view = v;
    if (leaving) return; // 等 popstate 到了再校正
    try {
      if (v === 'home') { if (inside()) { leaving = true; history.back(); } }
      else if (!inside()) history.pushState({ inside: 1 }, '');
    } catch (e) { leaving = false; }
  }
  function onPop() {
    if (takeLink()) { leaving = false; if (dlg.open) dlg.close(); return home(); }
    if (leaving) { leaving = false; if (view !== 'home') nav(view); return; }
    if (view === 'home') return;
    if (dlg.open) { dlg.close(); return nav(view); }
    if (view === 'play') { nav(view); return quit(); }
    if (view === 'detail') return ACT.back();
    if (view === 'result' && fromLog) return records();
    home();
  }

  /* ---------- 同题挑战链接：#模式/得分/种子，只在本地解析 ---------- */
  function takeLink() {
    var h = location.hash, m = /^#(base|river|lake)\/(-?\d{1,3})\/(.+)$/.exec(h), seed;
    if (!m || h === usedHash) return false;
    usedHash = h;
    try { seed = decodeURIComponent(m[3]).trim().slice(0, 20); } catch (e) { return false; }
    if (!seed) return false;
    invite = { m: m[1], seed: seed, t: +m[2] };
    mode = m[1]; store.set('mode', mode);
    try { history.replaceState(null, '', location.href.split('#')[0]); usedHash = ''; } catch (e) { /* 保留地址，靠 usedHash 防重复 */ }
    return true;
  }
  function share() {
    var t = E.score(g.grid, g.mode).total, text = '云端送水' + E.MODES[g.mode].name + '，种子 ' + g.seed + '，我得了 ' + t + ' 分。用同一组骰面来比一比？';
    if (location.protocol !== 'file:') text += '\n' + location.href.split('#')[0] + '#' + g.mode + '/' + t + '/' + encodeURIComponent(g.seed);
    function manual() {
      ask('复制同题挑战', '浏览器不允许自动复制，请长按文字手动复制。</p><textarea readonly rows="5" aria-label="挑战文字">' + esc(text) + '</textarea><p>', [{ t: '关闭', cls: 'main' }]);
      dlg.querySelector('textarea').select();
    }
    try { navigator.clipboard.writeText(text).then(function () { toast('已复制，发给好友即可同题比分'); }, manual); } catch (e) { manual(); }
  }

  /* ---------- 战绩：最近 30 局，只存本机 ---------- */
  function log() { var l = store.get('log'); return Array.isArray(l) ? l.filter(function (x) { return x && x.g && E.restore(x.g) && x.g.done; }) : []; }
  function record() { store.set('log', [{ g: g, t: E.score(g.grid, g.mode).total, d: Date.now() }].concat(log()).slice(0, 30)); }
  function records() {
    var l = log(), best = store.get('best') || {};
    fromLog = false; nav('log');
    screen('', '<main class="page"><div class="top"><h1>战绩</h1><button data-a="home">返回</button></div><p class="muted">最近 ' + l.length + ' 局，点一局可回看。只存在这台设备上。</p><div class="list">' + l.map(function (x, i) {
      var d = new Date(x.d);
      return '<button data-a="open" data-v="' + i + '"><span>' + E.MODES[x.g.mode].name + (x.t === best[x.g.mode] ? '（最高）' : '') + '<small>' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · 种子 ' + esc(x.g.seed) + '</small></span><b>' + num(x.t) + '</b></button>';
    }).join('') + '</div><button class="risk" data-a="wipe">清空战绩</button></main>');
  }
  function open(i) {
    var x = log()[i];
    if (!x) return;
    g = E.restore(x.g); at = null; focus = null; newBest = false; fromLog = true;
    result(); window.scrollTo(0, 0);
  }
  function wipe() {
    ask('清空战绩？', '所有对局记录会被删除，各模式最高分保留。', [{ t: '清空', cls: 'risk', f: function () {
      store.del('log');
      var old = E.restore(store.get('game'));
      if (old && old.done) store.del('game');
      home();
    } }, { t: '返回', cls: 'main' }]);
  }

  /* ---------- 首页 ---------- */
  function sample() {
    var grid = new Array(49).fill(null);
    [[1, 0, 'channelI', 0], [1, 1, 's5', 0], [0, 1, 'pipeI', 1], [2, 1, 'pipeL', 2], [2, 2, 'pumpI', 0], [2, 3, 'channelT', 0], [1, 2, 'channelI', 0], [1, 3, 'channelT', 0], [0, 3, 'channelI', 1],
      [3, 3, 'channelI', 1], [4, 3, 'channelL', 2], [4, 4, 'over', 0], [4, 5, 'channelL', 0], [5, 5, 'channelL', 2], [5, 6, 'channelI', 0], [5, 4, 'pipeI', 1], [6, 4, 'pipeL', 2], [6, 5, 'pipeL', 0], [3, 4, 'pipeL', 1], [3, 5, 'pipeI', 0], [3, 6, 'pipeI', 0]
    ].forEach(function (a) { grid[E.at(a[0], a[1])] = { id: a[2], o: a[3] }; });
    return grid;
  }
  function home() {
    g = E.restore(store.get('game')); sel = null;
    var best = store.get('best') || {}, going = g && !g.done;
    at = null; newBest = false; fromLog = false;
    if (g && g.done && !log().length) record(); // 旧版本存下的结算并入战绩
    nav('home');
    screen('', '<main class="home"><h1>云端送水</h1><div class="hero">' + A.board(sample(), { label: '一座已接通花园的浮岛' }) + '</div><div class="side">' +
      (invite ? '<p class="invite"><b>同题挑战</b>：' + E.MODES[invite.m].name + '，对方得了 ' + num(invite.t) + ' 分。</p>' : '') +
      (going ? '<button class="' + (invite ? '' : 'main') + '" data-a="resume">继续：' + E.MODES[g.mode].name + '第 ' + g.round + ' 轮</button>' : '') +
      '<div class="modes" role="group" aria-label="模式">' + Object.keys(E.MODES).map(function (k) {
        return '<button data-a="mode" data-v="' + k + '" aria-pressed="' + (k === mode) + '">' + E.MODES[k].name + '<small>' + E.MODES[k].rounds + ' 轮 · 最高 ' + (k in best ? best[k] : '—') + '</small></button>';
      }).join('') + '</div>' +
      '<div class="seed"><label for="seed">种子</label><input id="seed" maxlength="20" autocomplete="off" placeholder="留空则随机" value="' + (invite ? esc(invite.seed) : '') + '"></div>' +
      '<div class="two"><button data-a="tutorial">图解教程</button><button class="' + (going && !invite ? '' : 'main') + '" data-a="new">' + (invite ? '接受挑战' : '开始新局') + '</button></div>' + (log().length ? '<button data-a="records">战绩</button>' : '') + '</div></main>');
  }
  function start(seed, m) {
    g = E.newGame(seed, m); sel = null; focus = null; newBest = false; fromLog = false; lockUntil = 0; at = null;
    if (invite && invite.seed === g.seed && invite.m === m) store.set('goal', invite);
    invite = null;
    save(); play();
  }
  function askNew(seed, m) {
    var old = E.restore(store.get('game'));
    if (old && !old.done && (old.round > 1 || old.cur.length)) {
      ask('开始新局？', '未完成的第 ' + old.round + ' 轮会被覆盖。', [{ t: '开始新局', cls: 'risk', f: function () { start(seed, m); } }, { t: '返回', cls: 'main' }]);
    } else start(seed, m);
  }

  /* ---------- 对局 ---------- */
  function others() { return sel && sel.backup ? sel.backup.filter(function (p) { return p.src !== sel.src; }) : g.cur; }
  function gridNow() { // 改放时其余组件保持显示
    if (!sel || !sel.backup) return E.board(g).grid;
    var gr = g.grid.slice();
    others().forEach(function (p) { gr[p.c] = { id: p.id, o: p.o, r: g.round }; });
    E.flood(gr, g.round);
    if (sel.c != null) gr[sel.c] = null;
    return gr;
  }
  function play() {
    if (g.done) return result();
    nav('play');
    var grid = gridNow(), ghost = null, view = grid;
    var dice = E.roundDice(g), wait = E.pending(g);
    if (sel && sel.c != null) {
      ghost = { c: sel.c, id: sel.id, o: sel.legal[sel.c][sel.k] };
      view = grid.slice(); view[sel.c] = { id: ghost.id, o: ghost.o, r: g.round };
    }
    var sc = E.score(view, g.mode), hint;
    if (ghost) {
      var delta = sc.total - E.score(grid, g.mode).total, n = sel.legal[sel.c].length;
      hint = '方向 ' + (sel.k + 1) + '/' + n + ' · 本块 ' + (delta < 0 ? '−' + -delta : '+' + delta) + ' 分 · 漏口 ' + sc.leaks.length;
    } else if (sel) hint = E.TILES[sel.id].name + '：点选高亮格';
    else if (wait.length) hint = '选一块组件，还有 ' + wait.length + ' 颗必放';
    else hint = '本轮可结束，点虚线框内的组件可改放';

    function die(src, id, extra) {
      var on = sel && sel.src === src, free = E.available(g, src) || on, tag = '', st = '', blocked = false;
      if (src[0] === 's') {
        st = E.specialState(g, +src[1]);
        tag = on || st === 'ok' ? '' : st === 'used' || st === 'placed' ? '✓' : '锁';
      } else if (!free) tag = '✓';
      else if (!on && !E.canPlace(grid, id)) { tag = '✕'; blocked = true; }
      var state = on ? '已选中' : tag === '✓' ? '已使用' : tag === '锁' ? '不可用' : blocked ? '无处可放' : '可选';
      return '<button class="die' + (on ? ' on' : '') + (tag ? ' off' : '') + (extra || '') + '" data-a="die" data-v="' + src + '" aria-pressed="' + !!on + '" aria-label="' + E.TILES[id].name + '，' + state + '">' + A.icon(id) + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</button>';
    }
    var spUsed = g.used.length + g.cur.filter(function (p) { return p.src[0] === 's'; }).length;
    var skip = dice.slice(4).filter(function (_, i) { return E.available(g, 'd' + (i + 4)); }).length;
    var mainBtn = ghost ? '<button class="main" data-a="confirm">确认放置</button>'
      : '<button class="main' + (sel || wait.length ? ' off' : '') + '" data-a="end">' + (g.round === E.MODES[g.mode].rounds ? '结束并结算' : '结束第 ' + g.round + ' 轮') + (skip && !wait.length && !sel ? '<small> · 弃 ' + skip + ' 颗</small>' : '') + '</button>';
    show('play', '<header class="bar"><button data-a="quit" aria-label="退出">退出</button>' +
      '<div class="st"><b>' + g.round + '/' + E.MODES[g.mode].rounds + '</b><small>轮次</small></div>' +
      '<div class="st"><b>' + sc.linked + '/12</b><small>连通花园</small></div>' +
      '<button class="sc" data-a="score"><b>' + sc.total + '</b><span>分数明细</span></button></header>' +
      '<div class="stage">' + A.board(grid, { live: 1, score: E.score(grid, g.mode), legal: sel && sel.legal, ghost: ghost, mine: others().map(function (p) { return p.c; }), leaks: sc.leaks }) + '</div>' +
      '<p class="hint" aria-live="polite">' + hint + '</p>' +
      '<div class="row"><div class="lab"><b>本</b><b>轮</b></div>' + dice.map(function (id, i) { return die('d' + i, id, i > 3 ? ' opt' : ''); }).join('') + '</div>' +
      '<div class="row sp"><div class="lab">特殊<b>' + spUsed + '/3</b></div>' + E.SPECIALS.map(function (id) { return die(id, id); }).join('') + '</div>' +
      '<div class="acts"><button data-a="undo"' + (sel || g.cur.length ? '' : ' disabled') + '>' + (sel ? '取消' : '撤销') + '</button>' +
      '<button data-a="rotate"' + (ghost && sel.legal[sel.c].length > 1 ? '' : ' disabled') + '>旋转</button>' + mainBtn + '</div>');
  }

  function pick(src) {
    if (sel && sel.src === src) return cancel();
    if (!E.available(g, src)) {
      var st = src[0] === 's' ? E.specialState(g, +src[1]) : '';
      return toast(st === 'max' ? '全局三条特殊水路已用完' : st === 'round' ? '本轮已用过一条特殊水路' : st === 'used' ? '这条特殊水路已用过' : '已放置，点棋盘上的组件可改放');
    }
    sel = null;
    var legal = E.placements(g, src);
    if (!Object.keys(legal).length) { play(); return toast('现在没有能接上的位置'); }
    sel = { src: src, id: E.idOf(g, src), legal: legal, c: null, k: 0 };
    play();
  }
  function cancel() { sel = null; play(); }
  function tap(c) {
    if (sel && sel.legal[c]) {
      if (sel.c === c) return rotate();
      sel.c = c; sel.k = 0;
      return play();
    }
    var p = others().filter(function (p) { return p.c === c; })[0];
    if (p) { // 改放本轮组件
      var rest = g.cur.filter(function (q) { return q !== p; });
      sel = { src: p.src, id: p.id, backup: g.cur.slice(), c: c };
      sel.legal = E.placements(g, p.src, rest);
      if (!sel.legal[c]) sel.legal[c] = [p.o];
      sel.k = Math.max(0, sel.legal[c].indexOf(p.o));
      return play();
    }
    if (sel) toast(gridNow()[c] ? '这一格已有组件' : '这里接不上：须连接已有水路，且类型一致');
    else if (!g.grid[c]) toast('先选一块组件');
  }
  function rotate() {
    if (!sel || sel.c == null) return;
    var n = sel.legal[sel.c].length;
    if (n < 2) return toast('这一格只有一个可用方向');
    sel.k = (sel.k + 1) % n; play();
  }
  function confirm() {
    if (!sel || sel.c == null) return;
    var before = E.board(g).grid.filter(function (t) { return t && t.id === 'lake4'; }).length;
    if (!E.place(g, sel.src, sel.c, sel.legal[sel.c][sel.k], others())) return toast('放置无效');
    var after = E.board(g).grid.filter(function (t) { return t && t.id === 'lake4'; }).length;
    sel = null; lockUntil = Date.now() + 450; // 防止连点误结束本轮
    save(); play();
    if (after > before) toast('三面临池的空格已灌满');
  }
  function end() {
    if (Date.now() < lockUntil) return;
    if (sel) return toast('先点选位置，或取消当前组件');
    var w = E.pending(g);
    if (w.length) return toast('还有 ' + w.length + ' 颗水路骰能放，必须放完');
    if (!E.endRound(g)) return;
    lockUntil = Date.now() + 450;
    if (g.done) {
      var best = store.get('best') || {}, t = E.score(g.grid, g.mode).total;
      newBest = !(g.mode in best) || t > best[g.mode];
      if (newBest) { best[g.mode] = t; store.set('best', best); }
      record();
    }
    save(); play();
    toastEl.className = '';
  }
  function quit() {
    ask('退出这一局？', '进度已保存，可从首页继续。', [
      { t: '继续游戏', cls: 'main' },
      { t: '回到首页', f: home },
      { t: '放弃本局', cls: 'risk', f: function () { store.del('game'); home(); } }
    ]);
  }

  /* ---------- 计分明细（局中与结算共用） ---------- */
  function rows(s, m) {
    var r = s.nets.map(function (n, i) {
      return { k: 'net' + i, t: '花园网络 ' + (i + 1), d: '连通 ' + n.exits.length + ' 座花园', p: E.exitValue(n.exits.length), c: n.cells };
    });
    if (!r.length) r.push({ k: 'net', t: '花园网络', d: '尚无两座花园连通', p: 0, c: [] });
    r.push({ k: 'ch', t: '最长水渠', d: '每格 1 分', p: s.channel.length, c: s.channel }, { k: 'pi', t: '最长铜管', d: '每格 1 分', p: s.pipe.length, c: s.pipe },
      { k: 'ce', t: '中心花田', d: '占用 ' + s.center.length + '/9 格', p: s.center.length, c: s.center });
    if (m === 'river') r.push({ k: 'ex', t: '最佳溪流', d: s.riverEnds ? s.extra.length + ' 格，两端到边 +3' : '每格 1 分，两端到边再加 3 分', p: s.extraPts, c: s.extra });
    if (m === 'lake') r.push({ k: 'ex', t: '最小云池', d: '每格 1 分', p: s.extraPts, c: s.extra });
    r.push({ k: 'le', t: '漏口', d: '每处扣 1 分', p: -s.leaks.length, c: s.leaks.map(function (l) { return l.c; }) });
    return r;
  }
  function num(p) { return p < 0 ? '−' + -p : String(p); }
  // 同题比较：好友链接里的分数，以及这颗种子的历次成绩
  function versus(t) {
    var a = [], goal = store.get('goal'), l = log().filter(function (x) { return x.g.seed === g.seed && x.g.mode === g.mode; });
    if (goal && goal.seed === g.seed && goal.m === g.mode) a.push('对方 ' + num(goal.t) + ' 分，' + (t === goal.t ? '打平了' : t > goal.t ? '你赢了 ' + (t - goal.t) + ' 分' : '还差 ' + (goal.t - t) + ' 分'));
    if (l.length > 1) a.push('这颗种子玩过 ' + l.length + ' 次，最高 ' + num(Math.max.apply(null, l.map(function (x) { return x.t; }))) + ' 分');
    return a.length ? '<p class="versus">' + a.join('<br>') + '</p>' : '';
  }
  function result() {
    var live = !g.done, last = E.MODES[g.mode].rounds, now = live || at === null ? last : at;
    var grid = live ? E.board(g).grid : g.grid.map(function (t) { return t && t.r <= now ? t : null; });
    var total = live || now === last ? null : E.score(g.grid, g.mode).total, s = E.score(grid, g.mode), rs = rows(s, g.mode), mine = [];
    nav(live ? 'detail' : 'result');
    if (total === null) total = s.total; else grid.forEach(function (t, c) { if (t && t.r === now) mine.push(c); });
    var f = rs.filter(function (r) { return r.k === focus; })[0], cap = now === last ? '终局' : '第 ' + now + ' 轮后';
    show('', '<main class="page res"><div class="top"><h1>' + (live ? '当前 ' : '本局 ') + num(total) + ' 分</h1>' +
      (live ? '<button class="main" data-a="back">返回对局</button>' : '<span class="muted">' + (newBest ? '新纪录 · ' : '') + E.MODES[g.mode].name + '<br>种子 ' + esc(g.seed) + '</span>') + '</div>' +
      A.board(grid, { score: s, focus: f && f.c, mine: mine, leaks: s.leaks, read: 1, label: live ? '当前水路' : cap + '的水路' }) + '<div class="side">' +
      (live ? '' : '<div class="replay" role="group" aria-label="按轮回看"><button data-a="step" data-v="-1" aria-label="上一轮"' + (now > 1 ? '' : ' disabled') + '>◀</button>' +
        '<span aria-live="polite"><b>' + cap + '</b> · ' + num(s.total) + ' 分</span><button data-a="step" data-v="1" aria-label="下一轮"' + (now < last ? '' : ' disabled') + '>▶</button></div>') +
      (live ? '' : versus(total)) +
      '<p class="muted">点一项，可在图上看对应水路。</p><div class="list">' + rs.map(function (r) {
        return '<button data-a="focus" data-v="' + r.k + '" aria-pressed="' + (r === f) + '"><span>' + r.t + '<small>' + r.d + '</small></span><b class="' + (r.p < 0 ? 'neg' : '') + '">' + num(r.p) + '</b></button>';
      }).join('') + '<div class="sum"><span>' + (live || now === last ? '总分' : cap) + '</span><b>' + num(s.total) + '</b></div></div>' +
      (live ? '' : '<div class="two"><button data-a="retry">同种子重试</button><button class="main" data-a="again">新局</button><button data-a="share">复制挑战</button><button data-a="' + (fromLog ? 'records">返回战绩' : 'home">回到首页') + '</button></div>') + '</div></main>');
  }

  /* ---------- 图解教程 ---------- */
  function mini(list) { var gr = new Array(49).fill(null); list.forEach(function (a) { gr[E.at(a[0], a[1])] = { id: a[2], o: a[3] }; }); return gr; }
  function demo(ids) { return '<div class="demo">' + ids.map(function (i) { return '<div>' + A.icon(i) + E.TILES[i].name + '</div>'; }).join('') + '</div>'; }
  function pic(html) { return '<div class="pic">' + html + '</div>'; } // 横屏时放左侧
  // 试放：独立的小棋盘，不影响对局与存档
  var TRY = { id: 'channelL', c: E.at(1, 3) }, trial;
  function tryReset() { trial = { grid: mini([[1, 0, 'channelI', 0], [1, 1, 'channelI', 0], [1, 2, 'channelI', 0], [0, 3, 'channelI', 1]]), c: null, k: 0, legal: {}, done: false };
    trial.grid.forEach(function (t, c) { var a = E.options(trial.grid, c, TRY.id); if (a.length) trial.legal[c] = a.reverse(); }); // 接得最好的方向排在最后，留给玩家去转
  }
  function tryPage() {
    var t = trial, ghost = t.c === null || t.done ? null : { c: t.c, id: TRY.id, o: t.legal[t.c][t.k] }, view = t.grid.slice();
    if (ghost) view[t.c] = { id: ghost.id, o: ghost.o };
    var s = E.score(view, 'base'), ok = s.linked === 2, hint;
    if (t.done) hint = ok ? '接通了！两座花园都开花，网络得 ' + s.exits + ' 分。' : '放好了，但两座花园还没接通。点「重来」再试。';
    else if (!ghost) hint = '用一块弯水渠接通两座花园。先点一个高亮格。';
    else if (ok) hint = '两端都接上了，点「确认放置」。';
    else if (t.c === TRY.c) hint = '再点一次，或按「旋转」，让它同时朝上和朝左。';
    else hint = '这里能放，但接不通两座花园。点两处漏口之间的那一格。';
    return A.board(t.done ? view : t.grid, { live: 1, legal: t.done ? null : t.legal, ghost: ghost, mine: t.done ? [t.c] : [], leaks: s.leaks }) +
      '<div class="ctl"><p class="say" aria-live="polite">' + hint + '</p><div class="acts"><button data-a="tryreset"' + (ghost || t.done ? '' : ' disabled') + '>重来</button><button data-a="tryturn"' + (ghost && t.legal[t.c].length > 1 ? '' : ' disabled') + '>旋转</button><button class="main' + (ghost ? '' : ' off') + '" data-a="tryok"' + (ghost ? '' : ' disabled') + '>确认放置</button></div></div>';
  }
  function tryTap(c) {
    if (trial.done) return toast('点「重来」可再试一次');
    if (trial.c === c) return tryTurn();
    if (!trial.legal[c]) return toast(trial.grid[c] ? '这一格已有组件' : '这里接不上');
    trial.c = c; trial.k = 0; tutorial(true);
  }
  function tryTurn() {
    if (trial.c === null || trial.done) return;
    var n = trial.legal[trial.c].length;
    if (n < 2) return toast('这一格只有一个可用方向');
    trial.k = (trial.k + 1) % n; tutorial(true);
  }
  function tryOk() {
    if (trial.c === null || trial.done) return;
    trial.grid[trial.c] = { id: TRY.id, o: trial.legal[trial.c][trial.k] }; trial.done = true; tutorial(true);
  }

  var step = 0, PAGES = [
    ['把花园连起来', function () {
      return A.board(sample(), { label: '示例：花园已连通' }) + '<div class="txt"><p>岛边有 12 座花园，6 座接水渠，6 座接铜管。同一张网络连通的花园越多，分数越高。连通后，花苞会开花。</p><p>基础局共 7 轮。</p></div>';
    }],
    ['四颗骰都要放', function () {
      return pic(demo(E.DIE_A) + demo(E.DIE_B)) + '<ul class="txt"><li>三颗骰掷出直、弯、三通，一颗掷出跨线桥或泵站。</li><li>四颗骰能放就必须放。实在接不上的，骰上会显示 ✕，可以跳过。</li><li>本轮内可撤销或改放，结束本轮后固定。</li><li>泵站连接水渠和铜管。跨线桥只是交叉，两边不相通。</li></ul>';
    }],
    ['怎样算接上', function () {
      var gr = mini([[1, 0, 'channelI', 0], [1, 1, 'channelL', 0]]), s = E.score(gr, 'base');
      return A.board(gr, { legal: E.placements({ seed: '', mode: 'base', round: 1, grid: gr, cur: [], used: [] }, 's2'), leaks: s.leaks, label: '示例：可放置的位置' }) +
        '<div class="txt"><ul><li>每块至少一侧连到花园口，或已有水路。</li><li>水渠不能直接对接铜管。</li><li>黄色三角是漏口，说明那一端还没接上。</li></ul></div>';
    }],
    ['试放一块', tryPage],
    ['六条特殊水路', function () {
      return pic(demo(E.SPECIALS)) + '<ul class="txt"><li>可在四颗骰之外加放，不强制。</li><li>每轮最多一条，全局最多三条。</li><li>每条只能用一次。</li></ul>';
    }],
    ['结算', function () {
      function mark(cls, t) { return '<div><svg viewBox="-20 -20 40 36"><g class="leak' + cls + '"><path d="M0-15L15 12H-15Z"/><path class="ex" d="M0-6V3M0 7V8"/></g></svg>' + t + '</div>'; }
      return pic('<table class="vals"><tr><th>花园</th><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7</td></tr><tr><th>分数</th><td>4</td><td>8</td><td>12</td><td>16</td><td>20</td><td>24</td></tr></table>' +
        '<table class="vals"><tr><th>花园</th><td>8</td><td>9</td><td>10</td><td>11</td><td>12</td></tr><tr><th>分数</th><td>28</td><td>32</td><td>36</td><td>40</td><td>45</td></tr></table>' +
        '<div class="demo">' + mark('', '黄色：还能接上') + mark(' dead', '红色：已被堵死') + '</div>') +
        '<ul class="txt"><li>每张网络分别计分。</li><li>最长水渠、最长铜管：每格 1 分，分支和绕圈不重复算。</li><li>中心 9 格：每占一格 1 分。</li><li>漏口：每处扣 1 分。通到岛外的端口不算漏口。</li></ul>';
    }],
    ['溪流扩展', function () {
      return pic(demo(['riverI', 'riverL', 'riverR', 'riverP'])) + '<ul class="txt"><li>共 6 轮，每轮多两颗溪流骰，可放可不放，也不必相连。</li><li>溪流不接花园。</li><li>选一条溪流计分：每格 1 分，两端都到岛边再加 3 分。</li><li>溪流断口也算漏口。</li></ul>';
    }],
    ['云池扩展', function () {
      return pic(demo(['lake1', 'lake2', 'lake3', 'pierP', 'pierR', 'pierB'])) + '<ul class="txt"><li>共 6 轮，每轮多两颗云池骰，可放可不放。</li><li>同一云池的渡口互相连通。</li><li>空格三面临池会自动灌满。</li><li>最小的云池每格 1 分，池边不算漏口。</li></ul>';
    }]
  ];
  function tutorial(keep) {
    var last = step === PAGES.length - 1, isTry = PAGES[step][1] === tryPage;
    nav('tut');
    if (isTry && !keep) tryReset();
    (keep ? show : screen)(isTry ? 'try' : '', '<main class="page tut"><div class="top"><span class="muted">' + (step + 1) + '/' + PAGES.length + '</span><h1>' + PAGES[step][0] + '</h1><button data-a="home">关闭</button></div><div class="body">' + PAGES[step][1]() + '</div>' +
      '<div class="two"><button data-a="prev"' + (step ? '' : ' disabled') + '>上一页</button><button class="main" data-a="' + (last ? 'home' : 'next') + '">' + (last ? '完成' : '下一页') + '</button></div></main>');
  }

  /* ---------- 事件 ---------- */
  var ACT = {
    resume: function () { sel = null; focus = null; play(); },
    mode: function (v) { var s = document.getElementById('seed').value; mode = v; store.set('mode', v); home(); document.getElementById('seed').value = s; },
    'new': function () { askNew(document.getElementById('seed').value.trim() || randomSeed(), mode); },
    records: records, open: open, wipe: wipe, share: share,
    tutorial: function () { step = 0; tutorial(); },
    next: function () { step++; tutorial(); }, prev: function () { step--; tutorial(); },
    tryreset: function () { tryReset(); tutorial(true); }, tryturn: tryTurn, tryok: tryOk,
    home: home, die: pick, rotate: rotate, confirm: confirm, end: end, quit: quit,
    undo: function () { if (sel) return cancel(); if (E.undo(g)) { save(); play(); } },
    score: function () { sel = null; focus = null; result(); window.scrollTo(0, 0); },
    back: function () { focus = null; play(); },
    focus: function (v) { focus = focus === v ? null : v; result(); },
    step: function (v) {
      var last = E.MODES[g.mode].rounds, n = (at === null ? last : at) + +v;
      if (n < 1 || n > last) return;
      at = n === last ? null : n; result();
    },
    retry: function () { if (Date.now() < lockUntil) return; askNew(g.seed, g.mode); },
    again: function () { if (Date.now() < lockUntil) return; askNew(randomSeed(), g.mode); }
  };
  function key(el) { return el && el.dataset ? (el.dataset.c !== undefined ? '[data-c="' + el.dataset.c + '"]' : el.dataset.a ? '[data-a="' + el.dataset.a + '"]' + (el.dataset.v ? '[data-v="' + el.dataset.v + '"]' : '') : '') : ''; }
  function run(el) {
    var k = key(document.activeElement);
    if (el.dataset.c !== undefined) (app.className === 'try' ? tryTap : tap)(+el.dataset.c); else ACT[el.dataset.a](el.dataset.v);
    if (k && byKey && !dlg.open) { var n = app.querySelector(k); if (n && !n.disabled) n.focus({ preventScroll: true }); } // 重绘后保留键盘焦点
  }
  document.addEventListener('pointerdown', function () { byKey = false; }, true);
  document.addEventListener('keydown', function () { byKey = true; }, true);
  app.addEventListener('click', function (e) {
    var el = e.target.closest('button[data-a],[data-c][role=button]');
    if (el && !el.disabled) run(el);
  });
  document.addEventListener('keydown', function (e) {
    if (dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.id === 'seed') { if (e.key === 'Enter' && !e.isComposing) ACT['new'](); return; }
    var cell = e.target.dataset && e.target.dataset.c, trying = app.className === 'try';
    if (app.className !== 'play' && !trying) return;
    var dir = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
    if (dir >= 0 && cell !== undefined) { // 方向键在棋盘上逐格移动
      e.preventDefault();
      var to = E.near(+cell, dir);
      if (to >= 0) app.querySelector('[data-c="' + to + '"]').focus({ preventScroll: true });
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && cell !== undefined) { e.preventDefault(); run(e.target); }
    else if (e.key === 'r' || e.key === 'R') { if (trying) tryTurn(); else rotate(); }
    else if (trying) return;
    else if (e.key === 'Escape') { if (sel) cancel(); }
    else if (e.key === 'Enter' && e.target === document.body && !e.repeat) { if (sel) confirm(); }
  });
  // 刷新后总是回到首页，先清掉残留的历史标记
  try { if (inside()) history.replaceState(null, ''); } catch (e) { /* 忽略 */ }
  window.addEventListener('popstate', onPop);
  window.addEventListener('hashchange', function () { if (takeLink()) { if (dlg.open) dlg.close(); home(); } });
  takeLink();
  home();
})();
