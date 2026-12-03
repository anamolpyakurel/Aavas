/* Aavas: one script for every page. It runs only the parts a page needs. */
'use strict';

/* ================= helpers ================= */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const on = (el, event, fn) => el && el.addEventListener(event, fn);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const npr = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');
const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);

function toast(message) {
  const box = $('#toast') || $('#adm-toast');
  if (!box) return;
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(box.timer);
  box.timer = setTimeout(() => box.classList.remove('show'), 3200);
}

/* ================= data (kept in sync with the server) ================= */
let db = { me: null, users: [], listings: [], bookings: [], visits: [], requests: [], saved: {} };

const getUser = (id) => db.users.find((u) => u.id === id);
const getListing = (id) => db.listings.find((l) => l.id === id);
const ownerName = (l) => getUser(l.ownerId)?.name || 'Owner';
const currentUser = () => (db.me ? getUser(db.me.id) || null : null);

async function api(method, url, body) {
  const res = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}

async function refresh() {
  db = await api('GET', '/api/bootstrap');
  db.saved ||= {};
  window.dispatchEvent(new Event('refreshed'));
}

/* Change the screen right away, then tell the server. If the server says no, reload the real data. */
function send(method, url, body) {
  api(method, url, body).catch(async (err) => {
    toast(err.status === 401 ? 'Your session ended. Please sign in again.' : err.message);
    await refresh().catch(() => {});
  });
}

/* accounts: these wait for the server */
async function login(identifier, password) {
  try {
    await api('POST', '/api/login', { identifier, password });
    await refresh();
    return currentUser();
  } catch (err) {
    if (err.status === 429) throw err;
    return null;
  }
}
async function logout() {
  await api('POST', '/api/logout').catch(() => {});
  await refresh().catch(() => {});
}
async function signup(fields) {
  try {
    await api('POST', '/api/signup', fields);
    await refresh();
    return {};
  } catch (err) {
    return { error: err.message };
  }
}
async function decideRequest(id, approve) {
  try {
    const result = await api('PATCH', '/api/requests/' + id, { approve });
    await refresh();
    return result.note || '';
  } catch (err) {
    toast(err.message);
    await refresh().catch(() => {});
    return '';
  }
}
async function resetData() {
  await api('POST', '/api/reset').catch(() => {});
  await refresh().catch(() => {});
}
const addRequest = (fields) => api('POST', '/api/requests', fields).catch((err) => toast(err.message));

/* saved places, listings, bookings, visits: update now, save in the background */
function toggleSave(userId, listingId) {
  const list = (db.saved[userId] ||= []);
  const at = list.indexOf(listingId);
  if (at >= 0) list.splice(at, 1);
  else list.push(listingId);
  send('POST', '/api/saved/toggle', { listingId });
  return at < 0;
}
const savedIds = (userId) => db.saved[userId] || [];
function clearSaved(userId) {
  db.saved[userId] = [];
  send('POST', '/api/saved/clear');
}
function addListing(fields, owner) {
  const listing = { id: uid('l'), ownerId: owner.id, rating: 0, reviews: 0, verified: false, hue: Math.floor(Math.random() * 360), createdAt: new Date().toISOString(), ...fields };
  db.listings.unshift(listing);
  send('POST', '/api/listings', listing);
}
function removeListing(id) {
  db.listings = db.listings.filter((l) => l.id !== id);
  send('DELETE', '/api/listings/' + id);
}
function setVerified(id, verified) {
  getListing(id).verified = verified;
  send('PATCH', `/api/listings/${id}/verified`, { verified });
}
function adjustBeds(id, delta) {
  const l = getListing(id);
  l.beds = Math.max(0, l.beds + delta);
  send('PATCH', `/api/listings/${id}/beds`, { delta });
}
function createBooking(listingId, user) {
  const l = getListing(listingId);
  if (!l || l.beds < 1) return { error: 'No beds or units are left for this place.' };
  const booking = { id: uid('b'), listingId, userId: user.id, landlordId: l.ownerId, amount: l.price, status: 'held', createdAt: new Date().toISOString() };
  l.beds -= 1;
  db.bookings.unshift(booking);
  send('POST', '/api/bookings', { id: booking.id, listingId });
  return { booking };
}
function setBooking(id, status) {
  const b = db.bookings.find((x) => x.id === id);
  if (!b) return;
  if (status === 'refunded' && b.status !== 'refunded' && getListing(b.listingId)) getListing(b.listingId).beds += 1;
  b.status = status;
  send('PATCH', '/api/bookings/' + id, { status });
}
function addVisit(fields) {
  const visit = { id: uid('v'), createdAt: new Date().toISOString(), ...fields };
  db.visits.unshift(visit);
  send('POST', '/api/visits', visit);
}
function removeVisit(id) {
  db.visits = db.visits.filter((v) => v.id !== id);
  send('DELETE', '/api/visits/' + id);
}
function setRole(id, role) {
  getUser(id).role = role;
  send('PATCH', `/api/users/${id}/role`, { role });
}
function removeUser(id) {
  db.users = db.users.filter((u) => u.id !== id);
  send('DELETE', '/api/users/' + id);
}

