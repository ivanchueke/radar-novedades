/*
 * auth.js - login de Spotify (Authorization Code + PKCE) para el sitio publico.
 * Sin dependencias, sin modulos. Expone window.RadarAuth:
 *   init({clientId, redirectUri}) -> Promise<estado>  (idempotente; maneja ?code=/?error=)
 *     estado = {configured, loggedIn, user, error: {code, message} | null}
 *   isConfigured(), isLoggedIn(), user() -> Promise<{id, display_name}|null>
 *   login() -> Promise (redirige a Spotify), logout(), onChange(cb) -> unsubscribe
 *   savePlaylist({name, description, trackIds}) -> Promise<{id, url, added}>
 *     POST /v1/me/playlists y POST /v1/playlists/{id}/items (de a 100).
 *   listMyPlaylists({refresh}) -> Promise<[{id, name, total}]>  solo las que son del usuario conectado
 *     (GET /v1/me + GET /v1/me/playlists, de a 50, hasta 20 paginas). Queda en memoria hasta refresh.
 *   addToPlaylist({playlistId, trackIds}) -> Promise<{id, url, added, skipped}>
 *     Solo a una playlist de ese listado (sin las 'Novedades ...'). Lee sus temas una vez
 *     (GET /v1/playlists/{id}/items de a 50, hasta 100 paginas; si tiene mas: 'too_big' y no agrega nada)
 *     y agrega al final solo los que faltan, por id (POST de a 100). Nunca quita ni reordena.
 *   Una operacion de escritura a la vez (si no, 'busy'). Un 'network' al crear puede haber creado la playlist.
 *   likeTracks(trackIds) -> Promise<{liked}>  agrega a los Me gusta (PUT /v1/me/library?uris=..., de a 40,
 *     sin cuerpo). Solo agrega: nunca borra ni consulta qué hay guardado. Sin el permiso: 'needs_reconnect'.
 *   Llamadas posibles, y ninguna otra: GET /me, GET /me/playlists, GET /playlists/{id}/items,
 *   POST /me/playlists, POST /playlists/{id}/items, PUT /me/library. Nada que borre, reordene o renombre.
 * Tokens: solo el access token y su vencimiento, en sessionStorage (por pestana).
 *   No se guarda refresh token (el origen github.io lo comparten otros sitios).
 *   Al vencer o ante un 401: sesion cerrada con error 'expired'.
 * Errores: RadarAuthError con .code = not_configured | cancelled | state_mismatch |
 *   not_allowed | rate_limited (.retryAfter) | network | partial (.url .added .cause
 *   .status .retryAfter) | expired | invalid | busy | http (.status). Mensajes en castellano.
 * Seguridad: solo habla con accounts.spotify.com y api.spotify.com; nunca loguea tokens.
 */
