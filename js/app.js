/* Teen Patti Guru: UI for the coach, quiz and rules tabs. */
(function () {
  'use strict';

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    return el;
  };
  const fmt = (n) => {
    const r = Math.round(n);
    return (r > 0 ? '+' : '') + r.toLocaleString();
  };
  const chips = (n) => Math.round(n).toLocaleString();
  const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  // ------------------------------------------------------------ worker
  let worker = null;
  let msgId = 0;
  const pending = new Map();
  try {
    worker = new Worker('js/worker.js');
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.result);
    };
    worker.onerror = () => { worker = null; };
  } catch (e) { worker = null; }

  function runAnalysis(type, state, opts) {
    if (worker) {
      return new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, type, state, opts });
      });
    }
    // fallback (e.g. opened from file://): run on the main thread after a paint
    return new Promise((resolve) => setTimeout(() => {
      resolve(type === 'seeOrBlind' ? TP.analyzeSeeOrBlind(state, opts) : TP.analyze(state, opts));
    }, 30));
  }

  // ------------------------------------------------------------ art
  function spriteCanvas(map, scale, flip) {
    return Sprites.drawSprite(document.createElement('canvas'), map, scale, flip);
  }
  function mountSprite(id, map, scale, flip) {
    const c = document.getElementById(id);
    if (c) Sprites.drawSprite(c, map, scale, flip);
  }
  Sprites.drawScene($('#scene'), 240, 90);
  mountSprite('heroGuru', Sprites.GURU, 4);
  mountSprite('heroRani', Sprites.RANI, 4, true);
  mountSprite('guru', Sprites.GURU, 6);
  mountSprite('rani', Sprites.RANI, 6);
  mountSprite('chip', Sprites.CHIP, 3);
  const villagerURL = spriteCanvas(Sprites.VILLAGER, 4).toDataURL();
  const villagerFlipURL = spriteCanvas(Sprites.VILLAGER, 4, true).toDataURL();

  function cardEl(id, opts) {
    opts = opts || {};
    if (id == null) return h('div', { class: 'card empty' + (opts.sm ? ' sm' : ''), 'aria-label': 'empty slot' });
    if (id === 'back') return h('div', { class: 'card back' + (opts.sm ? ' sm' : ''), 'aria-label': 'face-down card' });
    const r = TP.rankLabel(TP.rankOf(id));
    const s = TP.SUITS[TP.suitOf(id)];
    const red = TP.suitOf(id) === 1 || TP.suitOf(id) === 2;
    return h('div', {
      class: 'card ' + (red ? 'red' : 'black') + (opts.sm ? ' sm' : '') + (opts.deal ? ' deal' : ''),
      'aria-label': r + ' of ' + TP.SUIT_NAMES[TP.suitOf(id)],
    }, h('span', { class: 'rk' }, r), h('span', { class: 'st' }, s), h('span', { class: 'rk2' }, r));
  }

  // ------------------------------------------------------------ tabs
  $$('.tab').forEach((t) => t.addEventListener('click', () => {
    $$('.tab').forEach((x) => { x.classList.toggle('active', x === t); x.setAttribute('aria-selected', x === t); });
    $$('.panel-group').forEach((p) => p.classList.toggle('active', p.id === t.dataset.tab));
    if (t.dataset.tab === 'quiz' && !quiz.started) newQuestion();
  }));

  function segment(id, onChange) {
    const root = document.getElementById(id);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('button', root).forEach((x) => x.classList.toggle('on', x === b));
      onChange(b.dataset.v);
    });
    return () => $('button.on', root).dataset.v;
  }

  // ============================================================ VARIANT
  // classic: 3 real cards · imagine: 2 real + imagined · community: 1 own + 1 middle + imagined
  const SLOT_COUNT = { classic: 3, imagine: 2, community: 2 };
  const DEFAULT_HANDS = {
    classic: ['Ks', 'Kh', '7d'],
    imagine: ['Qs', 'Js'],
    community: ['9h', 'Jc'],
  };
  let variant = store.get('tpg.variant', 'classic');
  if (!SLOT_COUNT[variant]) variant = 'classic';
  $$('#variant button').forEach((b) => b.classList.toggle('on', b.dataset.v === variant));

  /** own cards from slots, the middle card (community only) */
  function splitSlots(slots, v) {
    if (v === 'community') return { own: [slots[0]], middle: slots[1] };
    return { own: slots.slice(), middle: null };
  }
  const variantOpts = (v, middle) => ({ variant: v, middle });

  function ghostCard(id, opts) {
    const el = id == null ? h('div', { class: 'card ghost empty-ghost' + (opts && opts.sm ? ' sm' : '') }, h('span', { class: 'st' }, '?'))
      : cardEl(id, Object.assign({}, opts));
    el.classList.add('ghost');
    el.setAttribute('title', 'imagined card');
    return h('div', { class: 'slot' }, el, h('small', {}, 'imagined'));
  }
  function labeled(el, label) { return label ? h('div', { class: 'slot' }, el, h('small', {}, label)) : el; }

  /** Render real cards (+ middle) (+ imagined card) for a hand in any variant. */
  function handView(v, own, middle, opts) {
    opts = opts || {};
    const out = [];
    if (v === 'community') {
      out.push(labeled(cardEl(own[0], opts), opts.ownLabel || 'card'));
      out.push(labeled(cardEl(middle, opts), 'middle'));
    } else {
      own.forEach((c) => out.push(cardEl(c, opts)));
    }
    if (v !== 'classic') {
      const d = opts.reveal ? TP.describeHand(own, variantOpts(v, middle)) : null;
      out.push(ghostCard(d ? d.imagined : null, { sm: opts.sm }));
    }
    return out;
  }

  // ============================================================ COACH
  const coach = { slots: [], blind: false };
  const getStyle = segment('style', () => {});
  const getTrials = segment('trials', () => {});

  function resetCoachHand() {
    coach.slots = DEFAULT_HANDS[variant].map(TP.parseCard);
  }

  function buildPicker() {
    const picker = $('#picker');
    for (let suit = 0; suit < 4; suit++) {
      for (let rank = 14; rank >= 2; rank--) {
        const id = TP.cardId(rank, suit);
        const red = suit === 1 || suit === 2;
        const b = h('button', {
          class: 'pcard' + (red ? ' red' : ''), 'data-id': id, type: 'button',
          'aria-label': TP.rankLabel(rank) + ' of ' + TP.SUIT_NAMES[suit], 'aria-pressed': 'false',
        }, TP.rankLabel(rank) + TP.SUITS[suit]);
        b.addEventListener('click', () => toggleCard(id));
        picker.append(b);
      }
    }
  }

  /** Slots the user can fill: when blind, only the middle card (community). */
  function fillable(i) {
    if (!coach.blind) return true;
    return variant === 'community' && i === 1;
  }

  function toggleCard(id) {
    const i = coach.slots.indexOf(id);
    if (i >= 0) coach.slots[i] = null;
    else {
      for (let k = 0; k < SLOT_COUNT[variant]; k++) {
        if (fillable(k) && coach.slots[k] == null) { coach.slots[k] = id; break; }
      }
    }
    renderHand(id);
  }

  function handComplete() {
    for (let k = 0; k < SLOT_COUNT[variant]; k++) if (fillable(k) && coach.slots[k] == null) return false;
    return true;
  }

  function renderHand(justAdded) {
    const slots = $('#handSlots');
    slots.innerHTML = '';
    const n = SLOT_COUNT[variant];
    const labels = variant === 'community' ? ['your card', 'middle'] : [];
    for (let i = 0; i < n; i++) {
      const id = fillable(i) ? coach.slots[i] : 'back';
      slots.append(labeled(cardEl(id, { deal: id === justAdded }), labels[i]));
    }
    const complete = handComplete();
    if (variant !== 'classic') {
      let imagined = null;
      if (!coach.blind && complete) {
        const { own, middle } = splitSlots(coach.slots, variant);
        imagined = TP.describeHand(own, variantOpts(variant, middle)).imagined;
      }
      slots.append(ghostCard(imagined));
    }
    let name = '';
    if (coach.blind) name = 'Blind';
    else if (complete) {
      const { own, middle } = splitSlots(coach.slots, variant);
      name = TP.describeHand(own, variantOpts(variant, middle)).name;
    }
    if (name) slots.append(h('span', { class: 'hand-name' }, name));

    const hints = {
      classic: 'Tap three cards to set your hand.',
      imagine: 'Tap your two cards. The Guru imagines the best third card for you.',
      community: coach.blind ? 'Tap the middle card. Yours stays face-down.' : 'Tap your card first, then the middle card.',
    };
    $('#pickerHint').textContent = hints[variant];
    const full = complete;
    $$('.pcard').forEach((b) => {
      const sel = coach.slots.includes(+b.dataset.id);
      b.classList.toggle('sel', sel);
      b.setAttribute('aria-pressed', sel);
      b.disabled = !sel && full;
    });
    const anyFillable = Array.from({ length: n }, (_, i) => fillable(i)).some(Boolean);
    $('#pickerWrap').classList.toggle('hidden', !anyFillable);
  }

  $('#blindToggle').addEventListener('change', (e) => { coach.blind = e.target.checked; renderHand(); });
  $('#randomHand').addEventListener('click', () => {
    const r = TP.randomHand(Math.random, [], SLOT_COUNT[variant]);
    coach.slots = r;
    renderHand();
  });
  $('#clearHand').addEventListener('click', () => { coach.slots = coach.slots.map(() => null); renderHand(); });

  $$('.step').forEach((b) => b.addEventListener('click', () => {
    const out = document.getElementById(b.dataset.target);
    const other = document.getElementById(b.dataset.target === 'oppSeen' ? 'oppBlind' : 'oppSeen');
    let v = +out.value + +b.dataset.d;
    v = Math.max(0, Math.min(8, v));
    if (v + +other.value < 1) return;
    if (v + +other.value > 8) return;
    out.value = v;
    renderOpponents();
  }));

  function renderOpponents() {
    const row = $('#oppRow');
    row.innerHTML = '';
    const seen = +$('#oppSeen').value, blind = +$('#oppBlind').value;
    for (let i = 0; i < blind + seen; i++) {
      const isSeen = i >= blind;
      row.append(h('div', { class: 'opp' },
        h('img', { src: i % 2 ? villagerFlipURL : villagerURL, alt: '', style: 'height:42px;image-rendering:pixelated' }),
        isSeen ? 'seen' : 'blind'));
    }
  }

  function readTable() {
    const num = (id, min) => Math.max(min, Math.round(+$('#' + id).value || 0));
    const boot = num('boot', 1);
    const { own, middle } = splitSlots(coach.slots, variant);
    return {
      variant,
      middle: middle == null ? undefined : middle,
      myCards: coach.blind ? null : own,
      iAmSeen: !coach.blind,
      boot,
      stake: Math.max(boot, num('stake', 1)),
      pot: num('pot', 0),
      myStack: num('stack', 1),
      oppSeen: +$('#oppSeen').value,
      oppBlind: +$('#oppBlind').value,
      style: getStyle(),
      potLimit: boot * 1024,
    };
  }

  function verdictText(action, st) {
    const cost = TP.actionCost(st, action);
    switch (action) {
      case 'pack': return 'PACK. Fold this hand.';
      case 'chaal': return 'CHAAL. Put in ' + chips(cost) + '.';
      case 'raise': return 'RAISE. Put in ' + chips(cost) + ' (stake → ' + chips(st.stake * 2) + ').';
      case 'show': return 'SHOW. Pay ' + chips(cost) + ' and flip.';
      case 'sideshow': return 'SIDE SHOW. Pay ' + chips(cost) + ' and compare.';
      case 'look': return 'LOOK at your cards first.';
      default: return action;
    }
  }

  const WHY = {
    pack: 'Every way of continuing loses chips on average here. Folding now keeps your stack for a better spot.',
    chaal: 'You\'re strong enough to continue, but raising would mostly fold out the weaker hands you beat and leave you facing the stronger ones.',
    raise: 'You\'re likely ahead. Raising grows the pot while you\'re the favourite and makes weaker seen hands pay up or pack.',
    show: 'Heads-up with a hand that wins often enough: end it now rather than paying for more rounds.',
    sideshow: 'A side show cheaply knocks out one seen rival (or saves you from a long betting war you\'d lose).',
    look: 'Your cards are worth knowing at this stake: the information is worth more than the cheaper blind bets.',
  };

  function closeCall(list, st) {
    if (list.length < 2) return null;
    const [a, b] = list;
    const tol = Math.max(2 * Math.hypot(a.stderr || 0, b.stderr || 0), 0.02 * st.pot, 1);
    return a.ev - b.ev < tol ? b : null;
  }

  function renderBars(container, list, bestAction, opts) {
    opts = opts || {};
    container.innerHTML = '';
    const maxAbs = Math.max(1, ...list.map((a) => Math.abs(a.ev)));
    const hasNeg = list.some((a) => a.ev < 0);
    const hasPos = list.some((a) => a.ev > 0);
    const zero = hasNeg && hasPos ? 50 : hasNeg ? 100 : 0;
    const span = hasNeg && hasPos ? 50 : 100;
    for (const a of list) {
      const w = (Math.abs(a.ev) / maxAbs) * span;
      const fill = h('div', { class: 'bar-fill ' + (a.ev >= 0 ? 'pos' : 'neg') });
      fill.style.left = (a.ev >= 0 ? zero : zero - w) + '%';
      fill.style.width = w + '%';
      const zeroLine = h('div', { class: 'bar-zero' });
      zeroLine.style.left = 'calc(' + zero + '% - 1px)';
      const sub = a.action === 'pack' ? 'no further cost'
        : a.action === 'look' ? 'free, then bet 2×'
        : 'costs ' + chips(a.cost);
      const mark = opts.picked === a.action ? ' ◀ you' : '';
      container.append(h('div', { class: 'bar-row' + (a.action === bestAction ? ' best' : '') },
        h('div', { class: 'lbl' }, (a.action === bestAction ? '★ ' : '') + TP.ACTION_LABELS[a.action] + mark, h('small', {}, sub)),
        h('div', { class: 'bar-track' }, fill, zeroLine),
        h('div', { class: 'val' }, fmt(a.ev), h('small', {}, a.winRate != null ? 'wins ' + pct(a.winRate) : ''))));
    }
  }

  function tile(label, value) { return h('div', { class: 'tile' }, h('span', {}, label), h('b', {}, value)); }

  async function askGuru() {
    const st = readTable();
    const bubble = $('#bubble');
    if (!handComplete()) {
      const need = { classic: '<b>three cards</b>', imagine: '<b>your two cards</b>', community: coach.blind ? 'the <b>middle card</b>' : '<b>your card</b> and the <b>middle card</b>' };
      bubble.innerHTML = 'Pick ' + need[variant] + ' first' + (coach.blind ? '.' : ', or tick "playing blind".');
      return;
    }
    const btn = $('#askGuru');
    btn.disabled = true;
    bubble.textContent = 'Shuffling ' + (+getTrials()).toLocaleString() + ' futures';
    bubble.classList.add('thinking');
    const trials = +getTrials();
    try {
      let list, best, res, lookEV = null;
      if (coach.blind) {
        const out = await runAnalysis('seeOrBlind', st, { trials, samples: Math.round(trials / 250), perSample: 250 });
        res = out.blind;
        lookEV = out.lookEV;
        list = res.actions.concat([{ action: 'look', ev: lookEV, stderr: Math.abs(lookEV) * 0.05 + 1, winRate: null, cost: 0 }]);
        list.sort((a, b) => b.ev - a.ev);
      } else {
        res = await runAnalysis('analyze', st, { trials });
        list = res.actions;
      }
      best = list[0];
      showAdvice(st, res, list, best);
    } catch (err) {
      bubble.textContent = 'The Guru dropped the deck: ' + err.message;
    } finally {
      bubble.classList.remove('thinking');
      btn.disabled = false;
    }
  }

  function showAdvice(st, res, list, best) {
    const bubble = $('#bubble');
    const alt = closeCall(list, st);
    const nOpp = st.oppSeen + st.oppBlind;
    const parts = [];
    if (res.hand) {
      const im = res.hand.imagined != null ? 'Imagining the <b>' + TP.cardLabel(res.hand.imagined) + '</b>, you' : 'You';
      parts.push(im + ' hold a <b>' + res.hand.name + '</b> (' + res.hand.label + '), better than ' + pct(res.hand.percentile) + ' of hands' +
        (st.variant === 'community' ? ' that could be made with this middle card.' : st.variant === 'imagine' ? ' in this game.' : '.'));
      parts.push('Against ' + nOpp + ' random hand' + (nOpp > 1 ? 's' : '') + ' you\'d win ' + pct(res.rawEquity) +
        ' of showdowns; against what <i>these</i> players are likely holding, about ' + pct(res.rangeEquity) + '.');
    } else {
      parts.push('Playing blind, your hand is a mystery even to you: it wins about ' + pct(res.rangeEquity) + ' of showdowns here.');
      if (st.variant !== 'classic') parts.push('Remember: everyone imagines their best third card, so hands run much stronger than in classic play.');
    }
    parts.push(WHY[best.action]);
    if (alt) parts.push('It\'s close: <b>' + TP.ACTION_LABELS[alt.action] + '</b> is nearly as good (' + fmt(alt.ev) + ' vs ' + fmt(best.ev) + ').');
    bubble.innerHTML = '<span class="verdict">' + verdictText(best.action, st) + '</span>' + parts.join(' ');

    const tiles = $('#tiles');
    tiles.innerHTML = '';
    tiles.append(
      tile('Best move', TP.ACTION_LABELS[best.action]),
      tile('Expected value', fmt(best.ev) + ' chips'),
      res.hand ? tile('Hand strength', 'Top ' + pct(1 - res.hand.percentile, 1)) : tile('Hand', 'Blind'),
      tile('Win vs ranges', pct(res.rangeEquity)),
      tile('Equity to call', pct(res.potOddsNeeded)),
    );
    renderBars($('#bars'), list, best.action);

    // bet sizing guidance
    const chaal = TP.actionCost(st, 'chaal');
    const raise = TP.actionCost(st, 'raise');
    const evOf = (a) => (list.find((x) => x.action === a) || {}).ev;
    const items = [];
    items.push('Chaal costs <b>' + chips(chaal) + '</b> (' + pct(chaal / st.myStack, 1) + ' of your stack); a raise costs <b>' + chips(raise) + '</b> and doubles the stake to ' + chips(st.stake * 2) + '.');
    items.push('Pot odds: you pay ' + chips(chaal) + ' to win ' + chips(st.pot + chaal) + ', so you need at least <b>' + pct(res.potOddsNeeded) + '</b> equity to call.');
    if (evOf('raise') != null && evOf('chaal') != null) {
      const d = evOf('raise') - evOf('chaal');
      items.push(d > 0 ? 'Raising is worth about <b>' + fmt(d) + '</b> chips more than calling.' : 'Calling beats raising by about <b>' + fmt(-d) + '</b> chips: don\'t inflate the pot.');
    }
    if (chaal / st.myStack > 0.1) items.push('<b>Short stack:</b> each bet is over 10% of your chips. Prefer a show to a long betting war.');
    else if (best.action === 'raise' && raise / st.myStack < 0.03) items.push('You\'re deep-stacked. A raise risks little relative to your bankroll.');
    if (coach.blind) items.push('Blind bets cost half of seen bets. Staying blind is a discount, but you\'re flying without information.');
    $('#sizing').innerHTML = '<b class="pixel" style="font-size:11px">How much to bet</b><ul>' + items.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
    $('#results').classList.remove('hidden');
  }

  $('#askGuru').addEventListener('click', askGuru);

  buildPicker();
  resetCoachHand();
  renderHand();
  renderOpponents();

  // ============================================================ QUIZ
  const quiz = Object.assign({ started: false, qid: 0, mode: 'move', answered: false, score: 0, streak: 0, right: 0, total: 0 }, { best: store.get('tpg.best', 0) });
  segment('quizMode', (v) => { quiz.mode = v; newQuestion(); });
  $('#nextQ').addEventListener('click', newQuestion);

  const rnd = (n) => Math.floor(Math.random() * n);
  const pick = (arr) => arr[rnd(arr.length)];

  function updateScore() {
    $('#qScore').textContent = quiz.score;
    $('#qStreak').textContent = quiz.streak;
    $('#qBest').textContent = quiz.best;
    $('#qAcc').textContent = quiz.total ? pct(quiz.right / quiz.total) : '–';
  }

  function grade(correct, points) {
    quiz.total++;
    if (correct) {
      quiz.right++; quiz.streak++; quiz.score += points;
      if (quiz.streak > quiz.best) { quiz.best = quiz.streak; store.set('tpg.best', quiz.best); }
    } else quiz.streak = 0;
    updateScore();
  }

  /** Random deal for the current variant: { own, middle } */
  function dealFor(v, exclude) {
    exclude = (exclude || []).slice();
    let middle = null;
    if (v === 'community') { middle = TP.randomHand(Math.random, exclude, 1)[0]; exclude.push(middle); }
    const own = TP.randomHand(Math.random, exclude, v === 'classic' ? 3 : v === 'imagine' ? 2 : 1);
    return { own, middle };
  }
  const describeDeal = (v, d) => TP.describeHand(d.own, variantOpts(v, d.middle));

  function dealWithMinPct(v, minPct) {
    for (let i = 0; i < 500; i++) {
      const d = dealFor(v);
      if (describeDeal(v, d).percentile >= minPct) return d;
    }
    return dealFor(v);
  }

  /** A hand of category `cat` for variant v (middle fixed in community). */
  function ownOfCategory(v, cat, exclude, middle) {
    const n = v === 'classic' ? 3 : v === 'imagine' ? 2 : 1;
    const ex = (exclude || []).concat(middle != null ? [middle] : []);
    for (let i = 0; i < 20000; i++) {
      const own = TP.randomHand(Math.random, ex, n);
      if (TP.describeHand(own, variantOpts(v, middle)).category === cat) return own;
    }
    return TP.randomHand(Math.random, ex, n);
  }

  function newQuestion() {
    quiz.started = true;
    quiz.answered = false;
    $('#quizFeedback').classList.add('hidden');
    $('#nextQ').classList.add('hidden');
    updateScore();
    if (quiz.mode === 'move') return moveQuestion();
    if (quiz.mode === 'duel') return duelQuestion();
    return nameQuestion();
  }

  // ---- best move
  async function moveQuestion() {
    const area = $('#quizArea');
    const bubble = $('#quizBubble');
    const nOpp = 1 + rnd(4);
    const oppSeen = rnd(nOpp + 1);
    const boot = 10;
    const stake = pick([10, 20, 20, 40, 40, 80]);
    const rounds = 1 + rnd(4);
    const pot = boot * (nOpp + 1 + rnd(3)) + Math.round(stake * rounds * (nOpp + 0.5) * (1 + oppSeen / Math.max(1, nOpp)));
    const v = variant;
    const deal = Math.random() < 0.5 ? dealFor(v) : dealWithMinPct(v, 0.55);
    const st = { variant: v, middle: deal.middle == null ? undefined : deal.middle, myCards: deal.own, iAmSeen: true, boot, stake, pot, myStack: pick([600, 1000, 2000, 3000]), oppSeen, oppBlind: nOpp - oppSeen, style: pick(['loose', 'normal', 'normal', 'tight']), potLimit: boot * 1024 };
    const myId = ++quiz.qid;

    area.innerHTML = '';
    area.append(
      h('p', { class: 'q-prompt' }, 'You\'ve seen your cards. What\'s the best move?'),
      h('div', { class: 'q-cards' }, handView(v, deal.own, deal.middle, { deal: true, reveal: true, ownLabel: 'your card' })),
      h('div', { class: 'q-table' },
        h('span', {}, 'Pot ', h('b', {}, chips(pot))),
        h('span', {}, 'Stake ', h('b', {}, chips(stake))),
        h('span', {}, 'Stack ', h('b', {}, chips(st.myStack))),
        h('span', {}, 'Opponents ', h('b', {}, oppSeen + ' seen · ' + (nOpp - oppSeen) + ' blind')),
        h('span', {}, 'Table ', h('b', {}, st.style))),
    );
    const answers = h('div', { class: 'answers' });
    area.append(answers);
    bubble.textContent = 'Let me run the numbers on this one';
    bubble.classList.add('thinking');

    const res = await runAnalysis('analyze', st, { trials: 8000 });
    if (quiz.qid !== myId || quiz.mode !== 'move' || variant !== v) return;
    bubble.classList.remove('thinking');
    bubble.textContent = 'Ready. Choose wisely: pot ' + chips(pot) + ', and every chip counts.';
    for (const a of TP.legalActions(st)) {
      const label = TP.ACTION_LABELS[a] + (a === 'pack' ? '' : ' · ' + chips(TP.actionCost(st, a)));
      answers.append(h('button', { class: 'answer', 'data-a': a, onclick: () => answerMove(a, st, res) }, label));
    }
  }

  function answerMove(a, st, res) {
    if (quiz.answered) return;
    quiz.answered = true;
    const best = res.best;
    const mine = res.actions.find((x) => x.action === a);
    const tol = Math.max(2 * Math.hypot(best.stderr, mine.stderr), 0.03 * st.pot, 2);
    const loss = best.ev - mine.ev;
    const exact = a === best.action;
    const ok = exact || loss <= tol;
    $$('#quizArea .answer').forEach((b) => {
      b.disabled = true;
      if (b.dataset.a === best.action) b.classList.add('right');
      else if (b.dataset.a === a) b.classList.add(ok ? 'ok' : 'wrong');
    });
    grade(ok, exact ? 10 : 6);
    const hand = res.hand;
    const msg = exact ? 'Spot on! ' : ok ? 'Close enough: within the noise of the best move. ' : 'Not quite. ';
    $('#quizBubble').innerHTML = '<span class="verdict">' + (exact ? 'Shabash!' : ok ? 'Good eye.' : 'Ouch.') + '</span>' + msg +
      'Best was <b>' + TP.ACTION_LABELS[best.action] + '</b> (' + fmt(best.ev) + ')' + (exact ? '.' : '; yours scored ' + fmt(mine.ev) + '.');
    const fb = $('#quizFeedback');
    fb.innerHTML = '';
    fb.append(
      h('div', { html: '<b>' + hand.name + '</b>, better than ' + pct(hand.percentile) + ' of hands. Wins ' + pct(res.rangeEquity) +
        ' of showdowns vs likely holdings; you need ' + pct(res.potOddsNeeded) + ' to call. ' + WHY[best.action] }),
      (() => { const d = h('div', { class: 'bars' }); renderBars(d, res.actions, best.action, { picked: a }); return d; })(),
    );
    fb.classList.remove('hidden');
    $('#nextQ').classList.remove('hidden');
  }

  // ---- duel
  function duelQuestion() {
    const area = $('#quizArea');
    const v = variant;
    const A = dealFor(v);
    let bOwn = ownOfCategory(v, describeDeal(v, A).category, A.own, A.middle);
    if (Math.random() < 0.5) bOwn = dealFor(v, A.own.concat(A.middle != null ? [A.middle] : [])).own;
    const B = { own: bOwn, middle: A.middle };
    const da = describeDeal(v, A), db = describeDeal(v, B);
    const truth = da.score > db.score ? 'A' : db.score > da.score ? 'B' : 'T';
    area.innerHTML = '';
    const prompt = v === 'classic' ? 'Showdown! Which hand takes the pot?'
      : v === 'imagine' ? 'Both players imagine their best third card. Which hand wins?'
      : 'Both share the middle card and imagine their best third card. Which hand wins?';
    const sideCards = (d, show) => h('div', { class: 'q-cards' },
      v === 'community' ? [cardEl(d.own[0], { sm: true, deal: true })].concat(show ? [ghostCard(describeDeal(v, d).imagined, { sm: true })] : [])
        : d.own.map((c) => cardEl(c, { sm: true, deal: true })).concat(v !== 'classic' && show ? [ghostCard(describeDeal(v, d).imagined, { sm: true })] : []));
    const duel = h('div', { class: 'duel' },
      h('div', { class: 'side', id: 'sideA' }, h('b', { class: 'pixel' }, 'Hand A'), sideCards(A, false)),
      h('div', { class: 'vs' }, v === 'community' ? labeled(cardEl(A.middle, { sm: true }), 'middle') : 'VS'),
      h('div', { class: 'side', id: 'sideB' }, h('b', { class: 'pixel' }, 'Hand B'), sideCards(B, false)));
    area.append(h('p', { class: 'q-prompt' }, prompt), duel);
    const answers = h('div', { class: 'answers' });
    for (const [val, label] of [['A', 'Hand A'], ['B', 'Hand B'], ['T', 'Split pot']]) {
      answers.append(h('button', {
        class: 'answer', 'data-a': val, onclick: () => {
          if (quiz.answered) return;
          quiz.answered = true;
          const ok = val === truth;
          $$('#quizArea .answer').forEach((x) => {
            x.disabled = true;
            if (x.dataset.a === truth) x.classList.add('right');
            else if (x.dataset.a === val) x.classList.add('wrong');
          });
          grade(ok, 5);
          if (v !== 'classic') {
            $('#sideA .q-cards').replaceWith(sideCards(A, true));
            $('#sideB .q-cards').replaceWith(sideCards(B, true));
          }
          const show = (d) => '<b>' + d.name + '</b>' + (v !== 'classic' ? ' (' + d.label + ')' : '');
          $('#quizBubble').innerHTML = '<span class="verdict">' + (ok ? 'Correct!' : 'Not this time.') + '</span>' +
            'A is ' + show(da) + ', B is ' + show(db) + '. ' + duelReason(da, db, truth);
          $('#nextQ').classList.remove('hidden');
        },
      }, label));
    }
    area.append(answers);
    $('#quizBubble').textContent = v === 'classic' ? 'Two hands, one pot. Quick: which wins?' : 'Picture each third card in your mind\'s eye...';
  }

  function duelReason(da, db, truth) {
    if (truth === 'T') return 'Same ranks, so the pot is split (suits never break ties).';
    const w = truth === 'A' ? da : db, l = truth === 'A' ? db : da;
    if (w.category !== l.category) return w.name + ' outranks ' + l.name + '.';
    switch (w.category) {
      case 6: return 'Both trails: the higher trio wins.';
      case 5: case 4: return 'Both runs: A-K-Q is highest, then A-2-3, then K-Q-J down to 4-3-2.';
      case 2: return 'Both pairs: the higher pair wins; if equal, the odd card decides.';
      default: return 'Same category: compare the highest card, then the next, then the last.';
    }
  }

  // ---- name the hand
  function nameQuestion() {
    const area = $('#quizArea');
    const v = variant;
    const counts = v === 'classic' ? TP.CATEGORY_COUNTS : TP.CATEGORY_COUNTS_IMAGINE;
    const possible = [6, 5, 4, 3, 2, 1].filter((c) => counts[c] > 0);
    const cat = pick(possible);
    const middle = v === 'community' ? TP.randomHand(Math.random, [], 1)[0] : null;
    const own = ownOfCategory(v, cat, [], middle);
    const d = TP.describeHand(own, variantOpts(v, middle));
    const truth = d.category;
    area.innerHTML = '';
    area.append(
      h('p', { class: 'q-prompt' }, v === 'classic' ? 'Name this hand.' : 'Imagine the best third card. What does this hand become?'),
      h('div', { class: 'q-cards', id: 'nameCards' }, handView(v, own, middle, { deal: true, ownLabel: 'your card' })),
    );
    const answers = h('div', { class: 'answers' });
    for (const c of possible) {
      answers.append(h('button', {
        class: 'answer', 'data-a': c, onclick: () => {
          if (quiz.answered) return;
          quiz.answered = true;
          const ok = c === truth;
          $$('#quizArea .answer').forEach((x) => {
            x.disabled = true;
            if (+x.dataset.a === truth) x.classList.add('right');
            else if (+x.dataset.a === c) x.classList.add('wrong');
          });
          grade(ok, 3);
          let extra;
          if (v === 'classic') {
            const odds = TP.CATEGORY_COUNTS[truth] / TP.TOTAL_HANDS;
            extra = 'You\'ll be dealt a ' + TP.CATEGORY_NAMES[truth] + ' about ' + pct(odds, 2) + ' of the time (1 in ' + Math.round(1 / odds) + ').';
          } else {
            $('#nameCards').replaceWith(h('div', { class: 'q-cards', id: 'nameCards' }, handView(v, own, middle, { reveal: true, ownLabel: 'your card' })));
            extra = 'Imagine the <b>' + TP.cardLabel(d.imagined) + '</b>: ' + d.label + '.';
          }
          $('#quizBubble').innerHTML = '<span class="verdict">' + (ok ? 'Correct!' : 'It\'s a ' + TP.CATEGORY_NAMES[truth] + '.') + '</span>' + extra;
          $('#nextQ').classList.remove('hidden');
        },
      }, TP.CATEGORY_NAMES[c]));
    }
    area.append(answers);
    $('#quizBubble').textContent = v === 'classic' ? 'Know your ranks, warrior. What is this?' : 'Close your eyes and picture the perfect third card...';
  }

  // ============================================================ RULES
  (function buildRules() {
    const rows = [
      [6, 'Q♠ Q♥ Q♦', 'Three cards of the same rank. A-A-A is best.'],
      [5, '7♣ 8♣ 9♣', 'Three in a row, same suit. A-K-Q best, then A-2-3.'],
      [4, '4♠ 5♥ 6♦', 'Three in a row, mixed suits.'],
      [3, 'K♥ 9♥ 4♥', 'Three of one suit, not in a row.'],
      [2, 'J♠ J♦ 5♣', 'Two cards of the same rank.'],
      [1, 'A♦ 10♠ 6♥', 'None of the above: highest card wins.'],
    ];
    const table = $('#rankTable');
    rows.forEach(([cat, cards, desc], i) => {
      const odds = TP.CATEGORY_COUNTS[cat] / TP.TOTAL_HANDS;
      table.append(h('div', { class: 'rank-row' },
        h('div', { class: 'n' }, String(i + 1)),
        h('div', { class: 'nm' }, TP.CATEGORY_NAMES[cat], h('small', {}, desc)),
        h('div', { class: 'q-cards' }, cards.split(' ').map((c) => cardEl(TP.parseCard(c), { sm: true }))),
        h('div', { class: 'odds' }, pct(odds, 2), h('br'), h('small', {}, '1 in ' + Math.round(1 / odds)))));
    });

    const vt = $('#variantOdds');
    for (const cat of [6, 5, 4, 3, 2, 1]) {
      const c = TP.CATEGORY_COUNTS[cat] / TP.TOTAL_HANDS;
      const im = TP.CATEGORY_COUNTS_IMAGINE[cat] / TP.TOTAL_PAIRS;
      vt.append(h('tr', {}, h('td', {}, TP.CATEGORY_NAMES[cat]), h('td', {}, pct(c, 1)), h('td', {}, pct(im, 1))));
    }
  })();

  // ------------------------------------------------------------ variant switch
  segment('variant', (v) => {
    variant = v;
    store.set('tpg.variant', v);
    resetCoachHand();
    renderHand();
    $('#results').classList.add('hidden');
    $('#bubble').textContent = 'Now playing ' + TP.VARIANT_NAMES[v] + '. Set your cards and ask me again.';
    if (quiz.started) newQuestion();
  });

  updateScore();
})();