/* a little building drawing for each listing, tinted by its hue */
function art(l) {
  const h = l.hue;
  const floors = { Hostel: 4, Flat: 5 }[l.type] || 2;
  const width = { Hostel: 190, Flat: 120 }[l.type] || 130;
  const x = (320 - width) / 2, top = 190 - floors * 28, cols = Math.floor(width / 34);
  let windows = '';
  for (let r = 0; r < floors; r++)
    for (let c = 0; c < cols; c++)
      windows += `<rect x="${(x + 12 + c * ((width - 24) / cols)).toFixed(1)}" y="${top + 8 + r * 28}" width="16" height="14" rx="2" fill="hsl(${h} 60% ${(r + c) % 3 ? 92 : 82}%)"/>`;
  return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(l.type)} illustration">
    <rect width="320" height="200" fill="hsl(${h} 38% 90%)"/><circle cx="262" cy="42" r="20" fill="hsl(40 90% 70%)"/>
    <path d="M0 150 L60 112 L120 146 L190 100 L260 142 L320 118 V200 H0Z" fill="hsl(${h} 30% 80%)"/>
    <rect x="${x}" y="${top}" width="${width}" height="${190 - top}" rx="3" fill="hsl(${h} 45% 30%)"/>
    <rect x="${x - 6}" y="${top - 8}" width="${width + 12}" height="9" rx="2" fill="hsl(${h} 45% 22%)"/>${windows}
    <rect x="149" y="160" width="22" height="30" rx="3" fill="hsl(40 90% 62%)"/>
    <rect y="190" width="320" height="10" fill="hsl(${h} 25% 62%)"/></svg>`;
}

/* ================= marketplace (index.html) ================= */
function startMarketplace() {
  const filters = { keyword: '', area: 'all', type: 'all', budget: 35000, sort: 'featured' };
  let compare = [];
  let lastFocus = null;
  const isLandlord = () => currentUser()?.role === 'landlord';
  const STATUS = { held: ['In escrow', 'amber'], released: ['Released to owner', 'green'], refunded: ['Refunded', 'grey'], disputed: ['Under review', 'red'] };
  const pill = (s) => `<span class="status status-${STATUS[s][1]}">${STATUS[s][0]}</span>`;
  const empty = (title, extra = '') => `<div class="empty"><strong>${title}</strong>${extra}</div>`;
  const signInButton = '<a class="btn btn-primary btn-sm" href="login.html">Sign in</a>';

  /* top bar */
  function renderNav() {
    const user = currentUser();
    if (!user) return;
    $('#nav-auth-area').innerHTML = `<span class="user-chip"><span class="avatar">${esc(user.name[0])}</span>${esc(user.name)}</span>
      ${user.role === 'admin' ? '<a href="admin.html" class="btn btn-outline btn-sm">Admin console</a>' : ''}
      <button class="btn btn-ghost btn-sm" id="signout-btn" type="button">Sign out</button>`;
    on($('#signout-btn'), 'click', async () => { await logout(); location.reload(); });
  }

  /* listings */
  function visibleListings() {
    const word = filters.keyword.trim().toLowerCase();
    const matchesType = (l) => filters.type === 'all' || (filters.type === 'Rooms' ? l.type.includes('Room') : l.type === filters.type);
    return db.listings
      .filter((l) => matchesType(l) && (filters.area === 'all' || l.area === filters.area) && l.price <= filters.budget &&
        (!word || `${l.title} ${l.landmark} ${l.area}`.toLowerCase().includes(word)))
      .sort((a, b) => {
        if (filters.sort === 'price-asc') return a.price - b.price;
        if (filters.sort === 'price-desc') return b.price - a.price;
        if (filters.sort === 'rating') return b.rating - a.rating;
        return b.verified - a.verified || b.rating - a.rating;
      });
  }

  function card(l) {
    const user = currentUser();
    const saved = user && savedIds(user.id).includes(l.id);
    const amenities = l.amenities.slice(0, 3).map((a) => `<span class="tag">${esc(a)}</span>`).join('');
    const more = l.amenities.length > 3 ? `<span class="tag">+${l.amenities.length - 3}</span>` : '';
    return `<article class="card">
      <div class="card-art">${art(l)}
        <span class="badge ${l.verified ? 'badge-verified' : 'badge-pending'}">${l.verified ? 'Verified' : 'Awaiting verification'}</span>
        <button type="button" class="save-btn${saved ? ' on' : ''}" data-save="${l.id}" aria-label="${saved ? 'Remove from saved' : 'Save place'}">${saved ? '♥' : '♡'}</button>
      </div>
      <div class="card-body">
        <div class="card-meta"><span class="type-tag">${esc(l.type)}</span>
          <span class="rating">${l.rating ? `★ ${l.rating.toFixed(1)} <small>(${l.reviews})</small>` : 'New'}</span></div>
        <h3>${esc(l.title)}</h3><p class="muted">${esc(l.landmark)}</p>
        <div class="tags">${amenities}${more}</div>
        <div class="card-foot">
          <div><strong class="price">${npr(l.price)}</strong><span class="muted"> / month</span>
            <div class="avail">${l.beds > 0 ? l.beds + ' open' : 'Fully booked'}</div></div>
          <div class="card-actions">
            <label class="cmp"><input type="checkbox" data-cmp="${l.id}" ${compare.includes(l.id) ? 'checked' : ''}> Compare</label>
            <button class="btn btn-primary btn-sm" data-open="${l.id}" type="button">View</button>
          </div>
        </div>
      </div>
    </article>`;
  }

  function renderListings() {
    const list = visibleListings();
    $('#results-summary').textContent = list.length ? `Showing ${list.length} place${list.length > 1 ? 's' : ''} across Kathmandu Valley` : 'No matches yet';
    $('#listings-grid').innerHTML = list.length ? list.map(card).join('') : empty('Nothing matches those filters.', '<p class="muted">Try a higher budget or another area.</p>');
    $('#compare-count').textContent = compare.length;
  }

  function renderStats() {
    const all = db.listings;
    const average = all.length ? Math.round(all.reduce((sum, l) => sum + l.price, 0) / all.length / 100) * 100 : 0;
    const stats = [
      [all.length, 'places listed'],
      [all.filter((l) => l.verified).length, 'verified by our team'],
      [npr(average), 'average monthly rent'],
      [all.reduce((sum, l) => sum + l.beds, 0), 'beds and units open'],
    ];
    $('#hero-stats-strip').innerHTML = stats.map(([number, label]) => `<div><strong>${number}</strong><span>${label}</span></div>`).join('');
  }

  function renderSaved() {
    const user = currentUser();
    const grid = $('#saved-listings-grid');
    if (!user) { grid.innerHTML = empty('Sign in to keep a shortlist.', signInButton); return; }
    const places = savedIds(user.id).map(getListing).filter(Boolean);
    $('#saved-count').textContent = places.length;
    grid.innerHTML = places.length ? places.map(card).join('') : empty('Nothing saved yet.', '<p class="muted">Tap the heart on any place to shortlist it.</p>');
  }

  /* bookings and visits */
  function renderBookings() {
    const user = currentUser();
    if (!user) {
      $('#tenant-bookings-list').innerHTML = empty('Sign in to see your bookings.', signInButton);
      $('#scheduled-visits-list').innerHTML = '';
      return;
    }
    const bookings = db.bookings.filter((b) => b.userId === user.id);
    $('#tenant-bookings-list').innerHTML = bookings.length ? bookings.map((b) => {
      const title = getListing(b.listingId)?.title || 'Removed listing';
      const buttons = b.status === 'held' ? `
        <button class="btn btn-primary btn-sm" data-act="release" data-id="${b.id}">Confirm move-in</button>
        <button class="btn btn-outline btn-sm" data-act="refund" data-id="${b.id}">Cancel &amp; refund</button>
        <button class="btn btn-ghost btn-sm" data-act="dispute" data-id="${b.id}">Report a problem</button>` : '';
      return `<div class="row-card"><div><strong>${esc(title)}</strong><p>${npr(b.amount)} deposit · ${new Date(b.createdAt).toLocaleDateString()}</p></div>
        <div class="row-actions">${pill(b.status)}${buttons}</div></div>`;
    }).join('') : empty('No deposits yet.', '<p class="muted">Reserve a place from Explore and it will show up here.</p>');

    const visits = db.visits.filter((v) => v.userId === user.id);
    $('#scheduled-visits-list').innerHTML = visits.length ? visits.map((v) => `<div class="row-card">
      <div><strong>${esc(getListing(v.listingId)?.title || 'Removed listing')}</strong><p>${esc(v.date)} at ${esc(v.time)}</p></div>
      <div class="row-actions"><button class="btn btn-ghost btn-sm" data-act="cancel-visit" data-id="${v.id}">Cancel visit</button></div></div>`).join('')
      : empty('No visits scheduled.', '<p class="muted">Open any place and pick a date to see it in person first.</p>');
    $('#booking-count').textContent = bookings.filter((b) => b.status === 'held').length;
  }

  /* landlord hub */
  function renderLandlord() {
    const user = currentUser();
    const ok = isLandlord();
    $('#landlord-auth-guard').style.display = ok ? 'none' : 'flex';
    $('#add-listing-panel').style.opacity = ok ? 1 : 0.5;
    $('#landlord-welcome').textContent = ok ? `Welcome back, ${user.name}. Here is how your places are doing.` : 'Manage your hostels, flats, occupancy and escrow payouts.';
    const mine = ok ? db.listings.filter((l) => l.ownerId === user.id) : [];
    const bookings = ok ? db.bookings.filter((b) => b.landlordId === user.id) : [];
    const total = (status) => bookings.filter((b) => b.status === status).reduce((sum, b) => sum + b.amount, 0);
    $('#kpi-listings').textContent = mine.length;
    $('#kpi-escrow').textContent = npr(total('held'));
    $('#kpi-released').textContent = npr(total('released'));
    $('#kpi-beds').textContent = mine.reduce((sum, l) => sum + l.beds, 0);

    $('#landlord-bookings-list').innerHTML = bookings.length ? bookings.map((b) => `<div class="row-card">
      <div><strong>${esc(getListing(b.listingId)?.title || 'Removed')}</strong><p>${esc(getUser(b.userId)?.name || 'Tenant')} · ${npr(b.amount)}</p></div>
      <div class="row-actions">${pill(b.status)}</div></div>`).join('')
      : empty(ok ? 'No booking requests yet.' : 'Sign in as a landlord to see requests.');

    $('#landlord-inventory-list').innerHTML = mine.length ? mine.map((l) => `<div class="row-card">
      <div><strong>${esc(l.title)}</strong><p>${esc(l.type)} · ${npr(l.price)} · ${l.verified ? 'Verified' : 'Waiting for admin check'}</p></div>
      <div class="row-actions"><div class="stepper">
        <button data-bed="-1" data-id="${l.id}" aria-label="Fewer open">−</button><span>${l.beds} open</span><button data-bed="1" data-id="${l.id}" aria-label="More open">+</button></div>
        <button class="btn btn-ghost btn-sm" data-act="remove-listing" data-id="${l.id}">Remove</button></div></div>`).join('')
      : empty(ok ? 'You have not listed anything yet.' : 'Your listings will appear here.');
  }

  function renderAll() { renderStats(); renderListings(); renderSaved(); renderBookings(); renderLandlord(); }

  /* pop-up window */
  function openModal(html, wide) {
    lastFocus = document.activeElement;
    $('#modal-content').innerHTML = html;
    $('#modal-card-box').classList.toggle('wide', !!wide);
    $('#booking-modal').classList.add('open');
    $('#close-modal-btn').focus();
  }
  function closeModal() {
    lastFocus?.focus?.();
    $('#booking-modal').classList.remove('open');
    if (location.hash.startsWith('#listing-')) history.replaceState(null, '', location.pathname);
  }

  function showDetail(id) {
    const l = getListing(id);
    if (!l) return;
    const times = ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM'];
    openModal(`<div class="detail"><div class="detail-art">${art(l)}</div><div class="detail-body">
      <span class="type-tag">${esc(l.type)}</span> <span class="badge-inline ${l.verified ? 'ok' : ''}">${l.verified ? 'Verified' : 'Awaiting verification'}</span>
      <h2>${esc(l.title)}</h2><p class="muted">${esc(l.landmark)} · ${esc(l.area)}</p>
      <p class="detail-price"><strong>${npr(l.price)}</strong> per month · ${l.beds > 0 ? l.beds + ' open' : 'fully booked'}</p>
      <p>${esc(l.specs)}</p><p class="muted">${esc(l.rules)}</p>
      <div class="tags">${l.amenities.map((a) => `<span class="tag">${esc(a)}</span>`).join('')}</div>
      <p class="muted small">Listed by ${esc(ownerName(l))}</p>
      <div class="detail-actions">
        <form id="visit-form" class="inline-form">
          <label>Visit date<input type="date" id="visit-date" min="${today()}" required></label>
          <label>Time<select id="visit-time">${times.map((t) => `<option>${t}</option>`).join('')}</select></label>
          <button class="btn btn-outline" type="submit">Book a visit</button>
        </form>
        <button class="btn btn-primary btn-full" id="reserve-btn" type="button" ${l.beds < 1 ? 'disabled' : ''}>Reserve with escrow · ${npr(l.price)}</button>
        <p class="muted small">Your deposit is held by eSewa escrow. Nothing reaches the owner until you confirm move-in.</p>
      </div></div></div>`, true);

    on($('#visit-form'), 'submit', (e) => {
      e.preventDefault();
      const user = currentUser();
      if (!user) return toast('Please sign in to book a visit.');
      if (user.role !== 'user') return toast('Visits can be booked from a tenant account.');
      addVisit({ listingId: id, userId: user.id, date: $('#visit-date').value, time: $('#visit-time').value });
      closeModal(); renderBookings(); toast('Visit booked. We have told the owner.');
    });
    on($('#reserve-btn'), 'click', () => {
      const user = currentUser();
      if (!user) return toast('Please sign in to reserve.');
      if (user.role !== 'user') return toast('Only tenant accounts can reserve a place.');
      const result = createBooking(id, user);
      if (result.error) return toast(result.error);
      closeModal(); renderAll();
      toast(`Deposit of ${npr(result.booking.amount)} is now held in escrow.`);
      switchView('bookings');
    });
  }

  function showCompare() {
    if (compare.length < 2) return toast('Pick at least two places to compare.');
    const places = compare.map(getListing).filter(Boolean);
    const rows = [
      ['Type', (l) => l.type], ['Rent', (l) => npr(l.price)], ['Area', (l) => l.area],
      ['Rating', (l) => (l.rating ? l.rating.toFixed(1) : 'New')], ['Open', (l) => l.beds],
      ['Verified', (l) => (l.verified ? 'Yes' : 'Not yet')], ['Amenities', (l) => l.amenities.join(', ')],
    ];
    openModal(`<h2>Compare places</h2><div class="table-scroll"><table class="cmp-table">
      <thead><tr><th></th>${places.map((l) => `<th>${esc(l.title)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, get]) => `<tr><th>${label}</th>${places.map((l) => `<td>${esc(get(l))}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`, true);
  }

  function requestModal() {
    const user = currentUser() || {};
    const areas = ['Lalitpur', 'Patan', 'Baneshwor', 'Thamel', 'Kirtipur', 'Chabahil'];
    openModal(`<h2>Ask to become a landlord</h2><p class="muted">Our admin team checks every owner before they can publish.</p>
      <form id="req-form" class="stacked-form">
        <div class="form-row">
          <div class="form-group"><label>Full name<input id="rq-name" value="${esc(user.name || '')}" required></label></div>
          <div class="form-group"><label>Mobile<input id="rq-phone" pattern="[0-9]{10}" value="${esc(user.phone || '')}" required></label></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Email<input type="email" id="rq-email" value="${esc(user.email || '')}" required></label></div>
          <div class="form-group"><label>Neighborhood<select id="rq-area">${areas.map((a) => `<option>${a}</option>`).join('')}</select></label></div>
        </div>
        <div class="form-group"><label>Property name<input id="rq-prop" required></label></div>
        <div class="form-group"><label>Anything we should know?<textarea id="rq-msg" required></textarea></label></div>
        <button class="btn btn-primary btn-full" type="submit">Send request</button>
      </form>`);
    on($('#req-form'), 'submit', (e) => {
      e.preventDefault();
      addRequest({ name: $('#rq-name').value, phone: $('#rq-phone').value, email: $('#rq-email').value, area: $('#rq-area').value, property: $('#rq-prop').value, message: $('#rq-msg').value });
      closeModal(); toast('Request sent. We will get back to you soon.');
    });
  }

  function switchView(name) {
    $$('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
    $$('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-' + name));
    scrollTo(0, 0);
  }

  /* wiring */
  $$('.nav-tab').forEach((t) => on(t, 'click', () => switchView(t.dataset.view)));
  on($('#filter-keyword'), 'input', (e) => { filters.keyword = e.target.value; renderListings(); });
  on($('#filter-area'), 'change', (e) => { filters.area = e.target.value; renderListings(); });
  on($('#sort-select'), 'change', (e) => { filters.sort = e.target.value; renderListings(); });
  on($('#filter-budget'), 'input', (e) => { filters.budget = +e.target.value; $('#budget-display').textContent = npr(filters.budget); renderListings(); });

  const showTypePill = () => $$('.type-pill').forEach((p) => p.classList.toggle('active', p.dataset.qtype === filters.type));
  on($('#filter-type'), 'change', (e) => { filters.type = e.target.value; showTypePill(); renderListings(); });
  $$('.type-pill').forEach((p) => on(p, 'click', () => { filters.type = p.dataset.qtype; $('#filter-type').value = filters.type; showTypePill(); renderListings(); }));

  on($('#reset-filters-btn'), 'click', () => {
    Object.assign(filters, { keyword: '', area: 'all', type: 'all', budget: 35000, sort: 'featured' });
    $('#filter-keyword').value = ''; $('#filter-area').value = 'all'; $('#filter-type').value = 'all';
    $('#filter-budget').value = 35000; $('#budget-display').textContent = npr(35000); $('#sort-select').value = 'featured';
    showTypePill(); renderListings();
  });
  on($('#open-compare-btn'), 'click', showCompare);
  on($('#clear-saved-btn'), 'click', () => { const u = currentUser(); if (u) { clearSaved(u.id); renderAll(); toast('Saved list cleared.'); } });
  on($('#request-landlord-modal-btn'), 'click', requestModal);
  on($('#open-add-listing-btn'), 'click', () => {
    if (!isLandlord()) return toast('Sign in with a landlord account to publish.');
    $('#add-listing-panel').scrollIntoView({ behavior: 'smooth' });
    $('#new-title').focus();
  });
  on($('#close-modal-btn'), 'click', closeModal);
  on($('#booking-modal'), 'click', (e) => { if (e.target.id === 'booking-modal') closeModal(); });
  on(document, 'keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  /* one click handler for every button inside the lists */
  on(document, 'click', (e) => {
    const t = e.target.closest('[data-save],[data-open],[data-act],[data-bed]');
    if (!t) return;
    const user = currentUser();
    if (t.dataset.open) return showDetail(t.dataset.open);
    if (t.dataset.save) {
      if (!user) return toast('Sign in to save places.');
      const saved = toggleSave(user.id, t.dataset.save);
      renderListings(); renderSaved();
      return toast(saved ? 'Saved to your shortlist.' : 'Removed from saved.');
    }
    if (t.dataset.bed) { adjustBeds(t.dataset.id, +t.dataset.bed); return renderAll(); }
    const messages = {
      release: ['released', 'Move-in confirmed. The deposit has gone to the owner.'],
      refund: ['refunded', 'Deposit refunded to your eSewa wallet.'],
      dispute: ['disputed', 'Reported. Our admin team will review it.'],
    };
    const { act, id } = t.dataset;
    if (messages[act]) { setBooking(id, messages[act][0]); toast(messages[act][1]); }
    if (act === 'cancel-visit') { removeVisit(id); toast('Visit cancelled.'); }
    if (act === 'remove-listing') { removeListing(id); toast('Listing removed.'); }
    renderAll();
  });
  on(document, 'change', (e) => {
    const id = e.target.dataset?.cmp;
    if (!id) return;
    if (e.target.checked && compare.length >= 3) { e.target.checked = false; return toast('You can compare up to three places.'); }
    compare = e.target.checked ? [...compare, id] : compare.filter((x) => x !== id);
    $('#compare-count').textContent = compare.length;
  });

  on($('#new-listing-form'), 'submit', (e) => {
    e.preventDefault();
    if (!isLandlord()) return toast('Sign in with a landlord account to publish.');
    const type = $('#new-type').value;
    addListing({
      title: $('#new-title').value.trim(), area: $('#new-area').value, type: type === 'Rooms' ? 'Private Room' : type,
      price: +$('#new-price').value, beds: +$('#new-beds').value, specs: $('#new-specs').value.trim(), landmark: $('#new-landmark').value.trim(),
      rules: $('#new-rules').value.trim(), amenities: $('#new-amenities').value.split(',').map((a) => a.trim()).filter(Boolean),
    }, currentUser());
    e.target.reset(); renderAll(); toast('Published. It will show a Verified badge once admin approves it.');
  });

  window.addEventListener('refreshed', () => { renderNav(); renderAll(); });
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#listing-')) showDetail(location.hash.slice(9)); });
  renderNav(); renderAll();
  if (location.hash === '#landlord') switchView('landlord');
  if (location.hash.startsWith('#listing-')) showDetail(location.hash.slice(9));
}

/* ================= sign in and sign up pages ================= */
function startAuth() {
  const showError = (selector, message) => { const box = $(selector); box.textContent = message; box.className = 'auth-alert error'; box.style.display = 'block'; };
  const BAD_LOGIN = 'That username, email, mobile number or password does not match. Please try again.';

  $$('.toggle-pass').forEach((button) => on(button, 'click', () => {
    const input = document.getElementById(button.dataset.target);
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    button.textContent = hidden ? 'Hide' : 'Show';
  }));

  on($('#user-login-form'), 'submit', async (e) => {
    e.preventDefault();
    try {
      const user = await login($('#user-login-id').value, $('#user-login-pass').value);
      if (!user) return showError('#user-login-alert', BAD_LOGIN);
      location.href = { admin: 'admin.html', landlord: 'index.html#landlord' }[user.role] || 'index.html';
    } catch (err) { showError('#user-login-alert', err.message); }
  });

  on($('#landlord-login-form'), 'submit', async (e) => {
    e.preventDefault();
    try {
      const user = await login($('#login-identifier').value, $('#login-password').value);
      if (!user) return showError('#auth-alert', BAD_LOGIN);
      if (user.role !== 'landlord') {
        await logout();
        return showError('#auth-alert', 'This account is not a verified landlord yet. Request access from the sign up page.');
      }
      location.href = 'index.html#landlord';
    } catch (err) { showError('#auth-alert', err.message); }
  });
  on($('#forgot-pass-link'), 'click', (e) => { e.preventDefault(); toast('Please email admin@aavas.com and we will reset it for you.'); });

  on($('#signup-form'), 'submit', async (e) => {
    e.preventDefault();
    if ($('#signup-password').value !== $('#signup-confirm').value) return showError('#signup-alert', 'The two passwords do not match.');
    const result = await signup({
      name: $('#signup-name').value, username: $('#signup-username').value, phone: $('#signup-phone').value,
      email: $('#signup-email').value, password: $('#signup-password').value,
    });
    if (result.error) return showError('#signup-alert', result.error);
    location.href = 'index.html';
  });

  const modal = $('#admin-request-modal');
  if (modal) {
    const close = () => modal.classList.remove('open');
    on($('#open-admin-msg-link'), 'click', (e) => { e.preventDefault(); modal.classList.add('open'); });
    on($('#close-req-modal'), 'click', close);
    on(modal, 'click', (e) => { if (e.target === modal) close(); });
    on($('#direct-landlord-req-form'), 'submit', (e) => {
      e.preventDefault();
      addRequest({ name: $('#req-name').value, phone: $('#req-phone').value, email: $('#req-email').value, area: $('#req-area').value, property: $('#req-property').value, message: $('#req-message').value });
      e.target.reset(); close(); toast('Request sent. Our admin team will contact you soon.');
    });
  }
}

/* ================= admin console (admin.html) ================= */
function startAdmin() {
  const TITLES = {
    overview: ['Platform overview', 'A live snapshot of users, properties and escrow holdings.'],
    requests: ['Landlord requests', 'Review owners who asked to list on Aavas.'],
    users: ['User directory', 'Everyone with an account, and what they can do.'],
    listings: ['Hostels, flats and rooms', 'Verify or remove properties on the marketplace.'],
    escrow: ['Escrow ledger', 'Deposits held, released and disputed.'],
  };
  const dateOf = (d) => new Date(d).toLocaleDateString();
  const badge = (text, color) => `<span class="adm-badge adm-badge-${color}">${text}</span>`;
  const button = (label, act, id, style = 'adm-btn-outline') => `<button type="button" class="adm-btn ${style} adm-btn-sm" data-act="${act}" data-id="${id}">${label}</button>`;

  function table(headings, rows, emptyMessage) {
    if (!rows.length) return `<div class="adm-empty">${emptyMessage}</div>`;
    return `<table class="adm-table"><thead><tr>${headings.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function requestsTable(limit) {
    let list = [...db.requests].sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1));
    if (limit) list = list.filter((r) => r.status === 'pending').slice(0, limit);
    return table(['Applicant', 'Property', 'Message', 'Status', ''], list.map((r) => [
      `<strong>${esc(r.name)}</strong><br><span class="adm-sub">${esc(r.email)} · ${esc(r.phone)}</span>`,
      `${esc(r.property)}<br><span class="adm-sub">${esc(r.area)}</span>`,
      `<span class="adm-msg">${esc(r.message)}</span>`,
      badge(r.status, { pending: 'amber', approved: 'green' }[r.status] || 'grey'),
      r.status === 'pending' ? button('Approve', 'approve', r.id, 'adm-btn-primary') + ' ' + button('Decline', 'decline', r.id) : '',
    ]), 'No requests waiting. Nice and tidy.');
  }

  function listingsTable(type, onlyPending) {
    const list = db.listings.filter((l) => (!type || type === 'all' || l.type === type) && (!onlyPending || !l.verified));
    return table(['Property', 'Type', 'Rent', 'Open', 'Owner', 'Status', ''], list.map((l) => [
      `<strong>${esc(l.title)}</strong><br><span class="adm-sub">${esc(l.area)}</span>`, esc(l.type), npr(l.price), l.beds, esc(ownerName(l)),
      l.verified ? badge('Verified', 'green') : badge('Pending', 'amber'),
      (l.verified ? button('Unverify', 'unverify', l.id) : button('Verify', 'verify', l.id, 'adm-btn-primary')) + ' ' + button('Remove', 'rm-listing', l.id, 'adm-btn-danger'),
    ]), onlyPending ? 'Every listing is verified.' : 'No properties match.');
  }

  function usersTable() {
    const search = $('#adm-user-search').value.trim().toLowerCase();
    const role = $('#adm-user-role-filter').value;
    const self = currentUser();
    const list = db.users.filter((u) => (role === 'all' || u.role === role) && (!search || `${u.name}${u.email}${u.phone}`.toLowerCase().includes(search)));
    return table(['Name', 'Contact', 'Role', 'Joined', ''], list.map((u) => {
      let actions = '<span class="adm-sub">You</span>';
      if (u.id !== self.id) {
        if (u.role === 'user') actions = button('Make landlord', 'promote', u.id);
        else if (u.role === 'landlord') actions = button('Revoke landlord', 'demote', u.id);
        else actions = '';
        actions += ' ' + button('Remove', 'rm-user', u.id, 'adm-btn-danger');
      }
      return [`<strong>${esc(u.name)}</strong>`, `${esc(u.email)}<br><span class="adm-sub">${esc(u.phone)}</span>`,
        badge(u.role, { admin: 'dark', landlord: 'green' }[u.role] || 'grey'), dateOf(u.joined), actions];
    }), 'No accounts match that search.');
  }

  function escrowTable() {
    const colors = { held: 'amber', released: 'green', refunded: 'grey', disputed: 'red' };
    return table(['Deposit', 'Tenant', 'Owner', 'Amount', 'Status', ''], db.bookings.map((b) => [
      `<strong>${esc(getListing(b.listingId)?.title || 'Removed listing')}</strong><br><span class="adm-sub">${dateOf(b.createdAt)}</span>`,
      esc(getUser(b.userId)?.name || 'Unknown'), esc(getUser(b.landlordId)?.name || 'Unknown'), npr(b.amount), badge(b.status, colors[b.status]),
      b.status === 'held' || b.status === 'disputed' ? button('Release to owner', 'release', b.id, 'adm-btn-primary') + ' ' + button('Refund tenant', 'refund', b.id) : '',
    ]), 'No escrow activity yet.');
  }

  function renderNumbers() {
    const sum = (status) => db.bookings.filter((b) => b.status === status).reduce((total, b) => total + b.amount, 0);
    const pending = db.requests.filter((r) => r.status === 'pending').length;
    const open = db.bookings.filter((b) => b.status === 'held' || b.status === 'disputed').length;
    const cards = [
      ['Accounts', db.users.length, `${db.users.filter((u) => u.role === 'landlord').length} landlords`],
      ['Properties', db.listings.length, `${db.listings.filter((l) => l.verified).length} verified`],
      ['Requests waiting', pending, 'landlord approvals'],
      ['Held in escrow', npr(sum('held')), 'awaiting move-in'],
      ['Released', npr(sum('released')), 'paid to owners'],
      ['Disputes', db.bookings.filter((b) => b.status === 'disputed').length, 'need a decision'],
    ];
    $('#adm-kpi-grid').innerHTML = cards.map(([label, value, note]) => `<div class="adm-kpi"><span>${label}</span><strong>${value}</strong><em>${note}</em></div>`).join('');
    $('#side-count-requests').textContent = pending;
    $('#side-count-users').textContent = db.users.length;
    $('#side-count-listings').textContent = db.listings.length;
    $('#side-count-escrow').textContent = open;
  }

  function render() {
    renderNumbers();
    $('#overview-requests-table').innerHTML = requestsTable(4);
    $('#overview-unverified-table').innerHTML = listingsTable('all', true);
    $('#adm-requests-table').innerHTML = requestsTable();
    $('#adm-users-table').innerHTML = usersTable();
    $('#adm-listings-table').innerHTML = listingsTable($('#adm-listing-type-filter').value);
    $('#adm-escrow-table').innerHTML = escrowTable();
  }

  function showPanel(name) {
    $$('.sidebar-btn').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
    $$('.admin-section').forEach((s) => s.classList.toggle('active', s.id === 'panel-' + name));
    $('#adm-page-title').textContent = TITLES[name][0];
    $('#adm-page-sub').textContent = TITLES[name][1];
  }

  function showPage() {
    const user = currentUser();
    const isAdmin = user?.role === 'admin';
    $('#admin-gate').style.display = isAdmin ? 'none' : 'flex';
    $('#admin-shell').style.display = isAdmin ? 'flex' : 'none';
    if (!isAdmin) return;
    $('#adm-operator-name').textContent = user.name;
    $('#adm-operator-email').textContent = user.email;
    render();
  }

  on($('#admin-login-form'), 'submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#admin-login-alert');
    const fail = (message) => { alertBox.textContent = message; alertBox.style.display = 'block'; };
    try {
      const user = await login($('#adm-id').value, $('#adm-pass').value);
      if (user?.role === 'admin') { alertBox.style.display = 'none'; return showPage(); }
      if (user) await logout();
      fail('Those details do not match an administrator account.');
    } catch (err) { fail(err.message); }
  });
  on($('#adm-logout-btn'), 'click', async () => { await logout(); showPage(); });
  on($('#adm-reset-btn'), 'click', async () => {
    if (confirm('Reset all data back to the starting set? Your admin session will end.')) { await resetData(); showPage(); }
  });
  $$('.sidebar-btn').forEach((b) => on(b, 'click', () => showPanel(b.dataset.panel)));
  ['adm-user-search', 'adm-user-role-filter', 'adm-listing-type-filter'].forEach((id) => on($('#' + id), 'input', render));

  on(document, 'click', async (e) => {
    const jump = e.target.closest('[data-jump]');
    if (jump) return showPanel(jump.dataset.jump);
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const { act, id } = t.dataset;
    if (act === 'approve') { toast('Approved. The account is now a landlord.' + (await decideRequest(id, true))); return render(); }
    if (act === 'decline') { await decideRequest(id, false); toast('Request declined.'); return render(); }
    const actions = {
      verify: () => { setVerified(id, true); toast('Listing verified.'); },
      unverify: () => { setVerified(id, false); toast('Verification removed.'); },
      'rm-listing': () => confirm('Remove this listing?') && (removeListing(id), toast('Listing removed.')),
      promote: () => { setRole(id, 'landlord'); toast('Account promoted to landlord.'); },
      demote: () => { setRole(id, 'user'); toast('Landlord access revoked.'); },
      'rm-user': () => confirm('Remove this account?') && (removeUser(id), toast('Account removed.')),
      release: () => { setBooking(id, 'released'); toast('Deposit released to the owner.'); },
      refund: () => { setBooking(id, 'refunded'); toast('Deposit refunded to the tenant.'); },
    };
    actions[act]?.();
    render();
  });

  window.addEventListener('refreshed', () => { if (currentUser()) render(); });
  showPage();
}

/* ================= support chat (every page) ================= */
function startSupport() {
  const AREAS = { lalitpur: 'Lalitpur', sanepa: 'Lalitpur', jhamsikhel: 'Lalitpur', patan: 'Patan', kupondole: 'Patan', baneshwor: 'Baneshwor', maitidevi: 'Baneshwor', tinkune: 'Baneshwor', thamel: 'Thamel', baluwatar: 'Thamel', lazimpat: 'Thamel', kirtipur: 'Kirtipur', tu: 'Kirtipur', chabahil: 'Chabahil', boudha: 'Chabahil' };

  const root = document.createElement('div');
  root.className = 'sp-root';
  root.innerHTML = `
    <button class="sp-fab" type="button" aria-label="Open Aavas support chat" aria-expanded="false">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/></svg><span>Help</span></button>
    <section class="sp-panel" aria-label="Aavas support chat" hidden>
      <header><div class="sp-av">A</div><div><strong>Asha</strong><span>Aavas AI support</span></div><button class="sp-x" type="button" aria-label="Close chat">&times;</button></header>
      <div class="sp-log" role="log" aria-live="polite"></div><div class="sp-chips"></div>
      <form class="sp-form"><input type="text" placeholder="Ask about booking, escrow, or find a place…" aria-label="Your message" autocomplete="off"><button type="submit" class="sp-send">Send</button></form>
    </section>`;
  document.body.appendChild(root);
  const fab = root.querySelector('.sp-fab'), panel = root.querySelector('.sp-panel'), log = root.querySelector('.sp-log');
  const chips = root.querySelector('.sp-chips'), form = root.querySelector('.sp-form'), input = form.querySelector('input');
  let busy = false;

  const addMessage = (who, html) => { const d = document.createElement('div'); d.className = 'sp-msg sp-' + who; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; };
  const setChips = (labels) => { chips.innerHTML = labels.map((c) => `<button type="button">${c}</button>`).join(''); };

  function openChat(show) {
    panel.hidden = !show;
    fab.setAttribute('aria-expanded', show);
    fab.classList.toggle('hide', show);
    if (!show) return;
    if (!log.children.length) {
      const user = currentUser();
      addMessage('bot', `Hi${user ? ' ' + esc(user.name.split(' ')[0]) : ''}, I'm Asha. I can help you find a place, explain how escrow works, or sort out a booking. What do you need?`);
      setChips(['Find a flat under 20000', 'How does escrow work?', 'Cancel a booking', 'Become a landlord']);
    }
    input.focus();
  }

  /* find places from a plain sentence like "girls hostel in Sanepa under 13000" */
  function findPlaces(text) {
    const t = text.toLowerCase();
    const type = /hostel/.test(t) ? 'Hostel' : /flat|bhk|studio|apartment/.test(t) ? 'Flat' : /shared/.test(t) ? 'Shared Room' : /room/.test(t) ? 'Room' : null;
    const area = Object.keys(AREAS).filter((k) => new RegExp('\\b' + k + '\\b').test(t)).map((k) => AREAS[k])[0] || null;
    const number = t.replace(/,/g, '').match(/(\d{4,6})|(\d{1,2})\s?k\b/);
    const max = number ? (number[1] ? +number[1] : +number[2] * 1000) : null;
    const girls = /girl|women|female/.test(t);
    const places = db.listings
      .filter((l) => l.beds > 0 && (!type || (type === 'Room' ? l.type.includes('Room') : l.type === type)) && (!area || l.area === area) && (!max || l.price <= max) && (!girls || l.amenities.includes('Girls Only')))
      .sort((a, b) => b.verified - a.verified || a.price - b.price).slice(0, 3);
    return { places, asked: !!(type || area || max || girls) };
  }

  function reply(text) {
    const t = text.toLowerCase();
    const user = currentUser();
    if (/^(hi|hello|hey|namaste|good (morning|evening))\b/.test(t)) return 'Namaste! What can I help you with today?';
    if (/escrow|esewa|deposit|safe|scam|fraud/.test(t)) return 'When you reserve a place, your deposit goes into eSewa escrow, not straight to the owner. Visit the place, and if everything matches the listing, tap <b>Confirm move-in</b> in your Bookings tab to release it. If it doesn\'t match, cancel for a full refund.';
    if (/cancel|refund|money back/.test(t)) return 'You can cancel any held deposit from <b>Bookings</b> with <b>Cancel &amp; refund</b>. The full amount returns to your eSewa wallet. If the owner is the problem, use <b>Report a problem</b> and an admin will review it.';
    if (/visit|see the|viewing|schedule/.test(t)) return 'Open any listing and choose <b>Book a visit</b>. Pick a date and time, and the owner is notified. We suggest visiting before you reserve.';
    if (/landlord|owner|list my|\bhost\b|publish/.test(t)) return 'Landlord accounts are verified by our team. Use <b>Request landlord access</b> on the Sign up page (or the Landlord Hub tab), tell us about your property, and an admin will review it. New listings show a Verified badge after approval.';
    if (/broker|commission|fee|charge|cost/.test(t)) return 'No broker commission. You deal directly with owners. Your deposit is held in escrow and you don\'t pay Aavas anything extra for booking.';
    if (/password|login|sign ?in|account|sign ?up|register/.test(t)) return 'You can create a free account on the <a href="signup.html">Sign up</a> page and sign in at <a href="login.html">Sign in</a>. If you forgot your password, email <a href="mailto:admin@aavas.com">admin@aavas.com</a> and we\'ll reset it.';
    if (/human|person|agent|call|contact|talk to|whatsapp|email/.test(t)) return 'Of course. Email <a href="mailto:admin@aavas.com">admin@aavas.com</a> or WhatsApp <b>+977-9801000001</b>. Our team replies during the day, Sunday to Friday.';
    if (/my (booking|deposit|visit)|status/.test(t)) {
      if (!user) return 'Please <a href="login.html">sign in</a> and I can tell you about your bookings.';
      const mine = db.bookings.filter((b) => b.userId === user.id);
      const visits = db.visits.filter((v) => v.userId === user.id);
      return `You have <b>${mine.length}</b> deposit${mine.length === 1 ? '' : 's'} (${mine.filter((b) => b.status === 'held').length} in escrow) and <b>${visits.length}</b> scheduled visit${visits.length === 1 ? '' : 's'}. Open the Bookings tab for details.`;
    }
    if (/thank|thanks|dhanyabad/.test(t)) return 'You\'re welcome! Ask anytime.';
    const { places, asked } = findPlaces(text);
    if (asked || /find|show|look|search|recommend|cheap|place|stay|rent/.test(t)) {
      if (!places.length) return 'I couldn\'t find an open place for that. Try a higher budget or another area. Say something like "hostel in Sanepa" or "flat under 25000".';
      const page = location.pathname.endsWith('index.html') || location.pathname.endsWith('/') ? '' : 'index.html';
      return `Here ${places.length === 1 ? 'is a match' : 'are some matches'}:<ul>${places.map((l) => `<li><a href="${page}#listing-${l.id}">${esc(l.title)}</a><br><small>${npr(l.price)}/mo · ${esc(l.area)}${l.verified ? ' · Verified' : ''}</small></li>`).join('')}</ul>`;
    }
    return 'I\'m not sure I got that. I can help find places (try "girls hostel in Sanepa under 13000"), explain escrow, or help with bookings. Or I can connect you to our team.';
  }

  function send(text) {
    if (busy) return;
    busy = true;
    addMessage('user', esc(text));
    chips.innerHTML = '';
    const typing = addMessage('bot sp-typing', '<span></span><span></span><span></span>');
    setTimeout(() => {
      typing.remove();
      addMessage('bot', reply(text));
      busy = false;
      setChips(['Find a hostel', 'How does escrow work?', 'Talk to a person']);
    }, 550 + Math.random() * 400);
  }

  on(fab, 'click', () => openChat(true));
  on(root.querySelector('.sp-x'), 'click', () => openChat(false));
  on(document, 'keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) openChat(false); });
  on(chips, 'click', (e) => { if (e.target.tagName === 'BUTTON') send(e.target.textContent); });
  on(form, 'submit', (e) => { e.preventDefault(); const text = input.value.trim(); if (text) { input.value = ''; send(text); } });
}

/* ================= start ================= */
function showServerWarning() {
  const bar = document.createElement('div');
  bar.setAttribute('role', 'alert');
  bar.className = 'server-warning';
  bar.innerHTML = 'Cannot reach the Aavas server. Run <code>npm start</code> in the project folder, then open <b>http://localhost:3000</b>.';
  document.body.appendChild(bar);
}

refresh().catch(showServerWarning).then(() => {
  if ($('#listings-grid')) startMarketplace();
  if ($('#admin-gate')) startAdmin();
  startAuth();
  startSupport();
});
