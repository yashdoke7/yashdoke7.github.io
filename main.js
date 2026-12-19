(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

  /* Theme */
  const root = document.documentElement, themeBtn = $('#theme');
  const label = () => themeBtn.setAttribute('aria-label', `Switch to ${root.dataset.theme === 'dark' ? 'light' : 'dark'} theme`);
  label();
  themeBtn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
    label();
  });

  /* Drishya views */
  const tabs = $$('.tab');
  const pick = t => tabs.forEach(x => {
    const on = x === t, img = document.getElementById(x.getAttribute('aria-controls'));
    x.setAttribute('aria-selected', on);
    x.tabIndex = on ? 0 : -1;
    img.classList.toggle('on', on);
    if (on) img.loading = 'eager';
  });
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      next.focus();
      pick(next);
    });
  });

  /* SkeletonGraph: the three matches travel into the fused list, once, when first seen */
  const fuse = $('.fuse'), target = $('.fuse-out .hit');
  if (!calm.matches && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const to = target.getBoundingClientRect(), box = fuse.getBoundingClientRect();
      $$('.fuse-cols .hit').forEach((hit, i) => {
        const from = hit.getBoundingClientRect(), ghost = document.createElement('li');
        ghost.className = 'ghost';
        ghost.textContent = hit.textContent;
        ghost.setAttribute('aria-hidden', 'true');
        Object.assign(ghost.style, { position: 'absolute', listStyle: 'none', left: `${from.left - box.left}px`, top: `${from.top - box.top}px`, width: `${from.width}px` });
        fuse.append(ghost);
        ghost.animate(
          [{ transform: 'none', opacity: 1 }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px)`, opacity: 0 }],
          { duration: 700, delay: 250 + i * 70, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'both' }
        ).onfinish = () => ghost.remove();
      });
      target.animate([{ opacity: .25, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: 820, easing: EASE, fill: 'backwards' });
    }, { threshold: .7 }).observe(fuse);
  }

  /* Robocon planner.
     Height map, exits and move costs match robocon26/Deployment/zone2/astar_planner.py */
  const H = [[40, 20, 40], [20, 40, 60], [40, 60, 40], [20, 40, 20]];
  const START = [0, 1], EXITS = [[3, 0], [3, 2]];
  const shut = new Set(), key = p => p.join();
  const cost = (a, b) => Math.abs(H[b[0]][b[1]] - H[a[0]][a[1]]) / 20 || 1;
  function astar(goal) {
    const guess = p => Math.abs(p[0] - goal[0]) + Math.abs(p[1] - goal[1]);
    const g = { [key(START)]: 0 }, from = {}, open = [START];
    while (open.length) {
      open.sort((a, b) => g[key(a)] + guess(a) - g[key(b)] - guess(b));
      const cur = open.shift();
      if (key(cur) === key(goal)) {
        const path = [cur];
        while (from[key(path[0])]) path.unshift(from[key(path[0])]);
        return { path, cost: g[key(goal)], goal };
      }
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const n = [cur[0] + dr, cur[1] + dc], k = key(n);
        if (!H[n[0]]?.[n[1]] || shut.has(k)) continue;
        const t = g[key(cur)] + cost(cur, n);
        if (t < (g[k] ?? Infinity)) { g[k] = t; from[k] = cur; open.push(n); }
      }
    }
    return null;
  }

  const svg = $('#field'), out = $('#route-text'), reset = $('#reset');
  const W = 74, D = 38, LIFT = .62, GAP = 2;
  const at = (r, c) => [337 + (c - r) * W, 92 + (c + r) * D - H[r][c] * LIFT];
  const add = (tag, attrs, parent = svg) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    parent.append(n);
    return n;
  };
  const cells = [];
  H.forEach((line, r) => line.forEach((h, c) => {
    const [x, y] = at(r, c), w = W - GAP, d = D - GAP / 2, b = h * LIFT + 14, fixed = key([r, c]) === key(START);
    const g = add('g', { class: fixed ? 'cell fixed' : 'cell', 'data-h': h });
    add('path', { class: 'l', d: `M${x - w} ${y}L${x} ${y + d}v${b}L${x - w} ${y + b}Z` }, g);
    add('path', { class: 'r', d: `M${x + w} ${y}L${x} ${y + d}v${b}L${x + w} ${y + b}Z` }, g);
    add('path', { class: 't', d: `M${x} ${y - d}L${x + w} ${y}L${x} ${y + d}L${x - w} ${y}Z` }, g);
    if (fixed) return;
    const toggle = animate => {
      const k = key([r, c]);
      shut.delete(k) || shut.add(k);
      plan(animate);
    };
    g.setAttribute('role', 'button');
    g.setAttribute('tabindex', '0');
    g.setAttribute('aria-label', `Close block, row ${r + 1}, column ${c + 1}, ${h} millimetres high`);
    g.addEventListener('click', () => toggle(true));
    g.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(false); }
    });
    cells.push([g, key([r, c])]);
  }));
  const route = add('path', { class: 'route' });
  const [sx, sy] = at(...START);
  add('circle', { class: 'dot', cx: sx, cy: sy, r: 9 });
  add('text', { class: 'tag', x: sx + 34, y: sy - 34 }).textContent = 'Start';
  add('text', { class: 'tag', x: at(3, 0)[0] - 62, y: at(3, 0)[1] + 66 }).textContent = 'Exit';
  add('text', { class: 'tag', x: at(3, 2)[0] + 40, y: at(3, 2)[1] + 58 }).textContent = 'Exit';

  function plan(animate) {
    cells.forEach(([g, k]) => {
      g.classList.toggle('shut', shut.has(k));
      g.setAttribute('aria-pressed', shut.has(k));
    });
    reset.hidden = !shut.size;
    const best = EXITS.filter(e => !shut.has(key(e))).map(astar).filter(Boolean).sort((a, b) => a.cost - b.cost)[0];
    if (!best) {
      route.setAttribute('d', '');
      out.textContent = 'No route to either exit';
      return;
    }
    route.setAttribute('d', 'M' + best.path.map(p => at(...p).join(' ')).join('L'));
    out.textContent = `${best.path.length - 1} moves to the ${best.goal[1] ? 'right' : 'left'} exit`;
    if (!animate || calm.matches) return;
    const n = route.getTotalLength();
    route.getAnimations().forEach(a => a.cancel());
    route.animate([{ strokeDasharray: `${n} ${n}`, strokeDashoffset: n }, { strokeDasharray: `${n} ${n}`, strokeDashoffset: 0 }], { duration: 450, easing: EASE });
  }
  reset.addEventListener('click', () => { shut.clear(); plan(true); });
  plan(false);
})();
