/* app.js | AeroReclaim | Pre-Validador AI */

(function() {
  'use strict';

  // ===== REFERRAL & UTM TRACKING =====
  // Captura UTMs, ?ref= de afiliados, y document.referrer al cargar la página.
  // Se persiste en sessionStorage para que el dato esté disponible aunque el
  // usuario navegue varias páginas antes de rellenar el formulario.
  (function() {
    var params = new URLSearchParams(window.location.search);

    // 1. Afiliados: ?ref=nombre → tiene prioridad máxima
    var ref = params.get('ref');
    if (ref) {
      try { sessionStorage.setItem('aeroreclaim_ref', ref); } catch(e) {}
      // Contador de visitas por agencia (gas/visitas-agencias en el repo del CEO): solo el código
      // y el día, sin cookies ni datos personales. Una vez por sesión y código, no por cada página.
      var contada = false;
      try { contada = sessionStorage.getItem('aeroreclaim_ref_contada') === ref; } catch(e) {}
      if (!contada) {
        try {
          fetch('https://script.google.com/macros/s/AKfycbw936kOh6PlHXBsD5gKF4I27TcrfDzWKGZHwcKTvJ3rWYFzqx0sqG8qz0rj02HeZKmC7w/exec?v=' + encodeURIComponent(ref.toLowerCase()), { mode: 'no-cors' });
          sessionStorage.setItem('aeroreclaim_ref_contada', ref);
        } catch(e) {}
      }
    }

    // 2. UTMs: capturar en una sola clave JSON si vienen en la URL
    var src      = params.get('utm_source');
    var medium   = params.get('utm_medium');
    var campaign = params.get('utm_campaign');
    var content  = params.get('utm_content');
    var term     = params.get('utm_term');

    if (src || medium || campaign) {
      var utmData = { src: src, med: medium, cam: campaign, con: content, ter: term };
      try { sessionStorage.setItem('aeroreclaim_utm', JSON.stringify(utmData)); } catch(e) {}
    }

    // 2a. Página por la que entró a la web (solo la ruta, sin parámetros): separa la campaña
    //     de Plus Ultra (/plus-ultra/) del resto de anuncios en el contador del embudo (M31).
    try {
      if (!sessionStorage.getItem('aeroreclaim_entrada')) sessionStorage.setItem('aeroreclaim_entrada', window.location.pathname);
    } catch(e) {}

    // 2b. Clic en un anuncio de Google Ads (autoetiquetado: gclid, o gbraid/wbraid en iOS).
    //     Solo se guarda que la visita vino de un anuncio, nunca el identificador del clic.
    if (params.get('gclid') || params.get('gbraid') || params.get('wbraid')) {
      try { sessionStorage.setItem('aeroreclaim_gads', '1'); } catch(e) {}
    }

    // 3. Referrer externo: guardar si no hay UTMs y viene de fuera
    if (!src && !medium && document.referrer) {
      var isInternal = document.referrer.indexOf('aeroreclaim.com') >= 0;
      if (!isInternal) {
        try {
          if (!sessionStorage.getItem('aeroreclaim_utm')) {
            sessionStorage.setItem('aeroreclaim_referrer', document.referrer);
          }
        } catch(e) {}
      }
    }
  })();

  // Helper: construir string referral_source a partir de UTM / ref / referrer
  function buildReferralSource(refParam) {
    // Prioridad 1: afiliado ?ref=
    if (refParam) return 'ref:' + refParam;

    // Prioridad 2: UTMs guardados en sessionStorage
    try {
      var utmRaw = sessionStorage.getItem('aeroreclaim_utm');
      if (utmRaw) {
        var utm = JSON.parse(utmRaw);
        var parts = [utm.src || '', utm.med || '', utm.cam || ''];
        var label = parts.filter(Boolean).join(' / ');
        if (utm.con) label += ' / ' + utm.con;
        if (utm.ter) label += ' / ' + utm.ter;
        return label || 'utm_unknown';
      }
    } catch(e) {}

    // Prioridad 3: clic en un anuncio de Google Ads sin UTMs
    try {
      if (sessionStorage.getItem('aeroreclaim_gads')) return 'google-ads';
    } catch(e) {}

    // Prioridad 4: referrer externo
    try {
      var referrer = sessionStorage.getItem('aeroreclaim_referrer');
      if (referrer) {
        try { return 'referrer:' + new URL(referrer).hostname; } catch(e) { return 'referrer:' + referrer.slice(0, 80); }
      }
    } catch(e) {}

    return 'organic';
  }

  // ===== CONTADOR DEL EMBUDO (sin cookies) =====
  // Cuenta visitas que entran en la web, personas que empiezan a comprobar su vuelo y
  // formularios enviados, por origen (anuncio, buscador, agencia...). Solo envía el evento y
  // el origen: ni cookies, ni identificador, ni datos de la persona. Por eso cuenta también a
  // quien rechaza las cookies (Google Analytics no lo ve). Lo lee el CEO con
  // node gas/visitas-agencias/leer.js --embudo (repo del CEO, mejora M23 del 16/11/2026).
  var CONTADOR_URL = 'https://script.google.com/macros/s/AKfycbw936kOh6PlHXBsD5gKF4I27TcrfDzWKGZHwcKTvJ3rWYFzqx0sqG8qz0rj02HeZKmC7w/exec';

  function origenEmbudo() {
    try {
      var entrada = sessionStorage.getItem('aeroreclaim_entrada') || '';
      var esPlusUltra = entrada.indexOf('/plus-ultra') === 0;
      if (sessionStorage.getItem('aeroreclaim_ref')) return 'agencia';
      var utmRaw = sessionStorage.getItem('aeroreclaim_utm');
      if (utmRaw) {
        var u = JSON.parse(utmRaw) || {};
        var s = String(u.src || '').toLowerCase();
        var m = String(u.med || '').toLowerCase();
        var c = String(u.cam || '').toLowerCase();
        if (s === 'prueba') return 'prueba'; // pruebas internas: leer.js no las suma
        if (s === 'bing') return 'bing';
        if (s === 'google' && (m === 'demandgen' || c.indexOf('demandgen') >= 0)) return 'demandgen';
        if (s === 'google' && m === 'cpc') return (esPlusUltra || c.indexOf('plus') >= 0) ? 'google-plusultra' : 'google-search';
        if (/instagram|facebook|twitter|^x$|tiktok|linkedin|whatsapp/.test(s)) return 'social';
        return 'utm-otro';
      }
      if (sessionStorage.getItem('aeroreclaim_gads')) return esPlusUltra ? 'google-plusultra' : 'google-ads';
      var referrer = sessionStorage.getItem('aeroreclaim_referrer');
      if (referrer) {
        var h = new URL(referrer).hostname;
        if (/chatgpt|openai|perplexity|copilot|gemini|claude\.ai/.test(h)) return 'ia';
        if (/google\.|bing\.|duckduckgo|yahoo\.|ecosia|qwant|brave/.test(h)) return 'organico';
        if (/instagram|facebook|t\.co$|x\.com|twitter|linkedin|tiktok|whatsapp/.test(h)) return 'social';
        return 'otra-web';
      }
    } catch(e) {}
    return 'directo';
  }

  function contarEmbudo(evento) {
    try {
      // Quien no quiere ser contado: señal Global Privacy Control o el botón de la política de cookies.
      if (navigator.globalPrivacyControl) return;
      try { if (localStorage.getItem('aeroreclaim_no_contar')) return; } catch(e) {}
      if (/bot|crawl|spider|lighthouse|headless/i.test(navigator.userAgent || '')) return;
      fetch(CONTADOR_URL + '?e=' + evento + '&o=' + encodeURIComponent(origenEmbudo()), { mode: 'no-cors', keepalive: true });
    } catch(e) {}
  }

  // Visita = entrada a la web desde fuera (no cada página ni cada recarga).
  (function() {
    try {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (nav && nav.type === 'reload') return;
      if (document.referrer && document.referrer.indexOf('aeroreclaim.com') >= 0) return;
      contarEmbudo('visita');
    } catch(e) {}
  })();

  // Clic en cualquier enlace a WhatsApp (wa.me o api.whatsapp.com): se cuenta una vez por sesión,
  // como comprobar, para saber de qué origen llegan los que escriben por WhatsApp (M31, 25/11/2026).
  document.addEventListener('click', function(ev) {
    try {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a || !/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(a.href)) return;
      if (sessionStorage.getItem('aeroreclaim_wa_contado')) return;
      sessionStorage.setItem('aeroreclaim_wa_contado', '1');
      contarEmbudo('whatsapp');
    } catch(e) {}
  }, true);

  // ===== TEMA =====
  // La web tiene un único tema claro (revisión de marca 10/2026).
  document.documentElement.setAttribute('data-theme', 'light');

  var LEAD_API = 'https://script.google.com/macros/s/AKfycby08l8Sx2yFesge0mQPQXQ0ZICWlAG2ht_YHjcTCb2gL6NogQKwZOg44gIns3r3ekoD/exec';

  // ===== STICKY HEADER =====
  var header = document.getElementById('header');
  function handleScroll() {
    if (!header) return;
    if (window.scrollY > 50) {
      header.classList.add('header--scrolled');
    } else {
      header.classList.remove('header--scrolled');
    }
  }
  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  // ===== HAMBURGER MENU =====
  var hamburger = document.getElementById('hamburger');
  var mobileMenu = document.getElementById('mobile-menu');

  if (hamburger && mobileMenu) {
    hamburger.addEventListener('click', function() {
      var isOpen = mobileMenu.classList.toggle('open');
      hamburger.classList.toggle('active');
      hamburger.setAttribute('aria-expanded', isOpen);
      mobileMenu.setAttribute('aria-hidden', !isOpen);
    });
    mobileMenu.querySelectorAll('a').forEach(function(link) {
      link.addEventListener('click', function() {
        mobileMenu.classList.remove('open');
        hamburger.classList.remove('active');
        hamburger.setAttribute('aria-expanded', 'false');
        mobileMenu.setAttribute('aria-hidden', 'true');
      });
    });
  }

  // ===== SMOOTH SCROLL =====
  document.querySelectorAll('a[href^="#"]').forEach(function(anchor) {
    anchor.addEventListener('click', function(e) {
      var target = document.querySelector(this.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // ===== RESULTS MODAL =====
  function createResultsModal() {
    // Remove existing
    var existing = document.getElementById('results-modal');
    if (existing) existing.remove();

    var overlay = document.createElement('div');
    overlay.id = 'results-modal';
    overlay.className = 'v-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Resultado de verificación');
    overlay.innerHTML = '<div class="v-modal__backdrop"></div><div class="v-modal__container"><button class="v-modal__close" aria-label="Cerrar"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg></button><div class="v-modal__content" id="modal-content"></div></div>';
    document.body.appendChild(overlay);

    // Close handlers
    overlay.querySelector('.v-modal__backdrop').addEventListener('click', closeModal);
    overlay.querySelector('.v-modal__close').addEventListener('click', closeModal);
    document.addEventListener('keydown', function escHandler(e) {
      if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', escHandler); }
    });

    return overlay;
  }

  function closeModal() {
    var modal = document.getElementById('results-modal');
    if (modal) {
      modal.classList.remove('v-modal--open');
      document.body.style.overflow = '';
      setTimeout(function() { modal.remove(); }, 300);
    }
  }

  function openModal() {
    var modal = document.getElementById('results-modal');
    if (modal) {
      document.body.style.overflow = 'hidden';
      // Force reflow before adding class for animation
      modal.offsetHeight;
      modal.classList.add('v-modal--open');
    }
  }

  // ===== RENDER RESULTS =====
  var ARROW = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

  function closeButton(label, cls) {
    return '<button type="button" class="btn ' + (cls || 'btn--secondary') + ' btn--lg" data-close-modal>' + label + '</button>';
  }

  function bindClose(content) {
    content.querySelectorAll('[data-close-modal]').forEach(function(b) {
      b.addEventListener('click', closeModal);
    });
  }

  function renderResults(modal, result, flightNumber, dateStr) {
    var content = modal.querySelector('#modal-content');
    var html = '';

    if (result.status === 'error') {
      html = renderError(result);
    } else {
      // Resultado y formulario en la misma pantalla (auditoría web 24/10/2026, cambio 5)
      html = renderEligible(result, flightNumber, dateStr) + whatsappButtonHtml(flightNumber, dateStr) + leadFormHtml(result, flightNumber, dateStr);
    }

    content.innerHTML = html;
    bindClose(content);

    // GA4: resultado del validador
    if (typeof gtag === 'function') {
      if (result.status === 'error') {
        gtag('event', 'validador_no_elegible', {
          flight_number: flightNumber,
          flight_date: dateStr,
          error_reasons: (result.errors || []).join(',')
        });
      } else {
        gtag('event', 'validador_elegible', {
          flight_number: flightNumber,
          flight_date: dateStr,
          airline: result.airline ? result.airline.code : '',
          compensation_est: result.compensation ? result.compensation.estimated : 0,
          confidence: result.confidence || ''
        });
        gtag('event', 'qualify_lead', {
          flight_number: flightNumber,
          compensation_est: result.compensation ? result.compensation.estimated : 0
        });
      }
    }

    if (result.status !== 'error') bindLeadForm(content, result, flightNumber, dateStr);
  }

  function renderError(result) {
    var title = 'Revisa los datos del vuelo';
    var msg = 'No hemos podido leer el vuelo. Comprueba el número (dos letras y hasta cuatro cifras, por ejemplo IB3456) y la fecha.';
    if (result.errors.indexOf('date_future') >= 0) {
      msg = 'La fecha del vuelo es posterior a hoy. Solo se pueden reclamar vuelos que ya se han hecho.';
    } else if (result.errors.indexOf('date_expired') >= 0) {
      title = 'Este vuelo ya no se puede reclamar';
      msg = 'Tiene más de 5 años, que es el plazo para reclamar en España.';
    }

    return '<div class="v-result v-result--error">' +
      '<h3 class="v-result__title">' + title + '</h3>' +
      '<p class="v-result__desc">' + msg + '</p>' +
      closeButton('Cerrar') +
    '</div>';
  }

  function formatEuros(n) {
    return n.toLocaleString('es-ES') + ' €';
  }

  function renderEligible(result, flightNumber, dateStr) {
    var airline = result.airline;
    var comp = result.compensation;
    var dateInfo = result.dateInfo;

    var compDisplay, compLabel;
    if (comp.min === comp.max) {
      compDisplay = formatEuros(comp.estimated);
      compLabel = 'Te pueden corresponder, por pasajero';
    } else {
      compDisplay = 'Entre ' + comp.min + ' y ' + formatEuros(comp.max);
      compLabel = 'Según la distancia del vuelo, por pasajero';
    }

    var timeDesc = '';
    if (dateInfo.daysAgo === 0) timeDesc = 'hoy';
    else if (dateInfo.daysAgo === 1) timeDesc = 'ayer';
    else if (dateInfo.daysAgo < 30) timeDesc = 'hace ' + dateInfo.daysAgo + ' días';
    else if (dateInfo.daysAgo < 365) { var m = Math.floor(dateInfo.daysAgo / 30); timeDesc = 'hace ' + m + (m === 1 ? ' mes' : ' meses'); }
    else { var y = Math.floor(dateInfo.daysAgo / 365); timeDesc = 'hace ' + y + (y === 1 ? ' año' : ' años'); }

    // Resultado más corto: vuelo, fecha y ley en una sola línea (mejora M30, 09/12/2026)
    var airlineNote = airline.isEU === true
      ? 'ley europea CE 261/2004'
      : 'ley europea si salió de la UE';

    var urgencyHtml = '';
    // Vuelo de hoy o de ayer: puede que aún no haya aterrizado (mejora M29, 26/11/2026; texto de M33, 16/12/2026).
    // Sin decir el límite de horas a quien aún vuela: la hora de llegada la tiene que dar él sin saber cuál hace falta.
    if (dateInfo.daysAgo <= 1) {
      urgencyHtml = '<p class="v-result__urgency">¿Aún no ha aterrizado? Espera a llegar y escríbenos por WhatsApp al 711 511 991 con la hora a la que se abrieron las puertas.</p>';
    }
    if (result.reasons.indexOf('close_to_expiry') >= 0) {
      urgencyHtml = '<p class="v-result__urgency">Tu vuelo está cerca del plazo de 5 años. Conviene reclamarlo cuanto antes.</p>';
    }

    return '<div class="v-result v-result--eligible">' +
      '<h3 class="v-result__title">Tu vuelo puede tener derecho a compensación</h3>' +

      '<div class="v-result__comp">' +
        '<span class="v-result__comp-label">' + compLabel + '</span>' +
        '<span class="v-result__comp-amount">' + compDisplay + '</span>' +
      '</div>' +

      '<p class="v-result__line"><strong>' + result.flightParsed.full + '</strong> · ' + airline.name + ' · ' + AERORECLAIM.formatDate(dateStr) + ' <span class="v-result__detail-sub">(' + timeDesc + ')</span> · ' + airlineNote + '</p>' +

      urgencyHtml +
    '</div>';
  }

  // Botón verde de WhatsApp con el vuelo y la fecha ya escritos (mejora M30, 09/12/2026).
  // El clic lo cuenta como «whatsapp» el contador general de enlaces a wa.me (M31).
  function whatsappButtonHtml(flightNumber, dateStr) {
    var texto = 'Hola, quiero reclamar el vuelo ' + flightNumber + ' del ' + AERORECLAIM.formatDate(dateStr) + '.';
    return '<a class="btn btn--lg btn--full v-wa-btn" href="https://wa.me/34711511991?text=' + encodeURIComponent(texto) + '" target="_blank" rel="noopener">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3 2.4 1 2.9.8 3.4.7.5-.1 1.7-.7 2-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/></svg>' +
      'Prefiero escribir por WhatsApp</a>';
  }

  // ===== VUELO DESDE FUERA DE LA UE =====
  function renderIneligible(content) {
    if (typeof gtag === 'function') gtag('event', 'prefilter_inelegible');
    content.innerHTML =
      '<div class="v-result v-result--error">' +
        '<h3 class="v-result__title">Este vuelo no está cubierto por la ley europea</h3>' +
        '<p class="v-result__desc">El Reglamento CE 261/2004 solo se aplica si el vuelo <strong>salió de la UE</strong> (con cualquier aerolínea) o si <strong>llegó a la UE con una aerolínea europea</strong>.</p>' +
        '<div class="v-ineligible">' +
          '<label for="ineligible-email" class="form-label">¿Tienes otro vuelo que sí salió de Europa? Déjanos tu email y te escribimos.</label>' +
          '<div class="v-ineligible__row">' +
            '<input type="email" id="ineligible-email" class="form-input" placeholder="tu@email.com" autocomplete="email">' +
            '<button type="button" id="ineligible-submit" class="btn btn--primary">Enviar</button>' +
          '</div>' +
          '<p id="ineligible-success" class="v-ineligible__ok" hidden>Anotado. Te escribiremos desde info@aeroreclaim.com.</p>' +
        '</div>' +
        closeButton('Cerrar') +
      '</div>';
    bindClose(content);

    var btn = content.querySelector('#ineligible-submit');
    btn.addEventListener('click', function() {
      var emailInput = content.querySelector('#ineligible-email');
      var emailVal = emailInput.value.trim();
      if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        emailInput.style.borderColor = 'var(--color-error)';
        return;
      }
      emailInput.style.borderColor = '';
      if (typeof gtag === 'function') {
        gtag('event', 'ineligible_email_capture');
      }
      try {
        fetch(LEAD_API, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'passenger_email=' + encodeURIComponent(emailVal) + '&incident_type=ineligible_waitlist&referral_source=' + encodeURIComponent(window.location.href)
        });
      } catch(e) {}
      btn.disabled = true;
      emailInput.disabled = true;
      content.querySelector('#ineligible-success').hidden = false;
    });
  }

  // Aerolínea no europea o desconocida en un formulario sin la pregunta del origen (portada, desde 26/10/2026):
  // la ley solo cubre a las no europeas si el vuelo salió de la UE, así que lo preguntamos aquí.
  // onNonEU: si la aerolínea es desconocida, en vez de descartar se pregunta si es europea.
  function renderOriginQuestion(content, onEU, onNonEU) {
    content.innerHTML =
      '<div class="v-result">' +
        '<h3 class="v-result__title">¿Desde dónde salió el vuelo?</h3>' +
        '<p class="v-result__desc">Con una aerolínea de fuera de Europa, la ley europea solo cubre los vuelos que salen de la UE.</p>' +
        '<div class="v-choice">' +
          '<button type="button" class="v-choice__btn" id="origin-eu">De España u otro país de la UE<span>Madrid, Barcelona, París, Roma…</span></button>' +
          '<button type="button" class="v-choice__btn" id="origin-noneu">De fuera de la UE<span>Bogotá, Nueva York, Londres, Estambul…</span></button>' +
        '</div>' +
      '</div>';
    content.querySelector('#origin-eu').addEventListener('click', function() {
      if (typeof gtag === 'function') gtag('event', 'prefilter_origen_eu');
      onEU();
    });
    content.querySelector('#origin-noneu').addEventListener('click', function() {
      if (typeof gtag === 'function') gtag('event', 'prefilter_origen_no_eu');
      if (onNonEU) onNonEU(); else renderIneligible(content);
    });
  }

  // Vuelo desde fuera de la UE con aerolínea desconocida: preguntamos.
  function renderAirlineQuestion(content, onEU) {
    content.innerHTML =
      '<div class="v-result">' +
        '<h3 class="v-result__title">¿Con qué aerolínea volabas?</h3>' +
        '<p class="v-result__desc">Para vuelos que salen de fuera de la UE, la ley europea solo cubre a las aerolíneas europeas.</p>' +
        '<div class="v-choice">' +
          '<button type="button" class="v-choice__btn" id="airline-eu">Aerolínea europea<span>Iberia, Vueling, Air Europa, Ryanair, easyJet, Volotea…</span></button>' +
          '<button type="button" class="v-choice__btn" id="airline-noneu">Aerolínea no europea<span>American, Delta, Emirates, Latam, Avianca…</span></button>' +
        '</div>' +
      '</div>';
    content.querySelector('#airline-eu').addEventListener('click', function() {
      if (typeof gtag === 'function') gtag('event', 'prefilter_aerolinea_eu');
      onEU();
    });
    content.querySelector('#airline-noneu').addEventListener('click', function() {
      renderIneligible(content);
    });
  }

  // ===== LEAD CAPTURE FORM =====
  // Mejora M33 (16/12/2026): avisar antes de enviar de lo que no da compensación, sin bloquear el formulario.
  // Retraso: se pregunta cuánto llegó tarde. Plus Ultra: la primera pregunta es cuándo le avisaron (regla de los 14 días).
  var AVISO_MENOS_3H = 'Con menos de 3 horas de retraso a la llegada la ley no da compensación. Si no sabes la hora exacta, envíalo igualmente y la miramos.';
  var AVISO_EN_VUELO = 'Espera a aterrizar y escríbenos por WhatsApp al 711 511 991 con la hora a la que se abrieron las puertas. Si lo prefieres, envía ya el formulario.';
  var AVISO_PU_14 = 'Si te avisaron con 14 días o más, la ley solo da el reembolso del billete o un cambio de vuelo, no la compensación. Si dudas de la fecha, envíalo igualmente y lo miramos.';

  function esPlusUltra(result) {
    return !!(result.airline && result.airline.code === 'PU');
  }

  function delayGroupHtml(result) {
    // Vuelo de hoy o de ayer: primero si ya ha aterrizado. A quien aún vuela no se le enseñan las horas
    // (regla del 31/10/2026: la hora de llegada la da sin saber cuál hace falta). EL INSPECTOR, 16/12/2026.
    var reciente = result.dateInfo && result.dateInfo.daysAgo <= 1;
    var landed = reciente
      ? '<span class="form-label" id="lead-landed-label">¿Ya ha aterrizado?</span>' +
        '<div class="v-issue v-issue--2" role="group" aria-labelledby="lead-landed-label">' +
          '<button type="button" class="v-issue__btn" data-landed="si" aria-pressed="false">Sí</button>' +
          '<button type="button" class="v-issue__btn" data-landed="air" aria-pressed="false">Aún no</button>' +
        '</div>' +
        '<p class="v-result__urgency v-aviso" id="lead-landed-note" hidden></p>'
      : '';
    return '<div class="form-group" id="lead-delay-group" hidden>' +
        landed +
        '<div id="lead-delay-hours"' + (reciente ? ' hidden' : '') + '>' +
          '<span class="form-label" id="lead-delay-label">¿Cuánto llegó tarde a destino?</span>' +
          '<div class="v-issue v-issue--2" role="group" aria-labelledby="lead-delay-label">' +
            '<button type="button" class="v-issue__btn" data-delay="lt3" aria-pressed="false">Menos de 3 h</button>' +
            '<button type="button" class="v-issue__btn" data-delay="ge3" aria-pressed="false">3 h o más</button>' +
          '</div>' +
          '<p class="v-result__urgency v-aviso" id="lead-delay-note" hidden></p>' +
        '</div>' +
      '</div>';
  }

  function plusUltraGroupHtml() {
    return '<div class="form-group" id="lead-pu-group">' +
        '<span class="form-label" id="lead-pu-label">¿Cuándo te avisaron de la cancelación?</span>' +
        '<div class="v-issue" role="group" aria-labelledby="lead-pu-label">' +
          '<button type="button" class="v-issue__btn" data-pu="lt14" aria-pressed="false">Menos de 14 días antes</button>' +
          '<button type="button" class="v-issue__btn" data-pu="ge14" aria-pressed="false">14 días o más antes</button>' +
          '<button type="button" class="v-issue__btn" data-pu="nose" aria-pressed="false">No lo sé</button>' +
        '</div>' +
        '<p class="v-result__urgency v-aviso" id="lead-pu-note" hidden></p>' +
      '</div>';
  }

  function leadFormHtml(result, flightNumber, dateStr) {
    var comp = result.compensation;
    var pu = esPlusUltra(result);
    return '<div class="v-lead v-lead--inline">' +
        '<div class="v-lead__header">' +
          '<p class="v-lead__subtitle">O déjanos tus datos y te escribimos sobre el ' + flightNumber + '.</p>' +
        '</div>' +
        '<form class="v-lead__form" id="lead-form" novalidate>' +
          (pu ? plusUltraGroupHtml() : '') +
          '<div class="form-group">' +
            '<label for="lead-name" class="form-label">Nombre y apellidos</label>' +
            '<input type="text" id="lead-name" class="form-input" placeholder="Tu nombre" required autocomplete="name">' +
            '<span class="form-error" aria-live="polite"></span>' +
          '</div>' +
          '<div class="form-group">' +
            '<label for="lead-email" class="form-label">Email</label>' +
            '<input type="email" id="lead-email" class="form-input" placeholder="tu@email.com" required autocomplete="email">' +
            '<span class="form-error" aria-live="polite"></span>' +
          '</div>' +
          '<div class="form-group">' +
            '<label for="lead-phone" class="form-label">Móvil (opcional, por si prefieres WhatsApp)</label>' +
            '<input type="tel" id="lead-phone" class="form-input" placeholder="600 000 000" autocomplete="tel" inputmode="tel">' +
            '<span class="form-error" aria-live="polite"></span>' +
          '</div>' +
          '<div class="form-group"' + (pu ? ' hidden' : '') + '>' +
            '<span class="form-label" id="lead-issue-label">¿Qué pasó con el vuelo?</span>' +
            '<div class="v-issue" role="group" aria-labelledby="lead-issue-label">' +
              '<button type="button" class="v-issue__btn" data-issue="delay" aria-pressed="false">Retraso</button>' +
              '<button type="button" class="v-issue__btn" data-issue="cancel" aria-pressed="false">Cancelación</button>' +
              '<button type="button" class="v-issue__btn" data-issue="overbook" aria-pressed="false">Overbooking</button>' +
            '</div>' +
            '<input type="hidden" id="lead-issue" value="' + (pu ? 'cancel' : '') + '">' +
            '<span class="form-error" aria-live="polite"></span>' +
          '</div>' +
          (pu ? '' : delayGroupHtml(result)) +
          '<div class="v-lead__consent">' +
            '<label class="v-lead__checkbox">' +
              '<input type="checkbox" id="lead-consent" required>' +
              '<span>Acepto la <a href="/politica-privacidad.html" target="_blank">Política de Privacidad</a> y las <a href="/condiciones-servicio.html" target="_blank">Condiciones del Servicio</a></span>' +
            '</label>' +
            '<span class="form-error" id="lead-consent-error" aria-live="polite"></span>' +
          '</div>' +
          '<button type="submit" class="btn btn--primary btn--lg btn--full">Enviar' + ARROW + '</button>' +
          '<input type="hidden" name="flight" value="' + flightNumber + '">' +
          '<input type="hidden" name="date" value="' + dateStr + '">' +
          '<input type="hidden" name="compensation_est" value="' + comp.estimated + '">' +
          '<input type="hidden" name="airline" value="' + (result.airline ? result.airline.name : '') + '">' +
        '</form>' +
        '<p class="v-result__reassurance">Enviarlo no te compromete a nada. Solo cobramos si te pagan: 25 % + IVA de lo que recuperemos.</p>' +
        '<p class="v-result__legal v-result__legal--bajo">El importe es una estimación: el final depende de la distancia, de cuánto llegaste tarde y de la causa. Lo revisa una persona antes de reclamar nada.</p>' +
      '</div>';
  }

  function bindLeadForm(container, result, flightNumber, dateStr) {
    var comp = result.compensation;
    var leadForm = container.querySelector('#lead-form');
    var issueBtns = leadForm.querySelectorAll('.v-issue__btn[data-issue]');
    var delayGroup = leadForm.querySelector('#lead-delay-group');
    issueBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        issueBtns.forEach(function(b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        document.getElementById('lead-issue').value = btn.getAttribute('data-issue');
        btn.closest('.form-group').querySelector('.form-error').textContent = '';
        // M33: con retraso, preguntamos cuánto llegó tarde
        if (delayGroup) delayGroup.hidden = btn.getAttribute('data-issue') !== 'delay';
      });
    });

    // M33: botones de respuesta con aviso debajo. El aviso no bloquea el envío.
    function bindAviso(selector, attr, noteId, avisos, evento) {
      var btns = leadForm.querySelectorAll(selector);
      var note = leadForm.querySelector('#' + noteId);
      btns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          btns.forEach(function(b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
          var val = btn.getAttribute(attr);
          var texto = avisos[val] || '';
          note.textContent = texto;
          note.hidden = !texto;
          if (typeof gtag === 'function') gtag('event', evento, { respuesta: val, flight_number: flightNumber });
        });
      });
    }
    if (delayGroup) bindAviso('.v-issue__btn[data-delay]', 'data-delay', 'lead-delay-note', { lt3: AVISO_MENOS_3H }, 'm33_retraso');
    if (leadForm.querySelector('#lead-landed-note')) {
      bindAviso('.v-issue__btn[data-landed]', 'data-landed', 'lead-landed-note', { air: AVISO_EN_VUELO }, 'm33_aterrizado');
      leadForm.querySelectorAll('.v-issue__btn[data-landed]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          leadForm.querySelector('#lead-delay-hours').hidden = btn.getAttribute('data-landed') !== 'si';
        });
      });
    }
    if (leadForm.querySelector('#lead-pu-group')) bindAviso('.v-issue__btn[data-pu]', 'data-pu', 'lead-pu-note', { ge14: AVISO_PU_14 }, 'm33_aviso_plus_ultra');
    document.getElementById('lead-consent').addEventListener('change', function() {
      if (!this.checked) return;
      this.closest('.v-lead__checkbox').style.color = '';
      document.getElementById('lead-consent-error').textContent = '';
    });

    // Lead form submission
    var leadFormStartFired = false;
    leadForm.addEventListener('focusin', function() {
      if (!leadFormStartFired) {
        leadFormStartFired = true;
        if (typeof gtag === 'function') {
          gtag('event', 'form_start', { event_category: 'funnel', form_id: 'lead-form' });
          // Antes salía al pulsar "Empezar la reclamación"; ahora, al empezar a rellenar
          gtag('event', 'mandato_inicio', {
            flight_number: flightNumber,
            flight_date: dateStr,
            airline: result.airline ? result.airline.code : '',
            compensation_est: comp.estimated
          });
        }
      }
    });
    leadForm.addEventListener('submit', function(e) {
      e.preventDefault();
      var name = document.getElementById('lead-name');
      var email = document.getElementById('lead-email');
      var issue = document.getElementById('lead-issue');
      var consent = document.getElementById('lead-consent');
      var valid = true;
      var firstInvalid = null;

      [name, email, issue].forEach(function(field) {
        var err = field.closest('.form-group').querySelector('.form-error');
        if (!field.value || !field.value.trim()) {
          field.style.borderColor = 'var(--color-error)';
          if (err) err.textContent = field === issue ? 'Elige qué pasó con el vuelo' : 'Campo obligatorio';
          valid = false;
          if (!firstInvalid) firstInvalid = field === issue ? issueBtns[0] : field;
        } else {
          field.style.borderColor = '';
          if (err) err.textContent = '';
        }
      });

      if (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
        email.style.borderColor = 'var(--color-error)';
        var err = email.closest('.form-group').querySelector('.form-error');
        if (err) err.textContent = 'Introduce un email válido';
        valid = false;
        if (!firstInvalid) firstInvalid = email;
      }

      // Móvil opcional: solo dígitos (y + al principio), entre 9 y 15 cifras
      var phone = document.getElementById('lead-phone');
      var phoneVal = phone ? phone.value.replace(/[\s().-]/g, '') : '';
      if (phoneVal && !/^\+?\d{9,15}$/.test(phoneVal)) {
        phone.style.borderColor = 'var(--color-error)';
        var perr = phone.closest('.form-group').querySelector('.form-error');
        if (perr) perr.textContent = 'Revisa el número (o déjalo en blanco)';
        valid = false;
        if (!firstInvalid) firstInvalid = phone;
      } else if (phone) {
        phone.style.borderColor = '';
        var perr2 = phone.closest('.form-group').querySelector('.form-error');
        if (perr2) perr2.textContent = '';
      }

      var consentErr = document.getElementById('lead-consent-error');
      if (!consent.checked) {
        consent.closest('.v-lead__checkbox').style.color = 'var(--color-error)';
        consentErr.textContent = 'Marca la casilla para poder enviarlo';
        valid = false;
        if (!firstInvalid) firstInvalid = consent;
      } else {
        consent.closest('.v-lead__checkbox').style.color = '';
        consentErr.textContent = '';
      }

      if (!valid) {
        firstInvalid.focus();
        return;
      }

      // Collect lead data
      var refParam = new URLSearchParams(window.location.search).get('ref') || '';
      if (!refParam) { try { refParam = sessionStorage.getItem('aeroreclaim_ref') || ''; } catch(e) {} }

      // Construir referral_source completo (ref > UTM > google-ads > referrer > organic)
      var referralSource = buildReferralSource(refParam);
      // El receptor del formulario no tiene columna de teléfono: viaja en referral_source,
      // separado por " | tel:" (lo lee el Motor diario en la línea "Origen:" del aviso).
      var referralWithPhone = phoneVal ? referralSource + ' | tel:' + phoneVal : referralSource;
      var leadData = {
        name: name.value.trim(),
        email: email.value.trim(),
        issue: issue.value,
        flight: flightNumber,
        date: dateStr,
        airline: result.airline ? result.airline.name : '',
        compensation_est: comp.estimated,
        referral: referralSource,   // full UTM string (e.g. 'google / cpc / test')
        timestamp: new Date().toISOString()
      };

      // Store lead in memory
      AERORECLAIM.leads = AERORECLAIM.leads || [];
      AERORECLAIM.leads.push(leadData);

      // POST to Google Apps Script endpoint via fetch no-cors (works without Google session)
      var issueMap = { 'delay': 'Retraso >3h', 'cancel': 'Cancelación', 'overbook': 'Overbooking', 'other': 'Otro' };
      var formBody = [
        'passenger_name=' + encodeURIComponent(leadData.name),
        'passenger_email=' + encodeURIComponent(leadData.email),
        'flight_number=' + encodeURIComponent(leadData.flight),
        'flight_date=' + encodeURIComponent(leadData.date),
        'airline_name=' + encodeURIComponent(leadData.airline),
        'incident_type=' + encodeURIComponent(issueMap[leadData.issue] || leadData.issue),
        'estimated_compensation=' + encodeURIComponent(leadData.compensation_est + '€'),
        'referral_source=' + encodeURIComponent(referralWithPhone)
      ].join('&');
      try {
        fetch(LEAD_API, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: formBody
        }).then(function() {
          contarEmbudo('formulario');
          if (typeof gtag === 'function') {
            gtag('event', 'lead_capturado', {
              event_category: 'formulario',
              event_label: 'mandato_completado',
              flight_number: flightNumber,
              airline: result.airline ? result.airline.code : '',
              compensation_est: comp.estimated,
              issue_type: issue.value,
              value: comp.estimated * 0.25,
              currency: 'EUR'
            });
            gtag('event', 'close_convert_lead', {
              value: comp.estimated * 0.25,
              currency: 'EUR'
            });
          }
        });
      } catch(err) { /* silent */ }

      // Copia de seguridad del lead (15/12/2026): el mismo formulario va también al programa de info@
      // (el del contador), independiente del de arriba. Si en 1 hora no llega el aviso normal del lead,
      // ese programa avisa con los datos para que no se pierda nadie. No depende de las cookies.
      try {
        fetch(CONTADOR_URL, {
          method: 'POST',
          mode: 'no-cors',
          keepalive: true,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'copia=1&' + formBody
        });
      } catch(err) { /* silent */ }

      // Update referral_source via GET to v8 deployment (avoids duplicate rows)
      if (refParam) {
        try {
          var refUrl = 'https://script.google.com/macros/s/AKfycbwxjXiq1rJPVTkRCDO2E9dAOSeMcgyNz6moyd8vejtii77CvNI8gD4nYhQT59kBXKaXCQ/exec';
          refUrl += '?action=update_referral&email=' + encodeURIComponent(leadData.email) + '&referral=' + encodeURIComponent(refParam);
          fetch(refUrl, { mode: 'no-cors' });
        } catch(e) { /* silent */ }
      }

      // Show success
      showLeadSuccess(container, leadData);
    });
  }

  function showLeadSuccess(container, data) {
    container.innerHTML =
      '<div class="v-success">' +
        '<h3 class="v-success__title">Recibido</h3>' +
        '<p class="v-success__desc">Tenemos tu solicitud para el vuelo <strong>' + data.flight + '</strong>.</p>' +
        '<div class="v-success__next">' +
          '<h4>Qué pasa ahora</h4>' +
          '<ol>' +
            '<li>En unos minutos te llega un correo de Pol desde info@aeroreclaim.com a <strong>' + data.email + '</strong>. Si no lo ves, mira en spam o en promociones.</li>' +
            '<li>Si tu caso está claro, ese correo ya te dice cuánto te corresponde. Si hay algo que revisar, te escribo en cuanto lo tenga revisado, normalmente en un día laborable.</li>' +
            '<li>Para empezar solo tendrás que responder con la palabra ACEPTO.</li>' +
          '</ol>' +
        '</div>' +
        closeButton('Entendido', 'btn--primary') +
      '</div>';
    bindClose(container);
  }

  // ===== FORM HANDLER =====
  function setupValidatorForm(formId) {
    var form = document.getElementById(formId);
    if (!form) return;

    // Funnel: form_start, fire once on first interaction
    var formStartFired = false;
    form.addEventListener('focusin', function() {
      if (!formStartFired) {
        formStartFired = true;
        contarEmbudo('comprobar');
        if (typeof gtag === 'function') {
          gtag('event', 'validador_inicio', { form_id: formId });
        }
      }
    });

    form.addEventListener('submit', function(e) {
      e.preventDefault();

      var flightInput = form.querySelector('input[type="text"]');
      var dateInput = form.querySelector('input[type="date"]');

      var valid = true;

      // Flight number validation
      if (flightInput) {
        // Sin espacios ni guiones ("VY 8715") y con códigos de cifra (V7, U2, I2, W6)
        var flightVal = flightInput.value.trim().toUpperCase().replace(/[\s-]/g, '');
        var flightPattern = /^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}$/;
        var errorEl = flightInput.closest('.form-group') ? flightInput.closest('.form-group').querySelector('.form-error') : null;

        if (!flightVal) {
          flightInput.style.borderColor = 'var(--color-error)';
          if (errorEl) errorEl.textContent = 'Introduce un número de vuelo';
          valid = false;
        } else if (!flightPattern.test(flightVal)) {
          flightInput.style.borderColor = 'var(--color-error)';
          if (errorEl) errorEl.textContent = 'Escríbelo como en la tarjeta de embarque, por ejemplo IB3456 o V71234';
          if (typeof gtag === 'function') gtag('event', 'validador_error_formato', { form_id: formId });
          valid = false;
        } else {
          flightInput.style.borderColor = '';
          if (errorEl) errorEl.textContent = '';
          flightInput.value = flightVal;
        }
      }

      // Date validation
      if (dateInput) {
        var errorEl2 = dateInput.closest('.form-group') ? dateInput.closest('.form-group').querySelector('.form-error') : null;
        if (!dateInput.value) {
          dateInput.style.borderColor = 'var(--color-error)';
          if (errorEl2) errorEl2.textContent = 'Selecciona la fecha del vuelo';
          valid = false;
        } else {
          dateInput.style.borderColor = '';
          if (errorEl2) errorEl2.textContent = '';
        }
      }

      if (!valid) return;

      var flightNumber = flightInput.value.trim().toUpperCase();
      var dateStr = dateInput.value;

      // GA4 event
      if (typeof gtag === 'function') {
        gtag('event', 'flight_check', {
          flight_number: flightNumber,
          flight_date: dateStr
        });
      }

      // Run validation
      var result = AERORECLAIM.validate(flightNumber, dateStr);

      // ¿Desde dónde salió? (solo en los formularios que lo preguntan)
      var originInput = form.querySelector('input[name="origen"]:checked');
      var origin = originInput ? originInput.value : 'eu';
      if (originInput && typeof gtag === 'function') {
        gtag('event', origin === 'noneu' ? 'prefilter_origen_no_eu' : 'prefilter_origen_eu');
      }

      var modal = createResultsModal();
      openModal();
      var content = modal.querySelector('#modal-content');

      if (origin === 'noneu' && result.status !== 'error') {
        if (result.airline.isEU === false) {
          renderIneligible(content);
          return;
        }
        if (result.airline.isEU !== true) {
          renderAirlineQuestion(content, function() {
            renderResults(modal, result, flightNumber, dateStr);
          });
          return;
        }
      }

      if (!originInput && result.status !== 'error' && result.airline && result.airline.isEU !== true) {
        var mostrar = function() { renderResults(modal, result, flightNumber, dateStr); };
        renderOriginQuestion(content, mostrar, result.airline.isEU === false ? null : function() {
          renderAirlineQuestion(content, mostrar);
        });
        return;
      }

      renderResults(modal, result, flightNumber, dateStr);
    });

    // Clear errors on input
    form.querySelectorAll('input').forEach(function(input) {
      input.addEventListener('input', function() {
        this.style.borderColor = '';
        var errorEl = this.closest('.form-group') ? this.closest('.form-group').querySelector('.form-error') : null;
        if (errorEl) errorEl.textContent = '';
      });
    });
  }

  setupValidatorForm('flight-form');
  setupValidatorForm('cta-form');

  // ===== SCROLL ANIMATIONS =====
  var observerOptions = { root: null, rootMargin: '0px 0px -60px 0px', threshold: 0.1 };
  var observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, observerOptions);

  var sections = document.querySelectorAll('.steps, .comp-cards, .why-grid, .testimonials, .faq-list');
  sections.forEach(function(section) {
    var items = section.querySelectorAll('.animate-on-scroll');
    items.forEach(function(el, index) {
      el.style.transitionDelay = index * 80 + 'ms';
    });
  });

  document.querySelectorAll('.animate-on-scroll').forEach(function(el) {
    observer.observe(el);
  });

  // ===== ACTIVE NAV =====
  var pageSections = document.querySelectorAll('section[id]');
  var navLinks = document.querySelectorAll('.nav__link');

  function highlightNav() {
    var scrollY = window.scrollY + 120;
    pageSections.forEach(function(section) {
      var top = section.offsetTop;
      var height = section.offsetHeight;
      var id = section.getAttribute('id');
      if (scrollY >= top && scrollY < top + height) {
        navLinks.forEach(function(link) {
          link.style.color = '';
          if (link.getAttribute('href') === '#' + id) {
            link.style.color = 'var(--color-primary)';
          }
        });
      }
    });
  }

  window.addEventListener('scroll', highlightNav, { passive: true });

})();
