/*
 * 第5章原创互动：HS-SPME–GC-FID 测定水中痕量苯酚的温时实验设计。
 *
 * 数据是依据一个公开的二次教学曲面生成的合成数据，只用于练习：
 *   实验设计 -> 读出交互 -> 补轴点 -> 按新目标选条件。
 * 不连接仪器、不上传答案；学习记录只保存在当前浏览器。
 *
 * 同源数值模型同时导出给 Node 回归测试（module.exports）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IAC_CH05 = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'iac-interactive-v1:ch05-extraction-design';
  var TEMP_LOW = 40, TEMP_CENTER = 55, TEMP_HIGH = 70;
  var TIME_LOW = 10, TIME_CENTER = 20, TIME_HIGH = 30;

  // 二次生成曲面的系数，顺序为 [截距, T, t, T×t, T², t²]（编码变量 A、B）。
  var TRUE_BETA = [69, -0.5, 8.5, -6.5, -6, -3.5];
  var INITIAL_STAGE = 'initial';
  var AUGMENT_STAGE = 'augment';

  var OBSERVATIONS = [
    { id: 'F1', temperature: 40, time: 10, recovery: 45.0, stage: INITIAL_STAGE, role: '角点' },
    { id: 'F2', temperature: 70, time: 10, recovery: 57.0, stage: INITIAL_STAGE, role: '角点' },
    { id: 'F3', temperature: 40, time: 30, recovery: 75.0, stage: INITIAL_STAGE, role: '角点' },
    { id: 'F4', temperature: 70, time: 30, recovery: 61.0, stage: INITIAL_STAGE, role: '角点' },
    { id: 'C1', temperature: 55, time: 20, recovery: 68.0, stage: INITIAL_STAGE, role: '中心重复' },
    { id: 'C2', temperature: 55, time: 20, recovery: 69.0, stage: INITIAL_STAGE, role: '中心重复' },
    { id: 'C3', temperature: 55, time: 20, recovery: 70.0, stage: INITIAL_STAGE, role: '中心重复' },
    { id: 'A1', temperature: 40, time: 20, recovery: 63.5, stage: AUGMENT_STAGE, role: '温度轴点' },
    { id: 'A2', temperature: 70, time: 20, recovery: 62.5, stage: AUGMENT_STAGE, role: '温度轴点' },
    { id: 'A3', temperature: 55, time: 10, recovery: 57.0, stage: AUGMENT_STAGE, role: '时间轴点' },
    { id: 'A4', temperature: 55, time: 30, recovery: 74.0, stage: AUGMENT_STAGE, role: '时间轴点' }
  ];

  var TRANSFER_CANDIDATES = [
    { id: 'cool-short', label: '(55 °C, 15 min)', temperature: 55, time: 15 },
    { id: 'balanced-short', label: '(60 °C, 16 min)', temperature: 60, time: 16 },
    { id: 'hot-short', label: '(70 °C, 10 min)', temperature: 70, time: 10 },
    { id: 'cool-long', label: '(45 °C, 30 min)', temperature: 45, time: 30 }
  ];

  function round(value, digits) {
    var scale = Math.pow(10, digits == null ? 6 : digits);
    return Math.round(value * scale) / scale;
  }

  function toCoded(temperature, time) {
    return {
      A: (temperature - TEMP_CENTER) / 15,
      B: (time - TIME_CENTER) / 10
    };
  }

  function fromCoded(A, B) {
    return { temperature: TEMP_CENTER + 15 * A, time: TIME_CENTER + 10 * B };
  }

  // 生成教学曲面的真实均值；网页的反馈只用拟合模型，不把真实系数直接当成已知答案。
  function recovery(temperature, time) {
    var z = toCoded(temperature, time);
    return TRUE_BETA[0] + TRUE_BETA[1] * z.A + TRUE_BETA[2] * z.B
      + TRUE_BETA[3] * z.A * z.B + TRUE_BETA[4] * z.A * z.A + TRUE_BETA[5] * z.B * z.B;
  }

  function designRow(temperature, time, quadratic) {
    var z = toCoded(temperature, time);
    return quadratic
      ? [1, z.A, z.B, z.A * z.B, z.A * z.A, z.B * z.B]
      : [1, z.A, z.B, z.A * z.B];
  }

  function solve(matrix, rhs) {
    var n = rhs.length;
    var a = matrix.map(function (row, i) { return row.slice().concat([rhs[i]]); });
    for (var col = 0; col < n; col += 1) {
      var pivot = col;
      for (var row = col + 1; row < n; row += 1) {
        if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
      }
      if (Math.abs(a[pivot][col]) < 1e-12) throw new Error('设计矩阵奇异，参数不可辨识');
      var swap = a[col]; a[col] = a[pivot]; a[pivot] = swap;
      var scale = a[col][col];
      for (var j = col; j <= n; j += 1) a[col][j] /= scale;
      for (var r = 0; r < n; r += 1) {
        if (r === col) continue;
        var factor = a[r][col];
        if (factor === 0) continue;
        for (var c = col; c <= n; c += 1) a[r][c] -= factor * a[col][c];
      }
    }
    return a.map(function (row) { return row[n]; });
  }

  // 对给定模型列做最小二乘；返回系数、残差平方和与拟合值。
  function leastSquares(rows, terms, quadratic) {
    var p = terms.length;
    var xtx = [], xty = [];
    for (var i = 0; i < p; i += 1) {
      xtx.push(new Array(p).fill(0));
      xty.push(0);
    }
    rows.forEach(function (obs) {
      var full = [obs.recovery, obs.temperature, obs.time];
      var source = quadratic ? designRow(full[1], full[2], true) : designRow(full[1], full[2], false);
      var x = terms.map(function (term) { return source[term]; });
      for (var r = 0; r < p; r += 1) {
        xty[r] += x[r] * obs.recovery;
        for (var c = 0; c < p; c += 1) xtx[r][c] += x[r] * x[c];
      }
    });
    var beta = solve(xtx, xty);
    var residuals = rows.map(function (obs) {
      var z = toCoded(obs.temperature, obs.time);
      var source = quadratic
        ? [1, z.A, z.B, z.A * z.B, z.A * z.A, z.B * z.B]
        : [1, z.A, z.B, z.A * z.B];
      var fitted = terms.reduce(function (sum, term, j) { return sum + beta[j] * source[term]; }, 0);
      return obs.recovery - fitted;
    });
    return { beta: beta, residuals: residuals, sse: residuals.reduce(function (s, e) { return s + e * e; }, 0) };
  }

  function matrixRank(matrix) {
    var a = matrix.map(function (row) { return row.slice(); });
    var rows = a.length, cols = rows ? a[0].length : 0, rank = 0;
    for (var col = 0; col < cols && rank < rows; col += 1) {
      var pivot = rank;
      for (var r = rank + 1; r < rows; r += 1) {
        if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
      }
      if (Math.abs(a[pivot][col]) < 1e-10) continue;
      var swap = a[rank]; a[rank] = a[pivot]; a[pivot] = swap;
      var scale = a[rank][col];
      for (var c = col; c < cols; c += 1) a[rank][c] /= scale;
      for (var r2 = 0; r2 < rows; r2 += 1) {
        if (r2 === rank) continue;
        var factor = a[r2][col];
        for (var c2 = col; c2 < cols; c2 += 1) a[r2][c2] -= factor * a[rank][c2];
      }
      rank += 1;
    }
    return rank;
  }

  function fitSimplified() {
    var corners = OBSERVATIONS.filter(function (o) { return o.role === '角点'; });
    var source = corners.map(function (o) {
      var z = toCoded(o.temperature, o.time);
      return { A: z.A, B: z.B, recovery: o.recovery };
    });
    var effects = {};
    function at(temp, time) {
      return corners.find(function (o) { return o.temperature === temp && o.time === time; }).recovery;
    }
    effects.tempAtShort = at(70, 10) - at(40, 10);
    effects.tempAtLong = at(70, 30) - at(40, 30);
    effects.timeAtLow = at(40, 30) - at(40, 10);
    effects.timeAtHigh = at(70, 30) - at(70, 10);
    effects.averageTemp = (effects.tempAtShort + effects.tempAtLong) / 2;
    effects.averageTime = (effects.timeAtLow + effects.timeAtHigh) / 2;
    effects.interaction = (effects.tempAtLong - effects.tempAtShort) / 4;
    effects.cornerMean = source.reduce(function (s, x) { return s + x.recovery; }, 0) / source.length;
    effects.betaA = effects.averageTemp / 2;
    effects.betaB = effects.averageTime / 2;
    var centers = OBSERVATIONS.filter(function (o) { return o.role === '中心重复'; });
    var centerValues = centers.map(function (o) { return o.recovery; });
    effects.centerMean = centerValues.reduce(function (s, y) { return s + y; }, 0) / centerValues.length;
    effects.centerValues = centerValues;
    effects.centerGap = effects.centerMean - effects.cornerMean;
    effects.centerSd = Math.sqrt(centerValues.reduce(function (s, y) {
      return s + (y - effects.centerMean) * (y - effects.centerMean);
    }, 0) / (centerValues.length - 1));
    effects.initialRank = matrixRank(OBSERVATIONS.filter(function (o) { return o.stage === INITIAL_STAGE; })
      .map(function (o) { return designRow(o.temperature, o.time, true); }));
    effects.cornersOnlyRank = matrixRank(corners.map(function (o) { return designRow(o.temperature, o.time, false); }));
    return effects;
  }

  function fitFull() {
    var fit = leastSquares(OBSERVATIONS, [0, 1, 2, 3, 4, 5], true);
    fit.rank = matrixRank(OBSERVATIONS.map(function (o) { return designRow(o.temperature, o.time, true); }));
    return fit;
  }

  function predict(beta, temperature, time) {
    var z = toCoded(temperature, time);
    if (beta.length === 4) {
      return beta[0] + beta[1] * z.A + beta[2] * z.B + beta[3] * z.A * z.B;
    }
    return beta[0] + beta[1] * z.A + beta[2] * z.B + beta[3] * z.A * z.B
      + beta[4] * z.A * z.A + beta[5] * z.B * z.B;
  }

  function stationary(beta) {
    var det = 4 * beta[4] * beta[5] - beta[3] * beta[3];
    if (Math.abs(det) < 1e-12) return null;
    var A = (-2 * beta[5] * beta[1] + beta[3] * beta[2]) / det;
    var B = (beta[3] * beta[1] - 2 * beta[4] * beta[2]) / det;
    var actual = predict(beta, fromCoded(A, B).temperature, fromCoded(A, B).time);
    return { A: A, B: B, temperature: fromCoded(A, B).temperature, time: fromCoded(A, B).time, predicted: actual, inside: Math.abs(A) <= 1 && Math.abs(B) <= 1 };
  }

  // 在考察域 A,B∈[-1,1] 内找最大预测值：检查内点、四条边的顶点与四角。
  function constrainedMaximum(beta) {
    var candidates = [];
    var stat = stationary(beta);
    function add(A, B) {
      if (A < -1 - 1e-10 || A > 1 + 1e-10 || B < -1 - 1e-10 || B > 1 + 1e-10) return;
      var physical = fromCoded(Math.max(-1, Math.min(1, A)), Math.max(-1, Math.min(1, B)));
      candidates.push({ A: A, B: B, temperature: physical.temperature, time: physical.time, predicted: predict(beta, physical.temperature, physical.time) });
    }
    if (stat && stat.inside) add(stat.A, stat.B);
    [-1, 1].forEach(function (B) {
      add(-1, B); add(1, B);
      var vertexA = -(beta[1] + beta[3] * B) / (2 * beta[4]);
      add(vertexA, B);
    });
    [-1, 1].forEach(function (A) {
      add(A, -1); add(A, 1);
      var vertexB = -(beta[2] + beta[3] * A) / (2 * beta[5]);
      add(A, vertexB);
    });
    candidates.sort(function (x, y) { return y.predicted - x.predicted; });
    return candidates[0];
  }

  function transfer(beta, target) {
    return TRANSFER_CANDIDATES.map(function (item) {
      var value = predict(beta, item.temperature, item.time);
      return Object.assign({}, item, { predicted: value, meets: value >= target });
    });
  }

  // 固定温度后按 B 解二次方程。某些温度会在两个不同的时间达到同一回收率。
  function timesAtTarget(beta, temperature, target) {
    var A = toCoded(temperature, TIME_CENTER).A;
    var a = beta[5], b = beta[2] + beta[3]*A;
    var c = beta[0] + beta[1]*A + beta[4]*A*A - target;
    var disc = b*b - 4*a*c;
    if (disc < 0) return [];
    if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? [] : [TIME_CENTER - 10*c/b];
    return [(-b - Math.sqrt(disc))/(2*a), (-b + Math.sqrt(disc))/(2*a)]
      .map(function (B) { return TIME_CENTER + 10*B; });
  }

  function fastest(beta, target) {
    var eligible = transfer(beta, target).filter(function (item) { return item.meets; });
    eligible.sort(function (a,b) { return a.time - b.time || a.temperature - b.temperature; });
    return eligible[0] || null;
  }

  /*
   * ---------- Browser interaction ----------
   * 只使用原生 button / aria-live，不依赖第三方库或网络。
   */
  function render(root) {
    if (typeof document === 'undefined') return;
    var initial = { choices: {} };
    var state = readState(initial);
    if (!state.choices || typeof state.choices !== 'object') state.choices = {};
    var reduction = fitSimplified();
    var fullFit = fitFull();
    var optimum = constrainedMaximum(fullFit.beta);
    var target = 65;
    var quickest = fastest(fullFit.beta, target);

    var DESIGN_OPTIONS = [
      { id: 'center', title: '中心七连测', detail: '七次都在 (55 °C, 20 min)，只考察重复性。', feedback: '七个读数都在同一点，因素没有变化：斜率、交互都不可估计。它只能告诉我们中心条件下独立萃取的重复性，不能回答“温度或时间是否影响萃取”。', ok: false },
      { id: 'star', title: '单因素星形扫描', detail: '中心三次；另在 t=20 min 改变温度、在 T=55 °C 改变时间。', feedback: '每次只动一个因素，任何非中心点的 A×B 都等于 0，交互列全为零。若温度效应会随萃取时间改变方向，这个设计看不见。', ok: false },
      { id: 'temp-only', title: '温度两端各三次，中心一次', detail: '只在 t=20 min 取 40 °C 与 70 °C，各重复三次。', feedback: '非中心点全部固定在 t=20 min：能估计温度局部效应，却没有时间变化，也没有温度×时间组合，时间和交互都不可估计。', ok: false },
      { id: 'full', title: '四个角点 + 中心三次', detail: '在 (40,10)、(70,10)、(40,30)、(70,30) 各测一次；中心 (55,20) 测三次。', feedback: '正确。四个角点组成 2² 全析因，可估计两个主效应及交互。每个角点只测一次，无法单独估计纯误差。中心三次独立萃取提供 2 个纯误差自由度，中心均值与四角均值之差可用于检查曲率。', ok: true }
    ];
    var INTERPRET_OPTIONS = [
      { id: 'average', title: '温度平均效应 −1：升温总会让回收率略降。', feedback: '−1 是 +12 与 −14 的平均，不是每个时间下的效应。固定 t=10 min 时升温升到 57；固定 t=30 min 时升温降到 61。把条件效应当成固定常数正是交互要提醒的错误。', ok: false },
      { id: 'signs', title: 't=30 min 时两种温度的差异只来自时间，与温度无关。', feedback: 't=10 min 时 T 从 40→70 的差异是 +12；t=30 min 时是 −14。温度效应随 t 改变，二者存在交互。时间效应也从 +30 降到 +4；只看平均值会掩盖这种依赖。', ok: false },
      { id: 'conditional', title: '温度效应在短时为 +12、长时为 −14；交互系数 −6.5，中心均值比四角双线性模型预测高 9.5。', feedback: '正确。四个角点拟合为 59.5 − 0.5A + 8.5B − 6.5AB；在中心预测 59.5，而中心实测均值 69.0，弯曲差 +9.5。中心样本标准差 1.0、纯误差自由度 2。此时仍不能把 A² 与 B² 的系数分开。', ok: true },
      { id: 'all-effects', title: '中心均值高 9.5，说明时间效应不显著，只需保留温度。', feedback: '中心均值高提示弯曲，不是“时间不显著”。时间的条件效应是 +30（40 °C）和 +4（70 °C），显然不能删去；应补轴点估计弯曲，而不是删因素。', ok: false }
    ];
    var AUGMENT_OPTIONS = [
      { id: 'repeat-best', title: '在最高点 (40 °C, 30 min) 再测四次', feedback: '重复最高点只会把它的均值估得更准；A² 与 B² 两列在已有五种条件上仍完全相同，二次项系数之和可估，单独两个弯曲系数不可估，无法唯一预测 A² ≠ B² 处的响应。', ok: false },
      { id: 'axial', title: '补四个轴点：(40,20)、(70,20)、(55,10)、(55,30)', feedback: '正确。四个轴点在中心坐标轴上各只改变一个因素，使 A² 与 B² 两列不再相同。七条初始记录加四个轴点组成 α=1 的面心中心复合设计（CCD），共 11 次实验、9 种不同条件，可估计 6 个模型参数。只加一个合适的轴点就能使矩阵满秩，四个轴点还能对称覆盖两轴。', ok: true },
      { id: 'center-more', title: '在中心 (55 °C, 20 min) 再测四次', feedback: '更多中心重复能更精确地估计纯误差与弯曲“总量”，但每个点仍满足 A²=B²：设计秩停在 5，两个平方项依然混叠。纯误差再准也不能代替轴点提供的信息。', ok: false },
      { id: 'near-best', title: '只在最高点附近约 (47,28) 测四次', feedback: '(47,28) 满足 A² ≠ B²，单加这一个点就能使矩阵满秩。但把四次预算都集中在局部，不能对称覆盖两个方向。', ok: false }
    ];
    var TRANSFER_OPTIONS = transfer(fullFit.beta, target).map(function (item) {
      var ok = quickest && item.id === quickest.id;
      var text = '预测回收率 ' + item.predicted.toFixed(3) + '%。';
      if (!item.meets) {
        text += '即使用时较短，点预测仍低于 ' + target + '% 的要求。请先排除未过线的条件。';
      } else if (!ok) {
        text += '达到预测阈值，但还有耗时更短的合格候选。快速筛查优先比较萃取时间。';
      } else {
        var gap = item.predicted - target;
        text += '这是所列达标候选中萃取时间最短的条件。高出阈值 ' + gap.toFixed(3) + ' 个百分点。';
        if (gap < reduction.centerSd) text += '该差值小于中心重复的样本标准差，不能据此认定方法已经达标。';
        text += '需独立制样并按预先规定的标准确认。';
      }
      return { id: item.id, title: item.label + '　预测 ' + round(item.predicted, 1) + '%', feedback: text, ok: ok };
    });
    if (!quickest) {
      TRANSFER_OPTIONS.push({ id: 'none', title: '没有符合要求的候选', ok: true,
        feedback: '所有点预测都低于阈值，应重新评估候选范围。' });
    }
    var STAGES = [
      { key: 'design', n: '1', title: '先排七次实验', question: '你负责水样中痕量苯酚的顶空固相微萃取条件筛选。本轮只有七个进样位，想用最少的实验判断温度与时间是否相互影响。你选哪一种排法？', options: DESIGN_OPTIONS },
      { key: 'interpret', n: '2', title: '从七条记录读出关系', question: '四个角点得到 45、57、75、61%，中心三次为 68、69、70%。哪一个判断同时尊重了条件效应、交互与曲率证据？', options: INTERPRET_OPTIONS },
      { key: 'augment', n: '3', title: '再给四个进样位，怎样增广？', question: '中心均值高出 9.5 个百分点，提示需要考察曲率。现有四次预算，目标是分开估计平方项，并在两条轴线上对称覆盖考察域。怎样补点？', options: AUGMENT_OPTIONS },
      { key: 'transfer', n: '4', title: '改换目标，再选一个条件', question: '现在目标改为快速筛查：要求模型预测的萃取回收率≥65%，并在所给候选中用时最短。你会点哪一种？', options: TRANSFER_OPTIONS }
    ];
    var keys = STAGES.map(function (stage) { return stage.key; });

    function readState(fallback) {
      try {
        var raw = window.localStorage.getItem(STORAGE_KEY);
        return raw ? Object.assign({}, fallback, JSON.parse(raw)) : fallback;
      } catch (error) { return fallback; }
    }
    function saveState() {
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (error) { /* file:// 或隐私模式下也可继续 */ }
    }
    function clearState() {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch (error) { /* 忽略 */ }
    }
    function isSolved(key) {
      var list = key === 'design' ? DESIGN_OPTIONS : key === 'interpret' ? INTERPRET_OPTIONS : key === 'augment' ? AUGMENT_OPTIONS : TRANSFER_OPTIONS;
      return list.some(function (option) { return option.id === state.choices[key] && option.ok; });
    }
    function doneCount() { return keys.filter(isSolved).length; }
    function unlocked(key) {
      var index = keys.indexOf(key);
      return index === 0 || keys.slice(0, index).every(isSolved);
    }
    function feedbackBox(type, title, body) {
      return '<div class="lab-feedback lab-feedback--' + type + '" role="status" aria-live="polite"><strong>' + title + '</strong><p>' + body + '</p></div>';
    }
    function progressDots(current, total) {
      var dots = '';
      for (var i = 0; i < total; i += 1) dots += '<span class="lab-progress-dot ' + (i < current ? 'is-done' : '') + '" aria-hidden="true"></span>';
      return dots;
    }
    function esc(value) {
      return String(value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function optionMarkup(stage, option) {
      var selected = state.choices[stage.key] === option.id;
      var classes = 'lab-option' + (selected ? ' ' + (option.ok ? 'is-correct' : 'is-incorrect') : '');
      var letter = 'ABCDEFGH'[stage.options.indexOf(option)];
      return '<button type="button" class="' + classes + '" data-action="ch05-choose" data-stage="' + stage.key + '" data-value="' + option.id + '"' + (!unlocked(stage.key) ? ' disabled' : '') + '>'
        + '<span class="lab-option-letter">' + letter + '</span><span><strong>' + option.title + '</strong><small>' + (option.detail || '') + '</small></span></button>';
    }
    function feedbackFor(stage) {
      var chosen = state.choices[stage.key];
      if (!chosen) return '';
      var list = stage.key === 'design' ? DESIGN_OPTIONS : stage.key === 'interpret' ? INTERPRET_OPTIONS : stage.key === 'augment' ? AUGMENT_OPTIONS : TRANSFER_OPTIONS;
      var option = list.find(function (item) { return item.id === chosen; });
      return option ? feedbackBox(option.ok ? 'success' : 'warning', option.ok ? '判断成立' : '这个选择漏掉了什么？', option.feedback) : '';
    }
    function cornerChart() {
      // 只用四个角点；中心证据放在旁边的数值卡里，避免把 t=20 的中心误画到 t=30 的线上。
      var W = 560, H = 300, left = 56, right = 36, top = 24, bottom = 46;
      var x = function (T) { return left + (T - 40) / 30 * (W - left - right); };
      var y = function (v) { return top + (80 - v) / 40 * (H - top - bottom); };
      var grid = [40, 50, 60, 70, 80].map(function (v) {
        return '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="extract-grid"/><text x="' + (left - 9) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="extract-axis">' + v + '</text>';
      }).join('');
      var xTicks = [40, 55, 70].map(function (v) {
        return '<text x="' + x(v) + '" y="' + (H - 20) + '" text-anchor="middle" class="extract-axis">' + v + '</text>';
      }).join('');
      function line(t, style, values) {
        var a = values[0], b = values[1];
        return '<line x1="' + x(40) + '" y1="' + y(a) + '" x2="' + x(70) + '" y2="' + y(b) + '" class="' + style + '"/>';
      }
      function point(T, v, color, labelDx, labelDy) {
        return '<circle cx="' + x(T) + '" cy="' + y(v) + '" r="6" fill="' + color + '"/><text x="' + (x(T) + labelDx) + '" y="' + (y(v) + labelDy) + '" class="extract-point-label">' + v + '</text>';
      }
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="extract-svg" role="img" aria-label="温度对萃取回收率的条件效应：10分钟从45升到57，30分钟从75降到61">'
        + grid + xTicks
        + '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + (H - bottom) + '" y2="' + (H - bottom) + '" class="extract-axis-line"/>'
        + '<line x1="' + left + '" x2="' + left + '" y1="' + top + '" y2="' + (H - bottom) + '" class="extract-axis-line"/>'
        + '<text x="' + (left + (W - left) / 2) + '" y="' + (H - 3) + '" text-anchor="middle" class="extract-axis-title">萃取温度 T / °C</text>'
        + '<text x="8" y="16" class="extract-axis-title">回收率 / %</text>'
        + line(10, 'extract-line-teal', [45, 57]) + line(30, 'extract-line-orange extract-dash', [75, 61])
        + point(40, 45, '#0b7a75', -24, 4) + point(70, 57, '#0b7a75', 10, 4)
        + point(40, 75, '#b5522f', -24, 4) + point(70, 61, '#b5522f', 10, 4)
        + '<g class="extract-legend"><line x1="300" x2="335" y1="10" y2="10" class="extract-line-teal"/><text x="342" y="14">t=10 min</text><line x1="427" x2="462" y1="10" y2="10" class="extract-line-orange extract-dash"/><text x="469" y="14">t=30 min</text></g>'
        + '</svg>';
    }
    function observedTable(which) {
      var rows = which === 'initial'
        ? OBSERVATIONS.filter(function (o) { return o.stage === INITIAL_STAGE; })
        : OBSERVATIONS.filter(function (o) { return o.stage === AUGMENT_STAGE; });
      return '<div class="extract-table-wrap"><table class="extract-table"><caption>' + (which === 'initial' ? '初始七次：四角点 + 三次中心' : '增广四次：四个轴点（α=1）') + '</caption><thead><tr><th>编号</th><th>温度 / °C</th><th>时间 / min</th><th>回收率 / %</th><th>角色</th></tr></thead><tbody>'
        + rows.map(function (o) { return '<tr><td>' + o.id + '</td><td>' + o.temperature + '</td><td>' + o.time + '</td><td>' + o.recovery.toFixed(1) + '</td><td>' + o.role + '</td></tr>'; }).join('')
        + '</tbody></table></div>';
    }
    function evidenceAfterDesign() {
      return '<div class="extract-evidence">' + cornerChart() + '<div class="extract-fact-grid">'
        + '<div class="extract-fact"><small>固定 t=10 min</small><strong>T：40→70 °C　45→57%</strong><span>温度效应 +12</span></div>'
        + '<div class="extract-fact extract-fact--warm"><small>固定 t=30 min</small><strong>T：40→70 °C　75→61%</strong><span>温度效应 −14</span></div>'
        + '<div class="extract-fact"><small>四个角点的均值</small><strong>59.5%</strong><span>只有角点时，双线性模型在中心预测 59.5</span></div>'
        + '<div class="extract-fact extract-fact--violet"><small>中心 (55,20) 三次</small><strong>68、69、70 → 均值 69.0</strong><span>差 +9.5；s=1.0，df=2</span></div>'
        + '</div></div>' + observedTable('initial');
    }
    // 探索点与第四关的四个固定候选分别处理。
    function surfaceMarkup() {
      return '<section class="extract-surface" aria-label="二次响应面探索">'
        + '<h5>温度和时间怎样影响预测回收率？</h5>'
        + '<p>拖动滑块或点击图内位置。虚线标出 65% 等值线，白圈表示当前条件，星号表示域内预测最高点。</p>'
        + '<canvas width="1120" height="712" aria-label="温度与时间的预测回收率热力图，数值也可通过下方滑块读取"></canvas>'
        + '<div class="extract-controls">'
        + '<label>温度 <output data-reading="T"></output><input data-control="T" type="range" min="40" max="70" step="0.25"></label>'
        + '<label>时间 <output data-reading="t"></output><input data-control="t" type="range" min="10" max="30" step="0.1"></label></div>'
        + '<output class="extract-reading" aria-live="polite"></output>'
        + '<div class="lab-actions"><button class="lab-secondary" type="button" data-action="ch05-max">查看域内最高点</button>'
        + '<button class="lab-secondary" type="button" data-action="ch05-center">回到中心</button></div>'
        + '<p>这是合成数据的模型预测。下题只比较题目列出的四个候选，不在整张图上搜索。</p></section>';
    }

    var probe = { temperature: TEMP_CENTER, time: TIME_CENTER };
    var background;
    function mountSurface() {
      var panel = root.querySelector('.extract-surface');
      if (!panel) return;
      var plot = panel.querySelector('canvas'), ctx = plot.getContext('2d');
      var T = panel.querySelector('[data-control="T"]'), t = panel.querySelector('[data-control="t"]');
      var x = 58, y = 24, w = 474, h = 218;
      var px = function (value) { return x + (value - 40) / 30 * w; };
      var py = function (value) { return y + (30 - value) / 20 * h; };
      var calc = function (i, j) { return predict(fullFit.beta, 40 + 30 * i / w, 30 - 20 * j / h); };
      function paintBackground() {
        var layer = document.createElement('canvas');
        layer.width = plot.width;
        layer.height = plot.height;
        var g = layer.getContext('2d');
        g.scale(2, 2);
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 560, 356);
        // 图例和热力图共用 40% 至 80% 的连续色带。
        var colors = ['#f4d995', '#a3dbbe', '#3caca6', '#24658c', '#172952'];
        var gradient = g.createLinearGradient(x, 0, x + w, 0);
        colors.forEach(function (c, i) { gradient.addColorStop(i / 4, c); });
        g.fillStyle = gradient;
        g.fillRect(x, 300, w, 13);
        var palette = g.getImageData(x*2, 602, w*2, 1).data;
        var grid = g.createImageData(w, h);
        for (var i = 0; i < w; i++) {
          for (var j = 0; j < h; j++) {
            var value = calc(i, j);
            var color = Math.max(0, Math.min(w*2-1, Math.round((value-40)/40 * (w*2-1)))) * 4;
            grid.data.set(palette.subarray(color, color+4), (j*w+i)*4);
          }
        }
        var raster = document.createElement('canvas');
        raster.width = w; raster.height = h;
        raster.getContext('2d').putImageData(grid, 0, 0);
        g.drawImage(raster, x, y, w, h);
        // 同时画出两个根，防止高温下的等值线在转弯处中断。
        g.save();
        g.beginPath();
        g.rect(x, y, w, h);
        g.clip();
        g.beginPath();
        [0, 1].forEach(function (branch) {
          var drawing = false;
          for (var k = 0; k <= w*4; k++) {
            var roots = timesAtTarget(fullFit.beta, 40 + 30*k/(4*w), target);
            if (branch >= roots.length) { drawing = false; continue; }
            var tx = x+k/4, ty = py(roots[branch]);
            if (drawing) g.lineTo(tx,ty);
            else g.moveTo(tx,ty);
            drawing = true;
          }
        });
        g.setLineDash([6,4]);
        g.lineWidth = 2.5;
        g.strokeStyle = '#fff';
        g.stroke();
        g.restore();
        g.font = '16px system-ui, sans-serif';
        g.fillStyle = '#23465d';
        g.textAlign = 'center';
        [40, 50, 60, 70].forEach(function (v) { g.fillText(v, px(v), y+h+20); });
        [10, 15, 20, 25, 30].forEach(function (v) { g.fillText(v, x-19, py(v)+5); });
        g.fillText('温度 / °C', x+w/2, 285);
        g.save(); g.translate(15, y+h/2); g.rotate(-Math.PI/2); g.fillText('时间 / min', 0, 0); g.restore();
        [40, 50, 60, 70, 80].forEach(function (v) { g.fillText(v+'%', x+w*(v-40)/40, 335); });
        g.font = 'bold 25px sans-serif';
        g.lineWidth = 2;
        g.strokeStyle = '#153654';
        g.strokeText('★', px(optimum.temperature), py(optimum.time)+8);
        g.fillStyle = '#ffcd4c';
        g.fillText('★', px(optimum.temperature), py(optimum.time)+8);
        return layer;
      }
      ctx.scale(2, 2);
      if (!background) background = paintBackground();
      function update(temp, time) {
        T.value = temp; t.value = time;
        probe = { temperature: Number(T.value), time: Number(t.value) };
        var value = predict(fullFit.beta, probe.temperature, probe.time);
        panel.querySelector('[data-reading="T"]').textContent = T.value + ' °C';
        panel.querySelector('[data-reading="t"]').textContent = t.value + ' min';
        panel.querySelector('.extract-reading').textContent = '预测回收率 ' + value.toFixed(3) + '%，'
          + (value >= target ? '达到' : '低于') + ' 65% 阈值，差值为 '
          + (value > target ? '+' : '') + (value-target).toFixed(3) + ' 个百分点。';
        ctx.drawImage(background, 0, 0, 560, 356);
        ctx.beginPath();
        ctx.arc(px(probe.temperature), py(probe.time), 10, 0, 2*Math.PI);
        ctx.lineWidth = 5; ctx.strokeStyle = '#153654'; ctx.stroke();
        ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
      }
      T.oninput = t.oninput = function () { update(T.value, t.value); };
      plot.onclick = function (ev) {
        var rect = plot.getBoundingClientRect();
        var i = (ev.clientX - rect.left) * 560 / rect.width - x;
        var j = (ev.clientY - rect.top) * 356 / rect.height - y;
        if (i >= 0 && i <= w && j >= 0 && j <= h) update(40+30*i/w, 30-20*j/h);
      };
      panel.querySelector('[data-action="ch05-max"]').onclick = function () { update(optimum.temperature, optimum.time); };
      panel.querySelector('[data-action="ch05-center"]').onclick = function () { update(TEMP_CENTER, TIME_CENTER); };
      update(probe.temperature, probe.time);
    }

    function resultAfterAugment() {
      var b = fullFit.beta;
      var stat = stationary(b);
      return '<div class="extract-result"><p class="lab-eyebrow">把十一次记录放在一起：完整二次模型</p>'
        + '<div class="extract-equation">R̂ = ' + b.map(function (v, i) {
          var sign = v < 0 ? ' − ' : (i ? ' + ' : '');
          return sign + Math.abs(v).toFixed(2) + ['', 'A', 'B', 'AB', 'A²', 'B²'][i];
        }).join('') + '</div>'
        + '<p><code>A=(T−55)/15</code>，<code>B=(t−20)/10</code>；设计秩 <strong>' + fullFit.rank + '</strong>，残差平方和约 <strong>' + fullFit.sse.toFixed(6) + '</strong>。各系数可以分开了，不再只是“弯曲之和”。</p>'
        + '<div class="extract-fact-grid"><div class="extract-fact"><small>无约束驻点</small><strong>T≈' + stat.temperature.toFixed(2) + ' °C，t≈' + stat.time.toFixed(2) + ' min</strong><span>在考察域外，不能直接采用</span></div>'
        + '<div class="extract-fact extract-fact--warm"><small>考察域内的二次模型最大值</small><strong>' + optimum.predicted.toFixed(2) + '%</strong><span>T=' + optimum.temperature.toFixed(2) + ' °C，t=' + optimum.time.toFixed(2) + ' min（在上边界 t=30）</span></div></div>'
        + observedTable('augment') + surfaceMarkup()
        + '<p class="extract-caution"><strong>边界提醒：</strong>在考察域内，模型的最大值位于时间上边界。不同温度下延长时间的效果可能不同；它没有告诉我们 30 min 以后会怎样。要探索更长萃取或证明推荐稳健，必须在独立样品、随机顺序和预先规定的判据下确认。</p></div>';
    }
    function finalSummary() {
      if (!isSolved('transfer')) return '';
      var message = quickest
        ? '所列候选中达到阈值且时间最短的是 ' + quickest.label + '，仅高出阈值 '
          + (quickest.predicted-target).toFixed(3) + ' 个百分点，需独立确认。'
        : '所列候选均未达到预测阈值。';
      return '<section class="lab-transfer"><p class="lab-eyebrow">完成记录</p><h4>四个判断怎样连成一句话</h4>'
        + '<p>先用 <strong>2²全析因＋中心重复</strong> 看见温度效应在 10 与 30 min 分别为 +12 与 −14，并发现中心均值比四角模型预测高 9.5 个百分点。再用 <strong>四个轴点</strong> 把 α=1 的中心复合设计补齐，分别估计出 −6.00 与 −3.50 的平方项并预测域内响应面。目标改成快速筛查后，' + message + '</p>'
        + '<div class="lab-actions"><button type="button" class="lab-secondary" data-action="ch05-export">导出本次记录 JSON</button></div>'
        + '<p class="extract-export" role="status" aria-live="polite"></p></section>';
    }
    function draw() {
      var done = doneCount();
      var stagesHtml = STAGES.map(function (stage, index) {
        var open = unlocked(stage.key);
        var solved = isSolved(stage.key);
        var evidence = '';
        if (stage.key === 'interpret' && isSolved('design')) evidence = evidenceAfterDesign();
        if (stage.key === 'augment' && solved) evidence = resultAfterAugment();
        return '<section class="lab-stage extract-stage' + (open ? '' : ' is-locked') + '" data-extract-stage="' + stage.key + '" aria-labelledby="extract-stage-' + stage.key + '">'
          + '<div class="lab-stage-number" aria-hidden="true">' + (solved ? '✓' : stage.n) + '</div><div class="lab-stage-content">'
          + '<p class="lab-stage-kicker">决策 ' + stage.n + ' / 4</p><h4 id="extract-stage-' + stage.key + '">' + stage.title + '</h4>'
          + '<p>' + (open ? stage.question : '先完成上一步，再来到这一关。') + '</p>'
          + '<div class="lab-option-grid">' + (open ? stage.options.map(function (option) { return optionMarkup(stage, option); }).join('') : '') + '</div>'
          + feedbackFor(stage) + evidence + '</div></section>';
      }).join('');
      root.innerHTML = '<section class="lab-shell extract-shell" aria-labelledby="ch05-lab-title">'
        + '<header class="lab-header"><div><p class="lab-eyebrow">互动实验 · 约 10 分钟 · 合成教学数据 · 仅本地记录</p><h3 id="ch05-lab-title">温度和时间，谁能单独调到最好？</h3>'
        + '<p>你是水质分析实验室的方法开发人员：用 HS-SPME–GC-FID 测水样中痕量苯酚的萃取回收率。七次实验后要决定下一次补什么，最后还要在目标改变时重新选条件。</p></div>'
        + '<div class="lab-progress" aria-label="已完成 ' + done + ' / 4 个决策">' + progressDots(done, 4) + '<span>' + done + ' / 4</span></div></header>'
        + '<div class="lab-brief"><strong>先抓住一个原则</strong><ul><li>所有回收率都是合成教学数据；真实实验还受基质、纤维批次、解吸与仪器漂移影响。</li><li>每个选择都会显示它保留了哪条信息、漏掉哪种效应；可换选项重试，也可随时重置。</li><li>目标是学会“用证据决定下一次实验”，不是记住某个最高回收率。</li></ul></div>'
        + '<div class="lab-actions"><button type="button" class="lab-secondary" data-action="ch05-reset">重置并重做</button></div>'
        + '<div class="lab-stage-list">' + stagesHtml + '</div>' + finalSummary()
        + '<aside class="lab-note"><strong>带回正文：</strong>主效应是平均，条件效应是固定另一因素时的高低水平差；交互检验“斜率是否随另一个因素变”；中心重复用弯曲差检查失拟；满足 A² ≠ B² 的新点能将两个平方项分开。预测最优仍须独立确认。</aside>'
        + '</section>';
      mountSurface();
    }

    root.onclick = function (event) {
      var button = event.target.closest('[data-action]');
      if (!button || !root.contains(button) || button.disabled) return;
      var action = button.getAttribute('data-action');
      if (action === 'ch05-choose') {
        var key = button.getAttribute('data-stage');
        if (!unlocked(key)) return;
        if (state.choices[key] === button.getAttribute('data-value')) return;
        state.choices[key] = button.getAttribute('data-value');
        // 修改早期答案时，后续依赖它的记录作废，避免留下矛盾的完成状态。
        var index = keys.indexOf(key);
        keys.slice(index + 1).forEach(function (later) { delete state.choices[later]; });
        saveState();
        draw();
        root.querySelector('[data-value="' + state.choices[key] + '"]').focus({ preventScroll: true });
      } else if (action === 'ch05-reset') {
        clearState();
        state = { choices: {} };
        probe = { temperature: TEMP_CENTER, time: TIME_CENTER };
        draw();
        root.querySelector('[data-stage="design"]').focus();
      } else if (action === 'ch05-export') {
        var payload = {
          lab: 'ch05-extraction-design', exportedAt: new Date().toISOString(), synthetic: true,
          choices: state.choices, complete: doneCount() === 4,
          simplified: reduction, fitted: fullFit, constrainedMaximum: optimum,
          exploredPoint: Object.assign({}, probe, { predicted: predict(fullFit.beta, probe.temperature, probe.time) }),
          transferTarget: target, fastestCandidate: quickest, transferCandidates: transfer(fullFit.beta, target)
        };
        var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = 'ch05-extraction-design-record.json';
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        var status = root.querySelector('.extract-export');
        if (status) status.textContent = '记录已生成：包含选择、模型复算与边界提醒；只含本次教学记录。';
      }
    };
    draw();
  }

  return {
    OBSERVATIONS: OBSERVATIONS,
    AXIAL_OBSERVATIONS: OBSERVATIONS.filter(function (o) { return o.stage === AUGMENT_STAGE; }),
    TRUE_BETA: TRUE_BETA,
    TRANSFER_CANDIDATES: TRANSFER_CANDIDATES,
    toCoded: toCoded,
    fromCoded: fromCoded,
    recovery: recovery,
    designRow: designRow,
    fitSimplified: fitSimplified,
    fitFull: fitFull,
    stationary: stationary,
    constrainedMaximum: constrainedMaximum,
    predict: predict,
    transfer: transfer,
    fastest: fastest,
    timesAtTarget: timesAtTarget,
    render: render
  };
}));
