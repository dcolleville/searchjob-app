const $ = id => document.getElementById(id);
const LS = k => localStorage.getItem(k), setLS = (k, v) => localStorage.setItem(k, v);
let cfg = null, data = {offers: []}, state = {};

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
function toast(m, ms = 3000) { const t = $('toast'); t.textContent = m; t.classList.remove('hide'); setTimeout(() => t.classList.add('hide'), ms); }

// ---------- API GitHub ----------
const conn = () => ({repo: LS('repo'), tok: LS('tok')});
async function gh(path, opt = {}) {
  const {repo, tok} = conn();
  if (!repo || !tok) throw new Error('Non connecté : renseigne l\'onglet Connexion');
  const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, {...opt, headers: {Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', ...(opt.headers || {})}});
  if (!r.ok && r.status !== 404) throw new Error(`GitHub ${r.status}`);
  return r;
}
async function readJson(file, dflt) {
  const r = await gh(`contents/${file}?t=${Date.now()}`, {headers: {Accept: 'application/vnd.github.raw+json'}, cache: 'no-store'});
  if (r.status === 404) return dflt;
  return r.json();
}
async function writeJson(file, obj, msg) {
  const meta = await gh(`contents/${file}`, {cache: 'no-store'});
  const sha = meta.status === 404 ? undefined : (await meta.json()).sha;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(obj, null, 1))));
  await gh(`contents/${file}`, {method: 'PUT', body: JSON.stringify({message: msg, content, sha})});
}

// ---------- chargement ----------
async function refresh() {
  try {
    [cfg, data, state] = await Promise.all([readJson('config.json', null), readJson('offers.json', {offers: []}), readJson('state.json', {})]);
    setLS('cache', JSON.stringify({cfg, data, state}));
  } catch (e) {
    const c = LS('cache');
    if (c) { ({cfg, data, state} = JSON.parse(c)); toast('Hors ligne : dernières données connues'); } else { toast(e.message, 5000); show('set'); return; }
  }
  fillForm(); renderOffers();
}

// ---------- offres ----------
function renderOffers() {
  if (!data) return;
  $('upd').textContent = data.updated ? 'maj ' + data.updated.slice(5, 16) : '';
  const v = $('f-view').value, m = $('f-mode').value;
  const rows = (data.offers || []).filter(o => {
    const s = state[o.id] || '';
    if (m && o.mode !== m) return false;
    if (v === 'apply') return o.apply && !['done', 'ign'].includes(s);
    if (v === 'all') return s !== 'ign';
    return s === v;
  });
  const n = (data.offers || []).filter(o => o.apply && !['done', 'ign'].includes(state[o.id])).length;
  $('stats').textContent = `${n} à postuler · ${data.offers.length} retenues · ${data.collected ?? 0} collectées` + ((data.notes || []).length ? ' · ⚠ ' + data.notes.join(' ; ') : '');
  const MODE = {remote: '🏠 Full remote', hybrid: '🔀 Hybride', onsite: '🏢 Présentiel'};
  $('list').innerHTML = rows.map(o => `<div class="card">
    <div class="row"><span class="score ${o.score >= 75 ? '' : o.score >= 55 ? 'mid' : 'low'}">${o.score}</span><h3 style="flex:1">${esc(o.title)}</h3></div>
    <div class="mut">${esc(o.company)} · ${esc(o.location)}${o.distance_km != null ? ' (' + o.distance_km + ' km)' : ''} · ${esc(o.source)} · ${esc(o.date)}</div>
    <div class="row" style="margin:6px 0"><span class="tag">${MODE[o.mode] || o.mode}${o.remote_days ? ' ' + o.remote_days + ' j' : ''}</span><span class="tag">${esc(o.contract)}</span>${o.tjm ? `<span class="tag">TJM ${o.tjm} €</span>` : ''}${o.salary_k ? `<span class="tag">${o.salary_k} k€</span>` : ''}${(o.flags || []).map(f => `<span class="tag fl">${esc(f)}</span>`).join('')}</div>
    <div class="row" style="margin-bottom:6px">${(o.skills_matched || []).map(s => `<span class="tag sk">✓ ${esc(s)}</span>`).join('')}</div>
    <div class="mut" style="margin-bottom:8px">${esc(o.snippet)}…</div>
    <div class="row"><a class="b p" href="${esc(o.url)}" target="_blank" rel="noopener">Voir l'offre</a>
      <button class="b" onclick="mark('${o.id}','fav')">★</button><button class="b" onclick="mark('${o.id}','done')">Postulé</button><button class="b d" onclick="mark('${o.id}','ign')">Ignorer</button></div></div>`).join('') || '<div class="card mut">Rien à afficher pour ce filtre.</div>';
}
async function mark(id, s) {
  state[id] = state[id] === s ? '' : s; renderOffers();
  try { await writeJson('state.json', state, 'état offres'); } catch (e) { toast('Sauvegarde impossible : ' + e.message); }
}