(function (global) {
  'use strict';

  var AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
  var TOKEN_URL = 'https://accounts.spotify.com/api/token';
  var API = 'https://api.spotify.com/v1';
  var SCOPE = 'playlist-modify-private playlist-modify-public playlist-read-private user-library-modify';
  var LIKE_SCOPE = 'user-library-modify', LIKE_CHUNK = 40;
  var LIKE_RECONNECT_MSG = 'Conectá de nuevo para guardar tus Me gusta';
  var READ_SCOPE = 'playlist-read-private';
  var ITEM_FIELDS = encodeURIComponent('items(item(id),track(id)),next,total');  // lo minimo para no duplicar
  var MAX_LIST_PAGES = 20, MAX_ITEM_PAGES = 100;  // de a 50: hasta 1000 playlists y 5000 temas por destino
  var NOVEDADES_RE = /^novedades /i;  // las automaticas no son destino (misma regla que la pagina local)
  var RECONNECT_MSG = 'Conectá de nuevo para ver tus playlists.';
  var K = 'radar.auth.';
  var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var ID_RE = /^[0-9A-Za-z]{22}$/;
  var RESERVED_RE = /^(novedades|elegidos) /i;
  var RESERVED_MSG = 'Elegí otro nombre: los que empiezan con Novedades o Elegidos están reservados.';
  var MESSAGES = {
    not_configured: 'El login de Spotify no está configurado en este sitio.',
    cancelled: 'Cancelaste la conexión con Spotify.',
    state_mismatch: 'La respuesta de Spotify no coincide con tu pedido. Probá conectar de nuevo.',
    not_allowed: 'Tu cuenta todavía no está habilitada. Pedile a Ivan que te agregue y volvé a intentar.',
    rate_limited: 'Spotify pide esperar un rato. Probá de nuevo más tarde.',
    network: 'No pudimos hablar con Spotify. Revisá tu conexión y probá de nuevo.',
    partial: 'La playlist se creó, pero no se pudieron agregar todos los temas.',
    partial_add: 'Se agregaron algunos temas, pero no todos.',
    expired: 'La conexión con Spotify venció. Conectá de nuevo.',
    invalid: 'Los datos de la playlist no son válidos.',
    busy: 'Ya se está guardando una playlist. Esperá a que termine.',
    too_big: 'Esa playlist tiene demasiados temas para revisar repetidos; no agregué nada.',
    needs_reconnect: 'Conectá de nuevo para guardar tus Me gusta',
    http: 'Spotify devolvió un error inesperado.'
  };

  function RadarAuthError(code, message, extra) {
    var e = new Error(message || MESSAGES[code] || code);
    e.name = 'RadarAuthError';
    e.code = code;
    if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) e[k] = extra[k]; } }
    return e;
  }

  var cfg = null;
  var initPromise = null;
  var listeners = [];
  var lastError = null;
  var saving = false;
  var own = null;  // [{id, name, total}] de esta sesion; solo a estas se puede agregar

  function ls() { return global.localStorage; }
  function ss() { return global.sessionStorage; }
  function get(store, key) { try { return store.getItem(K + key); } catch (e) { return null; } }
  function set(store, key, v) { try { store.setItem(K + key, String(v)); } catch (e) { /* storage lleno o bloqueado */ } }
  function del(store, key) { try { store.removeItem(K + key); } catch (e) { /* nada */ } }

  function secureContext() {
    var l = global.location;
    return l.protocol === 'https:' || l.hostname === '127.0.0.1';
  }
  function hasCrypto() {
    var c = global.crypto;
    return !!(c && typeof c.getRandomValues === 'function' && c.subtle && typeof c.subtle.digest === 'function' &&
              typeof global.TextEncoder === 'function' && typeof global.btoa === 'function');
  }
  function configOk() { return !!(cfg && cfg.clientId && cfg.redirectUri && secureContext()); }
  function isConfigured() { return configOk() && hasCrypto(); }
  function isLoggedIn() {
    var exp = Number(get(ss(), 'expires')) || 0;
    return !!get(ss(), 'access') && Date.now() < exp;
  }

  function snapshot() {
    var u = null;
    try { u = JSON.parse(get(ss(), 'user') || 'null'); } catch (e) { u = null; }
    return { configured: isConfigured(), loggedIn: isLoggedIn(), user: u, error: lastError };
  }
  function emit() {
    var s = snapshot();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](s); } catch (e) { /* un oyente roto no frena a los demás */ }
    }
  }
  function fail(code, message) {
    lastError = { code: code, message: message || MESSAGES[code] };
    emit();
  }
  function clearError() { if (lastError !== null) { lastError = null; emit(); } }

  function clearTokens() { del(ss(), 'access'); del(ss(), 'expires'); del(ss(), 'user'); del(ss(), 'scope'); own = null; }
  function clearPending() { del(ss(), 'verifier'); del(ss(), 'state'); del(ss(), 'return'); }
  function expire() { clearTokens(); fail('expired'); return RadarAuthError('expired'); }
  function logout() {
    clearTokens();
    clearPending();
    lastError = null;
    emit();
  }

  function randomString(n) {
    var bytes = new Uint8Array(n);
    global.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < n; i++) out += ALPHABET.charAt(bytes[i] & 63);
    return out;
  }
  function b64url(buf) {
    var bytes = new Uint8Array(buf), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return global.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function sameString(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var d = 0;
    for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }
  function form(obj) {
    var parts = [];
    for (var k in obj) parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]));
    return parts.join('&');
  }

  function login() {
    try {
      if (!configOk()) return Promise.reject(RadarAuthError('not_configured'));
      if (!hasCrypto()) {
        return Promise.reject(RadarAuthError('not_configured', 'Este navegador no permite conectar con Spotify.'));
      }
      lastError = null;
      var verifier = randomString(64);
      var state = randomString(32);
      var data = new global.TextEncoder().encode(verifier);
      return global.crypto.subtle.digest('SHA-256', data).then(function (hash) {
        set(ss(), 'verifier', verifier);
        set(ss(), 'state', state);
        set(ss(), 'return', global.location.hash || '');
        global.location.assign(AUTHORIZE_URL + '?' + form({
          response_type: 'code',
          client_id: cfg.clientId,
          redirect_uri: cfg.redirectUri,
          scope: SCOPE,
          code_challenge_method: 'S256',
          code_challenge: b64url(hash),
          state: state
        }));
        emit();
      });
    } catch (e) {
      return Promise.reject(RadarAuthError('not_configured', 'Este navegador no permite conectar con Spotify.'));
    }
  }

  // Unico uso del endpoint de tokens: canjear el code. No hay refresh.
  function exchangeCode(code, verifier) {
    return global.fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ grant_type: 'authorization_code', code: code, redirect_uri: cfg.redirectUri,
                   client_id: cfg.clientId, code_verifier: verifier })
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, json: j || {} }; },
                           function () { return { status: r.status, json: {} }; });
    }, function () { return { status: 0, json: {} }; });
  }

  function wait(ms) { return new Promise(function (res) { global.setTimeout(res, ms); }); }

  // Unica puerta a la API de Spotify. path empieza con "/me" o "/playlists/..".
  // Lista blanca en tiempo de ejecucion: metodo + ruta exactos; cualquier otra cosa se rechaza antes de la red.
  var TID = '[0-9A-Za-z]{22}', ENC_TRACK = 'spotify%3Atrack%3A' + TID;
  var CALLS = [
    ['GET', new RegExp('^/me$')],
    ['GET', new RegExp('^/me/playlists\\?limit=50&offset=\\d{1,6}$')],
    ['GET', new RegExp('^/playlists/' + TID + '/items\\?limit=50&offset=\\d{1,6}&fields=(.*)$'), ITEM_FIELDS],
    ['POST', new RegExp('^/me/playlists$')],
    ['POST', new RegExp('^/playlists/' + TID + '/items$')],
    ['PUT', new RegExp('^/me/library\\?uris=' + ENC_TRACK + '(%2C' + ENC_TRACK + '){0,39}$')]
  ];
  function allowedCall(method, path) {
    if (typeof method !== 'string' || typeof path !== 'string') return false;
    for (var i = 0; i < CALLS.length; i++) {
      var m = CALLS[i][0] === method && CALLS[i][1].exec(path);
      if (m && (CALLS[i].length < 3 || m[1] === CALLS[i][2])) return true;
    }
    return false;
  }

  // raw=true: cualquier 2xx sirve aunque el cuerpo venga vacio o no sea JSON (PUT /me/library).
  function api(method, path, body, waited, raw) {
    if (!allowedCall(method, path)) return Promise.reject(RadarAuthError('invalid', 'Llamada a Spotify no permitida.'));
    if (!configOk() || !hasCrypto()) return Promise.reject(RadarAuthError('not_configured'));
    if (!isLoggedIn()) return Promise.reject(expire());
    var opts = { method: method, headers: { Authorization: 'Bearer ' + get(ss(), 'access') } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return global.fetch(API + path, opts).then(function (r) {
      if (r.status === 401) throw expire();
      if (r.status === 403) { fail('not_allowed'); throw RadarAuthError('not_allowed'); }
      if (r.status === 429) {
        var ra = Number(r.headers && r.headers.get && r.headers.get('Retry-After')) || 1;
        if (ra <= 5 && !waited) {
          return wait(ra * 1000).then(function () { return api(method, path, body, true, raw); });
        }
        fail('rate_limited', 'Spotify pidió esperar ' + ra + ' s. Probá de nuevo más tarde.');
        throw RadarAuthError('rate_limited', 'Spotify pidió esperar ' + ra + ' s. Probá de nuevo más tarde.',
                             { retryAfter: ra });
      }
      if (!r.ok) { fail('http'); throw RadarAuthError('http', null, { status: r.status }); }
      if (raw) return {};
      return r.text().then(function (t) {
        try { return t ? JSON.parse(t) : {}; } catch (e) { throw RadarAuthError('http', null, { status: r.status }); }
      }, function () { throw RadarAuthError('network'); });
    }, function () { fail('network'); throw RadarAuthError('network'); });
  }

  function user() {
    var cached = snapshot().user;
    if (cached) return Promise.resolve(cached);
    if (!isLoggedIn()) return Promise.resolve(null);
    return api('GET', '/me').then(function (me) {
      var u = { id: me.id, display_name: me.display_name || me.id };
      set(ss(), 'user', JSON.stringify(u));
      clearError();
      emit();
      return u;
    });
  }

  function cleanUrl(hash) {
    try { global.history.replaceState(null, '', global.location.pathname + (hash || '')); } catch (e) { /* nada */ }
  }

  function handleRedirect() {
    // Todo lo sincronico primero: leer, limpiar la URL y los datos pendientes.
    var params = new global.URLSearchParams(global.location.search || '');
    var code = params.get('code'), state = params.get('state'), err = params.get('error');
    if (!code && !err && !state) return Promise.resolve();
    var verifier = get(ss(), 'verifier'), expected = get(ss(), 'state');
    var hash = get(ss(), 'return');
    if (hash === null) hash = global.location.hash || '';
    cleanUrl(hash);
    clearPending();
    if (!verifier || !expected) return Promise.resolve(); // sin login pendiente: se ignora
    if (!sameString(state || '', expected)) { fail('state_mismatch'); return Promise.resolve(); }
    if (err || !code) { fail(err === 'access_denied' ? 'cancelled' : 'http'); return Promise.resolve(); }
    del(ss(), 'user');
    return exchangeCode(code, verifier).then(function (res) {
      if (res.status === 200 && res.json.access_token) {
        set(ss(), 'access', res.json.access_token);
        set(ss(), 'expires', Date.now() + (Number(res.json.expires_in) || 3600) * 1000);
        if (typeof res.json.scope === 'string') set(ss(), 'scope', res.json.scope);
        lastError = null;
      } else {
        fail(res.status === 0 ? 'network' : 'http');
      }
    });
  }

  function init(options) {
    if (initPromise) return initPromise;
    cfg = { clientId: options && options.clientId, redirectUri: options && options.redirectUri };
    // Limpieza: versiones viejas guardaban tokens en localStorage (origen compartido).
    var old = ['access', 'expires', 'refresh', 'user'];
    for (var i = 0; i < old.length; i++) del(ls(), old[i]);
    initPromise = (isConfigured() ? handleRedirect() : Promise.resolve()).then(function () {
      emit();
      return snapshot();
    });
    return initPromise;
  }

  function onChange(cb) {
    listeners.push(cb);
    return function () { var i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); };
  }

  function cleanIds(ids) {
    var seen = {}, out = [];
    for (var i = 0; i < (ids || []).length; i++) {
      var id = ids[i];
      if (typeof id !== 'string' || !ID_RE.test(id)) throw RadarAuthError('invalid', 'Hay un tema con id inválido.');
      if (!seen[id]) { seen[id] = true; out.push(id); }
    }
    return out;
  }

  function partialError(e, url, added, base) {
    var cause = e && e.code, msg = (base || MESSAGES.partial) + ' Se agregaron ' + added + '.';
    if (cause === 'rate_limited') msg += ' Spotify pidió esperar ' + e.retryAfter + ' s.';
    else if (cause === 'expired') msg += ' Conectá de nuevo.';
    return RadarAuthError('partial', msg, { url: url, added: added, cause: cause,
                                            status: e && e.status, retryAfter: e && e.retryAfter });
  }

  function savePlaylist(p) {
    if (saving) return Promise.reject(RadarAuthError('busy'));
    var name, ids, desc;
    try {
      name = String((p && p.name) || '').trim();
      if (name.length < 1 || name.length > 100) {
        throw RadarAuthError('invalid', 'El nombre tiene que tener entre 1 y 100 caracteres.');
      }
      if (RESERVED_RE.test(name)) throw RadarAuthError('invalid', RESERVED_MSG);
      ids = cleanIds(p && p.trackIds);
      if (!ids.length) throw RadarAuthError('invalid', 'No hay temas para guardar.');
      if (ids.length > 500) throw RadarAuthError('invalid', 'Son demasiados temas (máximo 500).');
      desc = String((p && p.description) || '').replace(/[\r\n]+/g, ' ').slice(0, 300);
    } catch (e) { return Promise.reject(e); }
    if (!isLoggedIn()) return Promise.reject(expire());

    saving = true;
    function done(v) { saving = false; return v; }
    function bad(e) { saving = false; throw e; }

    return api('POST', '/me/playlists', { name: name, public: false, description: desc }).then(function (pl) {
      if (!pl || typeof pl.id !== 'string' || !ID_RE.test(pl.id)) throw RadarAuthError('http');
      var url = 'https://open.spotify.com/playlist/' + pl.id;
      var added = 0;
      var chain = Promise.resolve();
      function batch(chunk) {
        chain = chain.then(function () {
          var uris = chunk.map(function (id) { return 'spotify:track:' + id; });
          return api('POST', '/playlists/' + pl.id + '/items', { uris: uris })
            .then(function () { added += chunk.length; });
        });
      }
      for (var i = 0; i < ids.length; i += 100) batch(ids.slice(i, i + 100));
      return chain.then(function () {
        if (own) own.push({ id: pl.id, name: name, total: added });  // ya se le puede seguir agregando
        return { id: pl.id, url: url, added: added };
      },
                        function (e) { throw partialError(e, url, added); });
    }, function (e) {
      if (e && e.code === 'network') {
        throw RadarAuthError('network', 'No pude confirmar si se creó. Revisá tu Spotify antes de reintentar.');
      }
      throw e;
    }).then(function (r) { clearError(); return done(r); }, bad);
  }

  // Sesion vieja (sin permiso de lectura): hay que reconectar. Se cierra la sesion con un mensaje claro.
  function needReconnect() {
    clearTokens();
    fail('expired', RECONNECT_MSG);
    return RadarAuthError('expired', RECONNECT_MSG);
  }
  function hasReadScope() {
    var sc = get(ss(), 'scope');  // sin dato (sesion de antes del carrito): hay que reconectar
    return sc !== null && (' ' + sc + ' ').indexOf(' ' + READ_SCOPE + ' ') >= 0;
  }

  function listMyPlaylists(opt) {
    if (own && !(opt && opt.refresh)) return Promise.resolve(own.slice());
    if (!isLoggedIn()) return Promise.reject(expire());
    if (!hasReadScope()) return Promise.reject(needReconnect());
    return user().then(function (me) {
      if (!me || !me.id) throw RadarAuthError('http');
      var out = [], page = 0;
      function next(offset) {
        return api('GET', '/me/playlists?limit=50&offset=' + offset).then(function (r) {
          var list = (r && r.items) || [];
          for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (!p || !p.owner || p.owner.id !== me.id || typeof p.id !== 'string' || !ID_RE.test(p.id)) continue;
            if (NOVEDADES_RE.test(String(p.name || ''))) continue;
            var t = p.items || p.tracks || {};
            out.push({ id: p.id, name: String(p.name || ''), total: Number(t.total) || 0 });
          }
          page++;
          var at = offset + list.length;  // se avanza por lo que llego
          if (list.length && r.next && page < MAX_LIST_PAGES && (r.total === undefined || at < r.total)) return next(at);
          return out;
        }, function (e) {
          if (e && e.code === 'not_allowed') throw needReconnect();  // /me anduvo y esto da 403: token sin el permiso nuevo
          throw e;
        });
      }
      return next(0);
    }).then(function (list) { own = list; clearError(); return list.slice(); });
  }

  function addToPlaylist(p) {
    if (saving) return Promise.reject(RadarAuthError('busy'));
    var pid = p && p.playlistId, ids, dest = null;
    try {
      for (var i = 0; own && i < own.length; i++) if (own[i].id === pid) dest = own[i];
      if (!dest) throw RadarAuthError('invalid', 'Elegí una de tus playlists de la lista.');
      ids = cleanIds(p && p.trackIds);
      if (!ids.length) throw RadarAuthError('invalid', 'No hay temas para agregar.');
      if (ids.length > 500) throw RadarAuthError('invalid', 'Son demasiados temas (máximo 500).');
    } catch (e) { return Promise.reject(e); }
    if (!isLoggedIn()) return Promise.reject(expire());

    saving = true;
    var url = 'https://open.spotify.com/playlist/' + dest.id, have = {}, page = 0, added = 0;
    function readPage(offset) {
      return api('GET', '/playlists/' + dest.id + '/items?limit=50&offset=' + offset + '&fields=' + ITEM_FIELDS).then(function (r) {
        var list = (r && r.items) || [];
        for (var k = 0; k < list.length; k++) {
          var t = list[k] && (list[k].item || list[k].track);
          if (t && typeof t.id === 'string') have[t.id] = true;
        }
        page++;
        var at = offset + list.length;  // se avanza por lo que llego, no por lo pedido
        var more = list.length > 0 && !!r.next && (r.total === undefined || at < r.total);
        if (more && page >= MAX_ITEM_PAGES) {
          throw RadarAuthError('too_big', '«' + dest.name + '» tiene demasiados temas para revisar repetidos; no agregué nada.');
        }
        if (more) return readPage(at);
      });
    }
    return readPage(0).then(function () {
      var missing = ids.filter(function (id) { return !have[id]; });
      var chain = Promise.resolve();
      function batch(chunk) {
        chain = chain.then(function () {
          var uris = chunk.map(function (id) { return 'spotify:track:' + id; });
          return api('POST', '/playlists/' + dest.id + '/items', { uris: uris }).then(function () { added += chunk.length; });
        });
      }
      for (var j = 0; j < missing.length; j += 100) batch(missing.slice(j, j + 100));
      return chain.then(function () {
        return { id: dest.id, url: url, added: added, skipped: ids.length - missing.length };
      }, function (e) { throw partialError(e, url, added, MESSAGES.partial_add); });
    }).then(function (r) { saving = false; clearError(); return r; }, function (e) { saving = false; throw e; });
  }

  function hasLikeScope() {
    var sc = get(ss(), 'scope');  // sin dato (sesion vieja): hay que reconectar
    return sc !== null && (' ' + sc + ' ').indexOf(' ' + LIKE_SCOPE + ' ') >= 0;
  }
  var likeChain = Promise.resolve();
  function likeTracks(trackIds) {
    var ids;
    try {
      ids = cleanIds(trackIds);
      if (!ids.length) throw RadarAuthError('invalid', 'No hay temas para guardar.');
      if (ids.length > 500) throw RadarAuthError('invalid', 'Son demasiados temas (máximo 500).');
    } catch (e) { return Promise.reject(e); }
    if (!isLoggedIn()) return Promise.reject(expire());
    if (!hasLikeScope()) { fail('needs_reconnect', LIKE_RECONNECT_MSG); return Promise.reject(RadarAuthError('needs_reconnect', LIKE_RECONNECT_MSG)); }
    var liked = 0;
    function batch(chunk) {
      var q = encodeURIComponent(chunk.map(function (id) { return 'spotify:track:' + id; }).join(','));
      return api('PUT', '/me/library?uris=' + q, undefined, false, true).then(function () { liked += chunk.length; });
    }
    var run = likeChain.then(function () {
      var chain = Promise.resolve();
      for (var i = 0; i < ids.length; i += LIKE_CHUNK) {
        (function (chunk) { chain = chain.then(function () { return batch(chunk); }); })(ids.slice(i, i + LIKE_CHUNK));
      }
      return chain;
    }).then(function () { clearError(); return { liked: liked }; }, function (e) {
      if (e && e.code === 'not_allowed' && !hasLikeScope()) {  // 403 y el token no tiene el permiso: reconectar
        fail('needs_reconnect', LIKE_RECONNECT_MSG);
        e = RadarAuthError('needs_reconnect', LIKE_RECONNECT_MSG);
      }  // con el permiso, un 403 es 'not_allowed' (cuenta no habilitada): sin bucle de reconexion
      e.liked = liked;
      throw e;
    });
    likeChain = run.then(function () {}, function () {});  // uno detras del otro, sin mezclar
    return run;
  }

  global.RadarAuthError = RadarAuthError;
  global.RadarAuth = {
    init: init, isConfigured: isConfigured, isLoggedIn: isLoggedIn, user: user,
    login: login, logout: logout, onChange: onChange, savePlaylist: savePlaylist,
    listMyPlaylists: listMyPlaylists, addToPlaylist: addToPlaylist, likeTracks: likeTracks,
    allowedCall: allowedCall  // solo consulta la lista blanca (para pruebas); no llama a nada
  };
})(typeof window !== 'undefined' ? window : this);
