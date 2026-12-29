/* 云端送水 · 规则引擎（无 DOM，浏览器与 Node 共用）
 * 规则依据：Railroad Ink 深蓝版。R=水渠(原公路) P=铜管(原铁路) W=溪流(原河流) L=云池(原湖泊) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var N = 7, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0]; // 方向 0上 1右 2下 3左

  // e: 上右下左的端口；g: 内部互通的方向组
  var TILES = {
    channelI: { name: '直水渠', e: 'R.R.', g: [[0, 2]] },
    channelL: { name: '弯水渠', e: 'RR..', g: [[0, 1]] },
    channelT: { name: '三通水渠', e: 'RR.R', g: [[0, 1, 3]] },
    pipeI: { name: '直铜管', e: 'P.P.', g: [[0, 2]] },
    pipeL: { name: '弯铜管', e: 'PP..', g: [[0, 1]] },
    pipeT: { name: '三通铜管', e: 'PP.P', g: [[0, 1, 3]] },
    over: { name: '跨线桥', e: 'RPRP', g: [[0, 2], [1, 3]] },
    pumpI: { name: '直泵站', e: 'P.R.', g: [[0, 2]], hub: 1 },
    pumpL: { name: '弯泵站', e: 'PR..', g: [[0, 1]], hub: 1 },
    s0: { name: '三渠一管泵站', e: 'RRPR', g: [[0, 1, 2, 3]], hub: 1 },
    s1: { name: '一渠三管泵站', e: 'RPPP', g: [[0, 1, 2, 3]], hub: 1 },
    s2: { name: '四通水渠', e: 'RRRR', g: [[0, 1, 2, 3]] },
    s3: { name: '四通铜管', e: 'PPPP', g: [[0, 1, 2, 3]] },
    s4: { name: '邻边双渠双管泵站', e: 'RPPR', g: [[0, 1, 2, 3]], hub: 1 },
    s5: { name: '对边双渠双管泵站', e: 'RPRP', g: [[0, 1, 2, 3]], hub: 1 },
    riverI: { name: '直溪流', e: 'W.W.', g: [[0, 2]] },
    riverL: { name: '弯溪流', e: 'WW..', g: [[0, 1]] },
    riverR: { name: '水渠跨溪桥', e: 'WRWR', g: [[0, 2], [1, 3]] },
    riverP: { name: '铜管跨溪桥', e: 'WPWP', g: [[0, 2], [1, 3]] },
    lake1: { name: '一面云池', e: 'L...', g: [[0]] },
    lake2: { name: '两面云池', e: 'LL..', g: [[0, 1]] },
    lake3: { name: '三面云池', e: 'LLL.', g: [[0, 1, 2]] },
    lake4: { name: '满水云池', e: 'LLLL', g: [[0, 1, 2, 3]] },
    pierP: { name: '铜管渡口', e: 'L.P.', g: [[0, 2]], pier: 1 },
    pierR: { name: '水渠渡口', e: 'L.R.', g: [[0, 2]], pier: 1 },
    pierB: { name: '双线渡口', e: 'LLRP', g: [[0, 1, 2, 3]], pier: 1 }
  };
  var SPECIALS = ['s0', 's1', 's2', 's3', 's4', 's5'];
  var DIE_A = ['channelI', 'channelL', 'channelT', 'pipeI', 'pipeL', 'pipeT'];
  var DIE_B = ['over', 'pumpI', 'pumpL'];
  var MODES = {
    base: { name: '基础局', rounds: 7 },
    river: { name: '溪流扩展', rounds: 6, die: ['riverI', 'riverL', 'riverL', 'riverL', 'riverR', 'riverP'] },
    lake: { name: '云池扩展', rounds: 6, die: ['lake1', 'lake2', 'lake3', 'pierP', 'pierR', 'pierB'] }
  };

  // 朝向 o：0-3 顺时针旋转；4-7 先左右镜像再旋转
  function turn(d, o) { if (o >= 4) d = (4 - d) % 4; return (d + o) % 4; }
  var CACHE = {};
  function shape(id, o) {
    var k = id + o;
    if (CACHE[k]) return CACHE[k];
    var t = TILES[id], e = ['.', '.', '.', '.'];
    for (var d = 0; d < 4; d++) e[turn(d, o)] = t.e[d];
    var g = t.g.map(function (a) { return a.map(function (x) { return turn(x, o); }).sort(); });
    return (CACHE[k] = { e: e, g: g });
  }
  var ORI = {};
  Object.keys(TILES).forEach(function (id) {
    var seen = {};
    ORI[id] = [];
    for (var o = 0; o < 8; o++) {
      var s = shape(id, o).e.join('');
      if (!seen[s]) { seen[s] = 1; ORI[id].push(o); }
    }
  });

  function at(x, y) { return y * N + x; }
  function near(c, d) {
    var x = c % N + DX[d], y = (c / N | 0) + DY[d];
    return x < 0 || y < 0 || x >= N || y >= N ? -1 : at(x, y);
  }
  var EXITS = [], EXIT_AT = {};
  (function () {
    function add(x, y, d, t) { EXIT_AT[at(x, y) * 4 + d] = EXITS.length; EXITS.push({ c: at(x, y), d: d, t: t }); }
    [1, 3, 5].forEach(function (i, k) {
      add(i, 0, 0, k === 1 ? 'P' : 'R'); add(i, 6, 2, k === 1 ? 'P' : 'R');
      add(0, i, 3, k === 1 ? 'R' : 'P'); add(6, i, 1, k === 1 ? 'R' : 'P');
    });
  })();
  function isCenter(c) { var x = c % N, y = c / N | 0; return x > 1 && x < 5 && y > 1 && y < 5; }

  /* ---------- 随机 ---------- */
  function rng(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      var t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rolls(seed, mode) {
    var m = MODES[mode], r = rng('route:' + seed), x = rng(mode + ':' + seed), out = [];
    function pick(f, die) { return die[Math.floor(f() * die.length)]; }
    for (var i = 0; i < m.rounds; i++) {
      var a = [pick(r, DIE_A), pick(r, DIE_A), pick(r, DIE_A), pick(r, DIE_B)];
      if (m.die) a.push(pick(x, m.die), pick(x, m.die));
      out.push(a);
    }
    return out;
  }

  /* ---------- 放置 ---------- */
  function facing(grid, c, d) { // 该侧外部的端口类型；'.' 空或无端口
    var n = near(c, d);
    if (n < 0) { var k = EXIT_AT[c * 4 + d]; return k === undefined ? '.' : EXITS[k].t; }
    return grid[n] ? shape(grid[n].id, grid[n].o).e[(d + 2) % 4] : '.';
  }
  function isFree(id) { return /^(river|lake|pier)/.test(id); } // 扩展骰无须相连、可以不用
  // 返回匹配端口数；-1 表示不合法
  function fit(grid, c, id, o) {
    if (grid[c]) return -1;
    var e = shape(id, o).e, links = 0;
    for (var d = 0; d < 4; d++) {
      var f = facing(grid, c, d);
      if (e[d] === '.' || f === '.') continue;
      if (e[d] !== f) return -1;
      links++;
    }
    return links || isFree(id) ? links : -1;
  }
  function options(grid, c, id) { // 合法朝向，匹配多者优先
    return ORI[id].map(function (o, i) { return { o: o, n: fit(grid, c, id, o), i: i }; })
      .filter(function (a) { return a.n >= 0; })
      .sort(function (a, b) { return b.n - a.n || a.i - b.i; })
      .map(function (a) { return a.o; });
  }
  function canPlace(grid, id) {
    for (var c = 0; c < N * N; c++) if (!grid[c] && options(grid, c, id).length) return true;
    return false;
  }
  // 三面临开口云池的空格立即灌满（会连锁）
  function flood(grid, round) {
    var added = [], again = true;
    while (again) {
      again = false;
      for (var c = 0; c < N * N; c++) {
        if (grid[c]) continue;
        var k = 0;
        for (var d = 0; d < 4; d++) if (facing(grid, c, d) === 'L') k++;
        if (k >= 3) { grid[c] = { id: 'lake4', o: 0, r: round }; added.push(c); again = true; }
      }
    }
    return added;
  }
  // 依任意可行顺序重放本轮放置，验证每块都有依托
  function replay(base, list, round) {
    var grid = base.slice(), todo = list.slice(), kept = [], moved = true;
    while (todo.length && moved) {
      moved = false;
      for (var i = 0; i < todo.length; i++) {
        var p = todo[i];
        if (fit(grid, p.c, p.id, p.o) < 0) continue;
        grid[p.c] = { id: p.id, o: p.o, r: round };
        flood(grid, round);
        kept.push(p); todo.splice(i, 1); moved = true;
        break;
      }
    }
    return { grid: grid, kept: kept, dropped: todo };
  }

  /* ---------- 对局状态 ---------- */
  function newGame(seed, mode) {
    return { v: 1, seed: String(seed), mode: mode, round: 1, done: false, grid: new Array(N * N).fill(null), used: [], cur: [] };
  }
  function roundDice(s) { return rolls(s.seed, s.mode)[s.round - 1]; }
  function idOf(s, src) { return src[0] === 's' ? 's' + src[1] : roundDice(s)[+src[1]]; }
  function board(s, list) { return replay(s.grid, list || s.cur, s.round); }
  function specialState(s, i) { // ok / used 已用过 / round 本轮已用 / max 用满三条
    if (s.used.indexOf(i) >= 0) return 'used';
    if (s.cur.some(function (p) { return p.src === 's' + i; })) return 'placed';
    if (s.used.length >= 3) return 'max';
    if (s.cur.some(function (p) { return p.src[0] === 's'; })) return 'round';
    return 'ok';
  }
  function available(s, src) {
    if (s.done) return false;
    if (src[0] === 's') return specialState(s, +src[1]) === 'ok';
    return +src[1] < roundDice(s).length && !s.cur.some(function (p) { return p.src === src; });
  }
  // 该组件在 others 之外的所有合法位置：{格: [朝向…]}
  function placements(s, src, others) {
    var id = idOf(s, src), list = others || s.cur, out = {}, r = board(s, list);
    var plain = !r.dropped.length, grid = r.grid;
    if (!plain) { grid = s.grid.slice(); list.forEach(function (p) { grid[p.c] = { id: p.id, o: p.o, r: s.round }; }); }
    for (var c = 0; c < N * N; c++) {
      if (grid[c]) continue;
      var a = plain ? options(grid, c, id) : ORI[id].filter(function (o) {
        return !board(s, list.concat({ src: src, id: id, c: c, o: o })).dropped.length;
      });
      if (a.length) out[c] = a;
    }
    return out;
  }
  function place(s, src, c, o, others) {
    var base = others || s.cur, id = idOf(s, src), t = Object.assign({}, s, { cur: base });
    if (!available(t, src) || ORI[id].indexOf(o) < 0) return false;
    var r = board(s, base.concat({ src: src, id: id, c: c, o: o }));
    if (r.dropped.length) return false;
    s.cur = r.kept; // 规范为可行顺序，撤销最后一块不会影响其余
    return true;
  }
  function undo(s) { return s.cur.pop() || null; }
  function pending(s) { // 尚未放置且仍有合法位置的必放骰
    var g = board(s).grid;
    return [0, 1, 2, 3].filter(function (i) { return available(s, 'd' + i) && canPlace(g, idOf(s, 'd' + i)); });
  }
  function endRound(s) {
    if (s.done || pending(s).length) return false;
    var r = board(s);
    if (r.dropped.length) return false;
    s.grid = r.grid;
    s.cur.forEach(function (p) { if (p.src[0] === 's') s.used.push(+p.src[1]); });
    s.cur = [];
    if (s.round >= MODES[s.mode].rounds) s.done = true; else s.round++;
    return true;
  }
  // 存档校验：结构不对或违反规则时返回 null
  function restore(d) {
    try {
      if (!d || d.v !== 1 || !MODES[d.mode] || typeof d.seed !== 'string' || d.grid.length !== N * N) return null;
      if (!(d.round >= 1 && d.round <= MODES[d.mode].rounds && d.round % 1 === 0)) return null;
      var s = newGame(d.seed, d.mode);
      s.round = d.round; s.done = !!d.done;
      s.grid = d.grid.map(function (t) {
        if (!t) return null;
        if (!TILES[t.id] || !(t.o >= 0 && t.o < 8 && t.o % 1 === 0)) throw 0;
        return { id: t.id, o: t.o, r: t.r | 0 };
      });
      s.used = d.used.filter(function (i) { return SPECIALS[i]; }).slice(0, 3);
      if (!s.done) d.cur.forEach(function (p) { if (!place(s, p.src, p.c, p.o)) throw 0; });
      return s;
    } catch (e) { return null; }
  }

  /* ---------- 计分 ---------- */
  function exitValue(n) { return n < 2 ? 0 : n >= 12 ? 45 : (n - 1) * 4; }

  // 网络：以「格×方向」端口为节点并查集；水渠、铜管、云池互通，溪流除外
  function networks(grid) {
    var par = [];
    for (var i = 0; i < N * N * 4 + 12; i++) par[i] = i;
    function find(a) { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }
    function join(a, b) { par[find(a)] = find(b); }
    grid.forEach(function (t, c) {
      if (!t) return;
      var s = shape(t.id, t.o);
      s.g.forEach(function (g) {
        if (s.e[g[0]] === 'W') return;
        g.forEach(function (d) { join(c * 4 + g[0], c * 4 + d); });
        g.forEach(function (d) {
          if (facing(grid, c, d) !== s.e[d]) return;
          var n = near(c, d);
          join(c * 4 + d, n < 0 ? N * N * 4 + EXIT_AT[c * 4 + d] : n * 4 + (d + 2) % 4);
        });
      });
    });
    var by = {};
    EXITS.forEach(function (x, i) {
      var r = find(N * N * 4 + i);
      (by[r] = by[r] || { exits: [], ports: [], cells: [] }).exits.push(i);
    });
    grid.forEach(function (t, c) {
      if (!t) return;
      var e = shape(t.id, t.o).e;
      for (var d = 0; d < 4; d++) {
        if (e[d] === '.' || e[d] === 'W') continue;
        var b = by[find(c * 4 + d)];
        if (b) { b.ports.push(c * 4 + d); if (b.cells.indexOf(c) < 0) b.cells.push(c); }
      }
    });
    return Object.keys(by).map(function (k) { return by[k]; })
      .filter(function (b) { return b.exits.length > 1; })
      .sort(function (a, b) { return b.exits.length - a.exits.length || a.exits[0] - b.exits[0]; });
  }

  function linked(grid, c, d) { return near(c, d) >= 0 && facing(grid, c, d) === shape(grid[c].id, grid[c].o).e[d]; }

  // 同类线路中不重复经过同一格的最长路径
  function longest(grid, type) {
    var adj = {}, best = [], seen = {};
    grid.forEach(function (t, c) {
      if (!t) return;
      var e = shape(t.id, t.o).e;
      if (e.indexOf(type) < 0) return;
      adj[c] = [];
      for (var d = 0; d < 4; d++) if (e[d] === type && linked(grid, c, d)) adj[c].push(near(c, d));
    });
    var path = [];
    function walk(c) {
      seen[c] = 1; path.push(c);
      if (path.length > best.length) best = path.slice();
      adj[c].forEach(function (n) { if (!seen[n]) walk(n); });
      seen[c] = 0; path.pop();
    }
    Object.keys(adj).forEach(function (c) { walk(+c); });
    return best;
  }

  function areas(grid, type) {
    var seen = {}, out = [];
    grid.forEach(function (t, s) {
      if (!t || seen[s] || shape(t.id, t.o).e.indexOf(type) < 0) return;
      var q = [s], cells = [];
      seen[s] = 1;
      while (q.length) {
        var c = q.shift(), e = shape(grid[c].id, grid[c].o).e;
        cells.push(c);
        for (var d = 0; d < 4; d++) {
          var n = near(c, d);
          if (e[d] === type && linked(grid, c, d) && !seen[n]) { seen[n] = 1; q.push(n); }
        }
      }
      out.push(cells);
    });
    return out;
  }

  // 漏口；dead=true 表示已被相邻组件封死
  function leaks(grid) {
    var out = [];
    grid.forEach(function (t, c) {
      if (!t) return;
      var e = shape(t.id, t.o).e;
      for (var d = 0; d < 4; d++) {
        var n = near(c, d);
        if (e[d] === '.' || e[d] === 'L' || n < 0 || facing(grid, c, d) === e[d]) continue;
        out.push({ c: c, d: d, dead: !!grid[n] });
      }
    });
    return out;
  }

  function score(grid, mode) {
    var nets = networks(grid), r = {
      nets: nets,
      exits: nets.reduce(function (a, n) { return a + exitValue(n.exits.length); }, 0),
      linked: nets.reduce(function (a, n) { return a + n.exits.length; }, 0),
      channel: longest(grid, 'R'), pipe: longest(grid, 'P'),
      center: [], leaks: leaks(grid), extra: [], extraPts: 0, riverEnds: false
    };
    grid.forEach(function (t, c) { if (t && isCenter(c)) r.center.push(c); });
    if (mode === 'river') {
      areas(grid, 'W').forEach(function (cells) {
        var ends = 0;
        cells.forEach(function (c) {
          shape(grid[c].id, grid[c].o).e.forEach(function (x, d) { if (x === 'W' && near(c, d) < 0) ends++; });
        });
        var p = cells.length + (ends === 2 ? 3 : 0);
        if (p > r.extraPts) { r.extraPts = p; r.extra = cells; r.riverEnds = ends === 2; }
      });
    } else if (mode === 'lake') {
      areas(grid, 'L').forEach(function (cells) {
        if (!r.extraPts || cells.length < r.extraPts) { r.extraPts = cells.length; r.extra = cells; }
      });
    }
    r.total = r.exits + r.channel.length + r.pipe.length + r.center.length + r.extraPts - r.leaks.length;
    return r;
  }

  return {
    N: N, TILES: TILES, MODES: MODES, SPECIALS: SPECIALS, DIE_A: DIE_A, DIE_B: DIE_B, ORI: ORI, EXITS: EXITS,
    at: at, near: near, shape: shape, isCenter: isCenter, isFree: isFree, rolls: rolls, fit: fit, options: options, canPlace: canPlace,
    flood: flood, replay: replay, newGame: newGame, roundDice: roundDice, idOf: idOf, board: board,
    specialState: specialState, available: available, placements: placements, place: place, undo: undo,
    pending: pending, endRound: endRound, restore: restore, exitValue: exitValue, networks: networks,
    longest: longest, leaks: leaks, score: score
  };
});