// ---------- critères ----------
const L = s => s.split('\n').map(x => x.trim()).filter(Boolean);
function fillForm() {
  if (!cfg) return;
  $('c-inc').value = cfg.titles_include.join('\n'); $('c-exc').value = cfg.titles_exclude.join('\n'); $('c-q').value = cfg.search_queries.join('\n'); $('c-sq').value = (cfg.skill_queries || []).join('\n'); $('c-av').value = (cfg.titles_avoid || []).join('\n'); $('c-min').value = cfg.min_skills_matched ?? 0; $('c-tr').checked = !!cfg.title_required;
  const l = cfg.location;
  $('l-name').value = l.home_name; $('l-cp').value = l.home_postcode; $('l-lat').value = l.home_lat; $('l-lon').value = l.home_lon;
  $('l-on').value = l.onsite_km; $('l-hy').value = l.hybrid_km; $('l-re').value = l.remote_km; $('l-days').value = l.hybrid_min_remote_days; $('l-pref').value = l.mode_preference.join(',');
  ['cdi', 'freelance', 'cdd'].forEach(k => $('k-' + k).checked = cfg.contracts.includes(k));
  $('m-t').value = cfg.money.tjm_target; $('m-f').value = cfg.money.tjm_floor; $('m-c').value = cfg.money.cdi_min_gross_k; $('m-k').checked = cfg.money.keep_if_unknown;
  $('s-min').value = cfg.scoring.min_score_to_apply; $('s-sat').value = cfg.scoring.skill_saturation_pct; $('a-age').value = cfg.max_age_days;
  const S = cfg.sources;
  $('so-ft').checked = S.francetravail.enabled; $('so-az').checked = !!(S.adzuna && S.adzuna.enabled); $('so-rss').checked = S.rss.enabled; $('so-rss-u').value = S.rss.urls.join('\n');
  $('so-ld').checked = S.jsonld_pages.enabled; $('so-ld-u').value = S.jsonld_pages.urls.join('\n');
  $('skills').innerHTML = ''; cfg.skills.forEach(addSkill);
}
function addSkill(s) {
  s = s && s.name !== undefined ? s : {name: '', weight: 2, aliases: []};
  const d = document.createElement('div'); d.className = 'sk';
  d.innerHTML = `<input placeholder="Compétence" value="${esc(s.name)}"><input type="number" min="1" max="3" value="${s.weight}"><input placeholder="alias, séparés, par des virgules" value="${esc(s.aliases.join(', '))}"><button class="b d" onclick="this.parentNode.remove()">×</button>`;
  $('skills').appendChild(d);
}
function readForm() {
  const c = JSON.parse(JSON.stringify(cfg)), n = id => +$(id).value;
  c.titles_include = L($('c-inc').value); c.titles_exclude = L($('c-exc').value); c.search_queries = L($('c-q').value); c.skill_queries = L($('c-sq').value); c.titles_avoid = L($('c-av').value); c.min_skills_matched = n('c-min'); c.title_required = $('c-tr').checked;
  Object.assign(c.location, {home_name: $('l-name').value, home_postcode: $('l-cp').value, home_lat: n('l-lat'), home_lon: n('l-lon'), onsite_km: n('l-on'), hybrid_km: n('l-hy'), remote_km: n('l-re'), hybrid_min_remote_days: n('l-days'), mode_preference: $('l-pref').value.split(',')});
  c.contracts = ['cdi', 'freelance', 'cdd'].filter(k => $('k-' + k).checked);
  Object.assign(c.money, {tjm_target: n('m-t'), tjm_floor: n('m-f'), cdi_min_gross_k: n('m-c'), keep_if_unknown: $('m-k').checked});
  c.scoring.min_score_to_apply = n('s-min'); c.scoring.skill_saturation_pct = n('s-sat'); c.max_age_days = n('a-age');
  c.sources.francetravail.enabled = $('so-ft').checked; c.sources.adzuna = {enabled: $('so-az').checked, pages: (c.sources.adzuna || {}).pages || 2}; c.sources.rss = {enabled: $('so-rss').checked, urls: L($('so-rss-u').value)};
  c.sources.jsonld_pages = {enabled: $('so-ld').checked, urls: L($('so-ld-u').value)};
  c.skills = [...document.querySelectorAll('#skills .sk')].map(r => { const i = r.querySelectorAll('input'); return {name: i[0].value.trim(), weight: Math.min(3, Math.max(1, +i[1].value || 1)), aliases: i[2].value.split(',').map(x => x.trim()).filter(Boolean)}; }).filter(s => s.name);
  return c;
}
async function saveCfg(run) {
  try {
    cfg = readForm();
    await writeJson('config.json', cfg, 'critères modifiés depuis l\'app');
    if (run) { await gh('actions/workflows/collect.yml/dispatches', {method: 'POST', body: JSON.stringify({ref: 'main'})}); toast('Enregistré. Collecte lancée : reviens dans ~1 min et appuie sur ↻', 6000); }
    else toast('Critères enregistrés (pris en compte à la prochaine collecte)');
  } catch (e) { toast('Erreur : ' + e.message, 6000); }
}

// ---------- connexion / navigation ----------
function saveConn() { setLS('repo', $('g-repo').value.trim()); setLS('tok', $('g-tok').value.trim()); show('offers'); refresh(); }
function resetConn() { localStorage.clear(); $('g-tok').value = ''; toast('Connexion oubliée'); }
function show(t) {
  document.querySelectorAll('main > section').forEach(s => s.classList.toggle('hide', s.id !== 't-' + t));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => show(b.dataset.t));
$('g-repo').value = LS('repo') || '';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (conn().repo && conn().tok) refresh(); else show('set');
