(function () {
  'use strict';

  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  // mobile menu
  var toggle = $('.nav-toggle');
  var nav = $('#nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open);
    });
    nav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // sections ease in as they come up the page; nothing is hidden unless this runs
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        seen.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    $$('.section-head, .board .split > *, .board.member .wrap > *, .statement, .signoff, .ledger > div, ' +
       '.district-rows > li, .match-grid > *, .questions > h2, .district-table > *, .club-page .split > *').forEach(function (el) {
      var i = Array.prototype.indexOf.call(el.parentNode.children, el);
      el.classList.add('reveal');
      el.style.transitionDelay = Math.min(i, 5) * 70 + 'ms';
      seen.observe(el);
    });
  }

  // the skip link moves focus as well as the view (and still works on the 404 page, which sets a base URL)
  var skip = $('.skip');
  var main = $('#main');
  if (skip && main) {
    skip.addEventListener('click', function (e) {
      e.preventDefault();
      main.tabIndex = -1;
      main.focus();
      main.scrollIntoView();
    });
  }

  var list = $('#club-list');
  var heroMap = $('.hero-map');

  // everything below is for the home page
  if (!list || !window.CLUBS) return;

  var clubs = window.CLUBS;

  // links that arrive from another page should land straight on the section, not glide to it
  function jump(sel) { $(sel).scrollIntoView({ behavior: 'instant' }); }
  var byId = {};
  clubs.forEach(function (c) { byId[c.id] = c; });

  /* ---------- match card ---------- */
  var mClub = $('#m-club');
  var mHcp = $('#m-hcp');
  var mWhen = $('#m-when');
  var mPreview = $('#m-preview');
  var mStatus = $('#m-status');
  var names = $('#club-names');
  clubs.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c.n;
    names.appendChild(o);
  });

  function matchMessage() {
    var parts = ['Hi Cody, I’d like a match for Every Course for a Cause.'];
    if (mClub.value.trim()) parts.push('Home club: ' + mClub.value.trim() + '.');
    if (mHcp.value.trim()) parts.push('Handicap: ' + mHcp.value.trim() + '.');
    if (mWhen.value.trim()) parts.push('I’m free: ' + mWhen.value.trim() + '.');
    return parts.join(' ');
  }
  function refreshMatch() { mPreview.textContent = matchMessage(); }
  [mClub, mHcp, mWhen].forEach(function (i) { i.addEventListener('input', refreshMatch); });

  $('#match-card').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!mClub.value.trim()) {
      mStatus.textContent = 'Add your home club first, so I know where the match is.';
      mClub.focus();
      return;
    }
    var text = matchMessage();
    var done = function () { mStatus.textContent = 'Copied. Open Instagram messages and paste it in.'; };
    var failed = function () { mStatus.textContent = 'Couldn’t copy automatically. Select the message above and copy it.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, failed);
    } else {
      failed();
    }
  });

  /* ---------- club list and filters ---------- */
  var items = $$('li', list);
  var q = $('#q');
  var fDistrict = $('#f-district');
  var fState = $('#f-state');
  var count = $('#count');
  var countWord = $('#count-word');
  var clear = $('#clear');
  var card = $('#club-card');
  var box = $('#leaflet');
  var dots = {};
  $$('.hero-map .dot[data-id]').forEach(function (d) { dots[d.dataset.id] = d; });

  var map = null;
  var markers = {};
  var selected = null;
  var empty = null;
  var wanted = null;
  var loading = false;

  function fold(s) {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function visibleIds() {
    var words = fold(q.value.trim()).split(/\s+/).filter(Boolean);
    var d = fDistrict.value;
    var s = fState.value;
    var ids = [];
    items.forEach(function (li) {
      var ok = (!d || li.dataset.district === d) &&
               (!s || li.dataset.state === s) &&
               words.every(function (w) { return li.dataset.find.indexOf(w) !== -1; });
      li.hidden = !ok;
      if (ok) ids.push(li.dataset.id);
    });
    return ids;
  }

  function applyFilters(fit) {
    var ids = visibleIds();
    count.textContent = ids.length;
    countWord.textContent = ids.length === 1 ? 'club' : 'clubs';
    clear.hidden = !(q.value || fDistrict.value || fState.value);
    if (fit) list.scrollTop = 0;

    if (!ids.length) {
      if (!empty) {
        empty = document.createElement('li');
        empty.className = 'empty';
        list.appendChild(empty);
      }
      empty.textContent = fState.value === 'done' && !clubs.some(function (c) { return c.p; })
        ? 'Nothing played yet. The first round is in January 2027.'
        : 'No club matches that. Try a town name, or clear the filters.';
    } else if (empty) {
      empty.remove();
      empty = null;
    }

    if (map) {
      var shown = {};
      var pts = [];
      ids.forEach(function (id) { shown[id] = true; });
      Object.keys(markers).forEach(function (id) {
        var m = markers[id];
        if (shown[id]) { if (!map.hasLayer(m)) m.addTo(map); pts.push(m.getLatLng()); }
        else if (map.hasLayer(m)) map.removeLayer(m);
      });
      if (fit && pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.08), { maxZoom: 12 });
    }
  }

  var phone = window.matchMedia('(max-width: 900px)');
  var small = phone.matches;
  var aerial = true;        // which base map is showing; pins need a light ring over imagery
  var mapSide = card.parentNode;

  function markerStyle(c, on) {
    return {
      radius: on ? 9 : (small ? 4.5 : 6),
      weight: small && !on ? 1.5 : 2,
      color: on ? (aerial ? '#fff' : '#d63d1e') : (c.p ? (aerial ? '#fff' : '#1d5b3a') : '#14231b'),
      fillColor: on ? '#d63d1e' : (c.p ? '#1d5b3a' : '#f9faf6'),
      fillOpacity: 1
    };
  }

  function niceDate(iso) {
    var d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  function showCard(c) {
    card.textContent = '';
    var close = el('button', '×', 'close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close club details');
    close.addEventListener('click', function () { select(null); });

    var meta = c.t + ' · ' + c.d + ' district' + (c.h ? ' · ' + c.h + ' holes' : '');
    var title = el('h3');
    var page = el('a', c.n);
    page.href = c.u;
    title.appendChild(page);
    var status = el('p', '', 'status');
    status.appendChild(el('span', '', 'pin ' + (c.p ? 'done' : 'todo')));
    var line = 'Still to play · not yet rated';
    if (c.p) {
      line = 'Played ' + niceDate(c.p);
      if (c.s) line += ' · shot ' + c.s;
      line += c.k ? ' · ' + c.k + ' kiwis out of 5' : ' · rating to come';
    }
    status.appendChild(document.createTextNode(line));

    var links = el('p', '', 'links');
    var dir = el('a', 'Directions', 'btn');
    dir.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.n + ', ' + c.t + ', New Zealand') + (c.g ? '&query_place_id=' + c.g : '');
    dir.rel = 'noopener';
    links.appendChild(dir);
    if (c.v) {
      var vid = el('a', 'Watch the round', 'btn btn-flag');
      vid.href = c.v;
      vid.rel = 'noopener';
      links.appendChild(vid);
    } else if (!c.p) {
      // drops the club into the match card further up the page
      var play = el('a', 'Play me here', 'btn btn-flag');
      play.href = '#match=' + c.id;
      links.appendChild(play);
    }
    var more = el('a', 'Club page', 'btn');
    more.href = c.u;
    links.appendChild(more);

    card.appendChild(close);
    card.appendChild(title);
    card.appendChild(el('p', meta));
    card.appendChild(status);
    if (c.note) card.appendChild(el('p', c.note));
    card.appendChild(links);
    card.hidden = false;
  }

  function select(id, opts) {
    opts = opts || {};
    if (selected) {
      var was = $('li[data-id="' + selected + '"]', list);
      if (was) was.classList.remove('on');
      if (dots[selected]) dots[selected].classList.remove('on');
      if (markers[selected]) markers[selected].setStyle(markerStyle(byId[selected], false));
    }
    selected = id && byId[id] ? id : null;
    if (!selected) { card.hidden = true; return; }

    var c = byId[selected];
    var li = $('li[data-id="' + selected + '"]', list);
    if (li) {
      if (li.hidden) { q.value = ''; fDistrict.value = ''; fState.value = ''; applyFilters(false); }
      li.classList.add('on');
      if (opts.scrollList) list.scrollTop = li.offsetTop - list.offsetTop - 60;
    }
    // On a phone the map sits above the list, so a club picked from the list opens right under its row.
    if (li && opts.fromList && phone.matches) {
      li.appendChild(card);
      list.scrollTop = li.offsetTop - list.offsetTop;
    } else if (card.parentNode !== mapSide) {
      mapSide.appendChild(card);
    }
    if (dots[selected]) dots[selected].classList.add('on');
    if (markers[selected]) {
      markers[selected].setStyle(markerStyle(c, true)).bringToFront();
      // zoom right in, so the satellite view shows the course itself
      map.flyTo(c.ll, Math.max(map.getZoom(), 17), { animate: true, duration: 1.2 });
    }
    showCard(c);
  }

  q.addEventListener('input', function () { applyFilters(true); });
  fDistrict.addEventListener('change', function () { applyFilters(true); });
  fState.addEventListener('change', function () { applyFilters(true); });
  $('.filters').addEventListener('submit', function (e) { e.preventDefault(); });
  clear.addEventListener('click', function () {
    q.value = ''; fDistrict.value = ''; fState.value = '';
    applyFilters(true);
    q.focus();
  });
  // Each row is a real link to the club's page. A plain click opens the club on the map instead.
  list.addEventListener('click', function (e) {
    if (e.target.closest('.club-card')) return;
    var li = e.target.closest('li[data-id]');
    if (!li || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    select(li.dataset.id, { fromList: true });
  });

  // the dot map in the hero jumps to the same club on the real map
  if (heroMap) heroMap.addEventListener('click', function (e) {
    var id = e.target.dataset && e.target.dataset.id;
    if (!id) return;
    wanted = id;
    loadMap();
    jump('#map');
  });

  /* ---------- the Leaflet map, fetched only once someone gets near it ---------- */
  function loadMap() {
    if (map) {
      if (wanted) { select(wanted, { scrollList: true }); wanted = null; }
      return;
    }
    if (loading) return;
    loading = true;
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'assets/vendor/leaflet/leaflet.css';
    document.head.appendChild(css);
    var js = document.createElement('script');
    js.src = 'assets/vendor/leaflet/leaflet.js';
    js.onload = startMap;
    js.onerror = function () {
      wait.textContent = 'The map couldn’t load. The club list still works, and every club page has a directions link.';
    };
    document.head.appendChild(js);
  }

  function startMap() {
    var touch = L.Browser.mobile;
    box.textContent = '';
    // On a phone a one-finger drag should scroll the page, not the map, until the map is tapped.
    map = L.map(box, { scrollWheelZoom: false, dragging: !touch, zoomSnap: 0.25, minZoom: 5, maxZoom: 18 });
    var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
    var imagery = L.layerGroup([
      L.tileLayer(esri + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
      }),
      L.tileLayer(esri + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 })
    ]).addTo(map);
    var streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'street-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    });
    L.control.layers({ 'Satellite': imagery, 'Map': streets }, null, { collapsed: false, position: 'topright' }).addTo(map);
    map.on('baselayerchange', function (e) {
      if ((e.layer === imagery) === aerial) return;   // fires once on load for the layer already showing
      aerial = !aerial;
      clubs.forEach(function (c) {
        if (markers[c.id]) markers[c.id].setStyle(markerStyle(c, c.id === selected));
      });
    });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

    var hint = null;
    if (touch) {
      hint = el('p', 'Tap the map to move it', 'map-hint');
      box.parentNode.appendChild(hint);
    }
    map.on('click', function () {
      map.scrollWheelZoom.enable();
      map.dragging.enable();
      if (hint) { hint.remove(); hint = null; }
    });
    // Rest the pointer on the map and the scroll wheel zooms it; passing over it while scrolling the page doesn't.
    var dwell = null;
    // (mousemove, not mouseenter: the pointer is often already over the map when it finishes loading)
    box.addEventListener('mousemove', function () {
      if (dwell || map.scrollWheelZoom.enabled()) return;
      dwell = setTimeout(function () { map.scrollWheelZoom.enable(); }, 250);
    });
    box.addEventListener('mouseleave', function () { clearTimeout(dwell); dwell = null; map.scrollWheelZoom.disable(); });

    clubs.forEach(function (c) {
      var m = L.circleMarker(c.ll, markerStyle(c, false));
      m.bindTooltip(c.n, { direction: 'top', offset: [0, -6] });
      m.on('click', function (e) {
        L.DomEvent.stopPropagation(e);
        select(c.id, { scrollList: true, pan: false });
      });
      markers[c.id] = m.addTo(map);
    });
    applyFilters(true);
    if (wanted) {
      select(wanted, { scrollList: true });
      wanted = null;
      jump('#map');
    }
  }

  // Links into this page: #district=otago filters the map, #club=wanaka opens a club on it,
  // #match=wanaka puts the club on the match card.
  function readHash() {
    var m = /^#(district|club|match)=([a-z0-9-]+)$/.exec(location.hash);
    if (!m) return false;
    if (m[1] === 'match') {
      if (byId[m[2]]) { mClub.value = byId[m[2]].n; refreshMatch(); }
      jump('#match');
      return false;
    }
    if (m[1] === 'district' && $('option[value="' + m[2] + '"]', fDistrict)) {
      q.value = ''; fState.value = ''; fDistrict.value = m[2];
      select(null);
    }
    if (m[1] === 'club' && byId[m[2]]) wanted = m[2];
    jump('#map');
    return true;
  }
  var wait = el('p', 'Loading the map…', 'map-wait');
  box.textContent = '';
  box.appendChild(wait);
  var forMap = readHash();
  applyFilters(false);
  window.addEventListener('hashchange', function () {
    if (!readHash()) return;
    applyFilters(true);
    loadMap();
  });

  if (forMap || location.hash === '#map' || !('IntersectionObserver' in window)) {
    loadMap();
  } else {
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (en) { return en.isIntersecting; })) { io.disconnect(); loadMap(); }
    }, { rootMargin: '600px' });
    io.observe(box);
  }
})();
