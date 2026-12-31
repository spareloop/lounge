// The page works without this: it adds the opening sweep, the pickers and playing clips.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- before and after
const compare = $('#compare'), range = $('input', compare), opening = $('.opening');
const cut = v => {
  compare.style.setProperty('--cut', v + '%');
  range.value = v;
  $('.tag-after').classList.toggle('off', v < 16);
  $('.tag-before').classList.toggle('off', v > 90);
};
range.addEventListener('input', () => { stop(); cut(range.value); });
let timers = [];
const stop = () => { timers.forEach(clearTimeout); timers = []; compare.classList.remove('sweep'); opening.classList.remove('house-lights'); };
// It opens as ordinary Stash with the lights up; then they go down and Lounge sweeps across, once.
if (!still && scrollY < 200) {
  opening.classList.add('house-lights');
  cut(0);
  const ready = Promise.all($$('.compare-frame img').map(i => i.decode().catch(() => {})));
  ready.then(() => {
    timers.push(setTimeout(() => { compare.classList.add('sweep'); opening.classList.remove('house-lights'); cut(81); }, 1100));
    timers.push(setTimeout(() => compare.classList.remove('sweep'), 2900));
  });
} else cut(81);

// ---- one of several (arrow keys move, like any radio group)
function pick(group, attr, chosen) {
  const all = $$('[role=radio]', group);
  const choose = b => { all.forEach(x => { x.setAttribute('aria-checked', x === b); x.tabIndex = x === b ? 0 : -1; }); chosen(b.dataset[attr]); };
  all.forEach((b, i) => {
    b.tabIndex = i ? -1 : 0;
    b.addEventListener('click', () => choose(b));
    b.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const n = all[(i + d + all.length) % all.length];
      n.focus();
      choose(n);
    });
  });
}
const ALT = {
  home: ['Lounge’s home page: a film playing across the top, with Continue watching below', 'The same library on Stash’s own front page'],
  perf: ['Lounge’s Performers page', 'The same performers in Stash’s own list'],
  profile: ['A performer’s page in Lounge, with a reel playing behind their name', 'The same performer’s page in Stash'],
};
pick($('.seg'), 'pair', async name => {
  stop();
  const put = (img, file, alt) => { img.srcset = `img/${file}-s.webp 1080w, img/${file}.webp 2160w`; img.src = `img/${file}.webp`; img.alt = alt; return img.decode().catch(() => {}); };
  put($('.after'), name, ALT[name][0]);
  put($('.before'), 'stock-' + name, ALT[name][1]);
});

// ---- try it: colour and family mode
const shot = $('#accent-shot');
pick($('.swatches'), 'accent', name => {
  document.documentElement.style.setProperty('--accent', getComputedStyle($(`[data-accent=${name}]`)).getPropertyValue('--c'));
  shot.src = `img/accent-${name}.webp`;
});
new IntersectionObserver(([e], io) => { // fetch the other colours just before they're needed
  if (!e.isIntersecting) return;
  io.disconnect();
  $$('[data-accent]').forEach(b => { new Image().src = `img/accent-${b.dataset.accent}.webp`; });
}, { rootMargin: '400px' }).observe(shot);
$('#family').addEventListener('click', e => {
  const on = e.currentTarget.getAttribute('aria-checked') !== 'true';
  e.currentTarget.setAttribute('aria-checked', on);
  $('#family-shot').classList.toggle('is-on', on);
  const [a, b] = $$('#family-shot img');
  a.alt = on ? '' : 'The Performers page, with filters for hair colour and age';
  b.alt = on ? 'The same page, now called People, without the hair colour and age filters' : '';
});

// ---- clips play while they're on screen, and can be paused
const ICON = { pause: '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>', play: '<path d="M8 5v14l11-7z"/>' };
const seen = new IntersectionObserver(list => list.forEach(({ target: v, isIntersecting }) => {
  if (isIntersecting && !v.dataset.held) v.play().catch(() => {}); else v.pause();
}), { threshold: .35 });
$$('.clip video').forEach(v => {
  const b = document.createElement('button');
  b.type = 'button';
  const show = () => {
    b.setAttribute('aria-label', v.paused ? 'Play this recording' : 'Pause this recording');
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">${v.paused ? ICON.play : ICON.pause}</svg>`;
  };
  b.addEventListener('click', () => { if (v.paused) { delete v.dataset.held; v.play().catch(() => {}); } else { v.dataset.held = 1; v.pause(); } });
  v.addEventListener('play', show);
  v.addEventListener('pause', show);
  v.after(b);
  if (still) v.dataset.held = 1;
  show();
  seen.observe(v);
});

// ---- copy
$('#copy').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText($('#url').textContent); b.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('#url')); b.textContent = 'Selected'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 2000);
});
