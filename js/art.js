/* 云端送水 · 自制 SVG 绘图 */
(function () {
  'use strict';
  var E = window.Engine, U = 100, RIM = 42;
  var PT = [[50, 0], [100, 50], [50, 100], [0, 50]];

  function arm(d, to) { return 'M' + PT[d] + 'L' + (to || '50,50'); }
  function link(a, b) { // 两端口之间：直线或圆弧
    if ((a + b) % 2 === 0) return 'M' + PT[a] + 'L' + PT[b];
    return 'M' + PT[a] + 'Q50,50 ' + PT[b];
  }
  function lines(id, type) { // 未旋转的路径
    var t = E.TILES[id], out = [];
    if (t.pier) {
      for (var i = 0; i < 4; i++) if (t.e[i] === type) out.push(arm(i, i === 2 ? '50,70' : '30,50'));
      return out;
    }
    t.g.forEach(function (g) {
      var a = g.filter(function (d) { return t.e[d] === type; });
      if (!a.length) return;
      if (a.length === 2 && g.length === 2) out.push(link(a[0], a[1]));
      else a.forEach(function (d) { out.push(arm(d)); });
    });
    return out;
  }
  function lake(e) {
    var corner = [[0, 0], [100, 0], [100, 100], [0, 100]], inn = [[50, 26], [74, 50], [50, 74], [26, 50]], p = [];
    for (var d = 0; d < 4; d++) {
      if (e[d] === 'L') { p.push(corner[d], corner[(d + 1) % 4]); } else p.push(inn[d]);
    }
    return 'M' + p.join('L') + 'Z';
  }
  function layer(cls, d) { return '<path class="' + cls + '" d="' + d + '"/>'; }

  // wet: {R,P} 该格水渠、铜管是否已连通两座以上花园（跨线桥两条线分开判断）
  function tile(id, o, opt) {
    opt = opt || {};
    var t = E.TILES[id], s = '';
    if (t.e.indexOf('L') >= 0) {
      s += layer('lake', lake(t.e));
      s += layer('ripple', id === 'lake1' ? 'M36 24q7-7 14 0t14 0' : 'M30 38q7-7 14 0t14 0M44 56q7-7 14 0t14 0');
    }
    var w = lines(id, 'W').join(''), r = lines(id, 'R').join(''), p = lines(id, 'P').join('');
    if (w) s += layer('w1', w) + layer('w2', w) + layer('w3', w);
    var pipe = p ? layer('p0', p) + layer('p1', p) + layer('p2', p) + layer('p3', p) : '';
    var chan = r ? layer('r1', r) + layer('r2', r) + layer('r3', r) + layer('r4', r) : '';
    s += id === 'over' ? chan + layer('deck', 'M22 28H78M22 72H78') + pipe : pipe + chan;
    if (t.hub) s += '<rect class="hub" x="29" y="29" width="42" height="42" rx="7"/><path class="drop" d="M50 36c8 10 10 13 10 18a10 10 0 0 1-20 0c0-5 2-8 10-18z"/>';
    if (t.pier) for (var d = 1; d < 4; d++) if (t.e[d] === 'R' || t.e[d] === 'P') {
      s += '<rect class="hub" x="' + (d === 2 ? 37 : 17) + '" y="' + (d === 2 ? 57 : 37) + '" width="26" height="26" rx="5"/>';
    }
    var tf = 'rotate(' + (o % 4) * 90 + ' 50 50)' + (o >= 4 ? ' translate(100 0) scale(-1 1)' : '');
    return '<g class="t' + (opt.wet && opt.wet.R ? ' wetR' : '') + (opt.wet && opt.wet.P ? ' wetP' : '') + (opt.ghost ? ' ghost' : '') + '" transform="' + tf + '">' + s + '</g>';
  }
  function icon(id, o) { return '<svg viewBox="-3 -3 106 106" aria-hidden="true">' + tile(id, o || 0) + '</svg>'; }

  function flower(x, y, on) {
    if (!on) return '<g class="bud"><circle cx="' + x + '" cy="' + y + '" r="9"/><circle cx="' + x + '" cy="' + y + '" r="2.5"/></g>';
    var s = '';
    for (var i = 0; i < 5; i++) {
      var a = i * 1.2566 - 1.5708;
      s += '<circle cx="' + (x + 8 * Math.cos(a)).toFixed(1) + '" cy="' + (y + 8 * Math.sin(a)).toFixed(1) + '" r="6.5"/>';
    }
    return '<g class="bloom">' + s + '<circle class="eye" cx="' + x + '" cy="' + y + '" r="5"/></g>';
  }

  // 读屏文字：端口朝向、漏口、岛边花园
  var DIR = ['上', '右', '下', '左'], KIND = { R: '水渠', P: '铜管', W: '溪流', L: '云池' };
  function ports(id, o) {
    var e = E.shape(id, o).e;
    return ['R', 'P', 'W', 'L'].map(function (k) {
      var d = DIR.filter(function (_, i) { return e[i] === k; });
      return d.length ? KIND[k] + '朝' + d.join('、') : '';
    }).filter(Boolean).join('，');
  }
  function describe(c, t, ghost, legal, leaks, on) {
    var a = ['第' + (c % 7 + 1) + '列第' + ((c / 7 | 0) + 1) + '行'], g = ghost || t;
    if (g) {
      a.push((ghost ? '预览' : '') + E.TILES[g.id].name, ports(g.id, g.o));
      leaks.forEach(function (l) { if (l.c === c) a.push(DIR[l.d] + '侧漏口' + (l.dead ? '，已堵死' : '')); });
      if (!ghost && t.r) a.push('第' + t.r + '轮');
    } else a.push(legal ? '可放置' : '空格');
    E.EXITS.forEach(function (x, i) { if (x.c === c) a.push(DIR[x.d] + '侧' + KIND[x.t] + '花园' + (on[i] ? '已连通' : '')); });
    return a.join('，');
  }

  /* opt: score, legal{格:朝向}, ghost{c,id,o}, focus[格], mine[格], live 可点, read 只读但逐格可朗读 */
  function board(grid, opt) {
    opt = opt || {};
    var S = U * E.N, wet = {}, on = {}, edge = {}, s = '';
    (opt.score ? opt.score.nets : E.networks(grid)).forEach(function (n) {
      n.ports.forEach(function (p) {
        var c = p >> 2, t = grid[c];
        (wet[c] = wet[c] || {})[E.shape(t.id, t.o).e[p & 3]] = 1;
      });
      n.exits.forEach(function (i) { on[i] = 1; });
    });
    s += '<rect class="isle" x="0" y="0" width="' + S + '" height="' + S + '" rx="10"/>';
    s += '<rect class="mid" x="200" y="200" width="300" height="300"/>';
    var gl = '';
    for (var i = 1; i < E.N; i++) gl += 'M' + i * U + ' 0V' + S + 'M0 ' + i * U + 'H' + S;
    s += layer('gridl', gl) + '<rect class="midl" x="200" y="200" width="300" height="300"/>';
    E.EXITS.forEach(function (x, i) {
      edge[x.c] = 1;
      var cx = (x.c % 7) * U + 50, cy = (x.c / 7 | 0) * U + 50, dx = [0, 1, 0, -1][x.d], dy = [-1, 0, 1, 0][x.d];
      var a = (cx + dx * 50) + ',' + (cy + dy * 50), b = (cx + dx * 66) + ',' + (cy + dy * 66), d = 'M' + a + 'L' + b;
      s += '<g class="exit t">' + (x.t === 'R' ? layer('r1', d) + layer('r2', d) + layer('r3', d) : layer('p0', d) + layer('p1', d) + layer('p2', d)) + flower(cx + dx * 76, cy + dy * 76, on[i]) + '</g>';
    });
    var cells = '';
    for (var c = 0; c < 49; c++) {
      var x = c % 7 * U, y = (c / 7 | 0) * U, t = grid[c], g = opt.ghost && opt.ghost.c === c ? opt.ghost : null, inner = '';
      var legal = opt.legal && opt.legal[c], mine = opt.mine && opt.mine.indexOf(c) >= 0;
      if (g) inner += '<rect class="sel" x="3" y="3" width="94" height="94" rx="8"/>' + tile(g.id, g.o, { ghost: 1 });
      else if (t) {
        inner += (mine ? '<rect class="mine" x="4" y="4" width="92" height="92" rx="8"/>' : '') + tile(t.id, t.o, { wet: wet[c] });
        if (t.r) inner += '<text class="rn" x="13" y="24">' + t.r + '</text>';
      } else if (legal) inner += '<rect class="legal" x="6" y="6" width="88" height="88" rx="10"/><circle class="ldot" cx="50" cy="50" r="9"/>';
      if (opt.focus && opt.focus.indexOf(c) >= 0) inner += '<rect class="foc" x="5" y="5" width="90" height="90" rx="8"/>';
      cells += '<g class="cell" data-c="' + c + '" transform="translate(' + x + ' ' + y + ')"' +
        (opt.live ? ' role="button" aria-label="' + describe(c, t, g, legal, opt.leaks || [], on) + '" tabindex="' + (legal || mine || g ? 0 : -1) + '"' : '') +
        (opt.read && (t || edge[c]) ? ' role="img" aria-label="' + describe(c, t, null, 0, opt.leaks || [], on) + '"' : '') +
        '><rect class="hit" width="100" height="100"/>' + inner + '</g>';
    }
    s += cells;
    (opt.leaks || []).forEach(function (l) {
      var x = l.c % 7 * U + PT[l.d][0], y = (l.c / 7 | 0) * U + PT[l.d][1];
      s += '<g class="leak' + (l.dead ? ' dead' : '') + '" transform="translate(' + x + ' ' + y + ')"><path d="M0-15L15 12H-15Z"/><path class="ex" d="M0-6V3M0 7V8"/></g>';
    });
    var V = S + RIM * 2;
    return '<svg class="board" viewBox="' + -RIM + ' ' + -RIM + ' ' + V + ' ' + V + '"' + (opt.live ? ' role="group" aria-label="浮岛棋盘"' : ' role="' + (opt.read ? 'group' : 'img') + '" aria-label="' + (opt.label || '水路图') + '"') + '>' + s + '</svg>';
  }
  window.Art = { tile: tile, icon: icon, board: board, flower: flower };
})();
