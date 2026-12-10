addEventListener('error', e => {
  const m = document.getElementById('msg');
  if (m) m.textContent = 'Erro na página: ' + e.message;
});

if (!window.d3 || typeof D === 'undefined') {
  document.body.insertAdjacentHTML(
    'afterbegin',
    '<p style="padding:20px">Não foi possível carregar D3 ou os dados do mapa. Verifique se data.js e d3 estão carregados antes de app.js.</p>'
  );
} else {
  const $ = s => document.querySelector(s);
  const nf = new Intl.NumberFormat('pt-BR');
  const cp = new Intl.NumberFormat('pt-BR', {
    notation: 'compact',
    maximumFractionDigits: 1
  });

  const F = {
    brl: v => Number(v).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: 2
    }),
    int: v => nf.format(Math.round(Number(v))),
    d1: v => Number(v).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    }),
    d2: v => Number(v).toLocaleString('pt-BR', {
      maximumFractionDigits: 2
    }),
    pct: v => Number(v).toLocaleString('pt-BR', {
      maximumFractionDigits: 2
    }) + '%',
    auto: v => Number(v).toLocaleString('pt-BR', {
      maximumFractionDigits: 3
    })
  };

  function formatarValor(indicador, valor) {
    if (
      valor == null ||
      valor === '' ||
      !Number.isFinite(Number(valor))
    ) {
      return 'sem dado';
    }

    const formatador = F[indicador?.fmt] || F.auto;
    return formatador(Number(valor));
  }

  function normalizarCabecalho(valor) {
    return String(valor ?? '')
      .replace(/^\uFEFF/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  function normalizarNome(valor) {
    return normalizarCabecalho(valor);
  }

  function topo2feats(t, o) {
    const [sx, sy] = t.transform.scale;
    const [tx, ty] = t.transform.translate;

    const arcs = t.arcs.map(a => {
      let x = 0, y = 0;

      return a.map(([dx, dy]) => [
        (x += dx) * sx + tx,
        (y += dy) * sy + ty
      ]);
    });

    const ring = r => {
      let out = [];

      r.forEach(i => {
        const a = i < 0
          ? arcs[~i].slice().reverse()
          : arcs[i];

        out = out.concat(out.length ? a.slice(1) : a);
      });

      return out;
    };

    return o.geometries.map(g => ({
      type: 'Feature',
      properties: g.properties,
      geometry: g.type === 'Polygon'
        ? {
            type: 'Polygon',
            coordinates: g.arcs.map(ring)
          }
        : {
            type: 'MultiPolygon',
            coordinates: g.arcs.map(p => p.map(ring))
          }
    }));
  }

  const IND = D.ind;
  const feats = topo2feats(D.topo, D.topo.objects['23']);
  const ind = id => IND.find(i => i.id === id);

  const yrs = () => [
    ...new Set(IND.flatMap(i => i.anos || []))
  ].sort((a, b) => a - b);

  const S = {
    cur: 'pib_pc',
    x: 'pib_pc',
    y: 'ideb_i',
    year: yrs().at(-1) ?? null,
    sel: null,
    cmp: null,
    hov: null
  };

  const gruposAbertos = new Set();
  const cardAbertos = new Set();

  const maisProximo = (lista, alvo) =>
    lista.reduce((a, b) => Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a);

  const anoDe = i => {
    if (!i || !i.anos || !i.anos.length) return null;
    return i.anos.includes(S.year) ? S.year : maisProximo(i.anos, S.year);
  };

  const anosSlider = () => {
    const cur = ind(S.cur);
    const lista = cur?.anos?.length
      ? cur.anos
      : [ind(S.x), ind(S.y)].filter(Boolean).flatMap(i => i.anos || []);
    const u = [...new Set(lista)].sort((a, b) => a - b);
    return u.length ? u : yrs();
  };

  const get = (i, c) => {
    if (!i || !i.v) return null;

    const a = i.v[c];

    if (a == null) return null;

    if (!i.anos) {
      const v = Number(a);
      return Number.isFinite(v) ? v : null;
    }

    const k = i.anos.indexOf(anoDe(i));

    if (k < 0 || a[k] == null) return null;

    const v = Number(a[k]);
    return Number.isFinite(v) ? v : null;
  };

  const dark = () => {
    const t = document.documentElement.dataset.theme;

    return t === 'dark' ||
      (
        t !== 'light' &&
        matchMedia('(prefers-color-scheme: dark)').matches
      );
  };

  
  const RAMP = [
    '#DCEBFE', // Menor valor: azul claro
    '#BFDBFE',
    '#60A5FA',
    '#2563EB',
    '#1E3A8A'  // Maior valor: azul escuro
  ];

  const RAMP_DARK = ['#16295A', '#1E4FB8', '#3B82F6', '#93C5FD', '#EFF6FF'];
  const RAMPAS = {
    'Educação': RAMP,
    'Saúde': ['#DDF5E6', '#A7E3BE', '#4CC38A', '#1E9A63', '#0B5D3B'],
    'Economia': ['#FEF1D2', '#FCD98A', '#F5A83A', '#D9730D', '#8A3B06'],
    'Comércio': ['#FDE4E1', '#F9B8B0', '#EE7A6E', '#D13F3A', '#7F1D1D'],
    'Desenvolvimento humano': ['#EEE6FD', '#CDB9F8', '#9F7AEA', '#6D3FD1', '#3B1F86'],
    'Cultura': ['#FCE7F3', '#F7B6D8', '#E86BAA', '#BE2F7E', '#6D1148'],
    'Demografia': ['#D9F4F4', '#9FE0E0', '#3FBBC0', '#17888F', '#0A4B52'],
    'Saneamento': ['#EEF5D6', '#CFE59B', '#9CC84B', '#6A9A1F', '#3A5A0C'],
    'Segurança': ['#E8ECF1', '#C3CCD8', '#8795AB', '#4C5B73', '#222C3D']
  };
  const rampaDe = g => {
    const r = RAMPAS[g] || RAMP;
    return dark() ? (r === RAMP ? RAMP_DARK : [...r].reverse()) : r;
  };
  const interp = g => d3.interpolateRgbBasis(rampaDe(g));
  const corTema = g => rampaDe(g)[dark() ? 2 : 3];
  const ICONES = {
    'Economia': '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    'Comércio': '<path d="M6 7h12l1 13H5z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    'Desenvolvimento humano': '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>',
    'Educação': '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
    'Saúde': '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
    'Cultura': '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    'Demografia': '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a5 5 0 0 1 10 0v1"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a4 4 0 0 1 5 4v2"/>',
    'Saneamento': '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    'Segurança': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'
  };
  const icone = g => ICONES[g]
    ? `<svg class="gi" style="color:${corTema(g)};width:16px;height:16px" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[g]}</svg>`
    : '';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let primeiroRender = true;
  let ultimoCur = null, ultimaChaveSc = '', ultimaChaveCard = '', centros = null, scAnimando = false;
  let movInd = '', movChave = '';
  let brushSet = null, brushPx = null, movendoBrush = false, hashAtual = '';
  let cache = {};

  const allv = i => Object.keys(i?.v || {})
    .map(c => get(i, c))
    .filter(v => v != null && Number.isFinite(v))
    .sort(d3.ascending);

 
  function construirEscala(values, grupo) {
    const f = interp(grupo);

    if (!values.length) {
      const vazia = d3.scaleSequential(f).domain([0, 1]);
      vazia.legendValues = [];
      return vazia;
    }

   
    const distintos = [...new Set(values)];

    if (distintos.length >= 2 && distintos.length <= 8) {
      const n = distintos.length;
      const cores = new Map(
        distintos.map((v, k) => [v, f(k === 0 ? 0.04 : 0.2 + 0.8 * k / (n - 1))])
      );
      const fn = v => cores.get(v) ?? f(0.04);

      fn.discrete = distintos;
      fn.cores = cores;
      fn.legendValues = distintos;

      return fn;
    }

    const min = values[0];
    const resto = values.filter(v => v > min);
    const parteNoMinimo = (values.length - resto.length) / values.length;

    if (parteNoMinimo > 0.2 && resto.length >= 2) {
      const q = d3.scaleSequentialQuantile(t => f(0.2 + 0.8 * t)).domain(resto);
      const fn = v => (v <= min ? f(0.04) : q(v));

      fn.legendValues = [
        min,
        ...[0.25, 0.5, 0.75, 1].map(p => d3.quantileSorted(resto, p))
      ];

      return fn;
    }

    const q = d3.scaleSequentialQuantile(f).domain(values);

    q.legendValues = [0, 0.25, 0.5, 0.75, 1]
      .map(p => d3.quantileSorted(values, p));

    return q;
  }

  const scale = i => {
    if (!i) {
      const vazia = d3.scaleSequential(interp()).domain([0, 1]);
      vazia.legendValues = [];
      return vazia;
    }

    const key = `${i.id}-${i.anos ? anoDe(i) : 'unico'}`;

    if (!cache[key]) {
      cache[key] = construirEscala(allv(i), i.grupo);
    }

    return cache[key];
  };

  const tip = $('#tip');

  function showTip(e, c) {
    const m = D.meta[c];
    const I = ind(S.cur);
    const v = get(I, c);

    if (!tip || !m) return;

    tip.textContent = '';

    const title = document.createElement('b');
    title.textContent = m.n;

    tip.appendChild(title);
    tip.appendChild(document.createElement('br'));
    tip.appendChild(document.createTextNode(formatarValor(I, v)));

    const serie = I.anos && Array.isArray(I.v[c]) ? I.v[c] : null;
    const pts = serie ? serie.map((y, k) => [k, y]).filter(p => p[1] != null) : [];
    if (pts.length > 1) {
      const w = 124, h = 30, ex = d3.extent(pts, p => p[1]);
      const fx = k => 3 + k / (serie.length - 1) * (w - 6);
      const fy = y => h - 3 - ((y - ex[0]) / ((ex[1] - ex[0]) || 1)) * (h - 6);
      const ns = 'http://www.w3.org/2000/svg';
      const sv = document.createElementNS(ns, 'svg');
      sv.setAttribute('width', w); sv.setAttribute('height', h); sv.setAttribute('class', 'tip-sp');
      const pl = document.createElementNS(ns, 'polyline');
      pl.setAttribute('points', pts.map(p => fx(p[0]) + ',' + fy(p[1])).join(' '));
      sv.appendChild(pl);
      const k = I.anos.indexOf(anoDe(I));
      if (serie[k] != null) {
        const ci = document.createElementNS(ns, 'circle');
        ci.setAttribute('cx', fx(k)); ci.setAttribute('cy', fy(serie[k])); ci.setAttribute('r', 3);
        sv.appendChild(ci);
      }
      tip.appendChild(document.createElement('br'));
      tip.appendChild(sv);
    }

    tip.style.opacity = 1;
    tip.style.left = Math.max(
      8,
      Math.min(e.clientX + 14, innerWidth - 230)
    ) + 'px';

    tip.style.top = Math.max(
      8,
      Math.min(e.clientY + 14, innerHeight - 120)
    ) + 'px';
  }

  const hide = () => {
    if (tip) tip.style.opacity = 0;
  };

  function hover(c) {
    S.hov = c;
    hl();
  }

  function pick(c) {
    painelAberto = false;
    S.sel = S.sel == c ? null : c;
    if (!S.sel || S.cmp == S.sel) S.cmp = null;
    render();
  }

  const W = 600, H = 680;

  const proj = d3.geoMercator().fitSize(
    [W, H],
    {
      type: 'FeatureCollection',
      features: feats
    }
  );

  const pg = d3.geoPath(proj);

  const map = d3.select('#map')
    .attr('viewBox', `0 0 ${W} ${H}`);

  const paths = map.selectAll('path')
    .data(feats)
    .join('path')
    .attr('d', pg)
    .attr('tabindex', 0)
    .attr('aria-label', d =>
      D.meta[d.properties.cod]?.n || 'Município'
    )
    .on('pointermove', (e, d) => {
      showTip(e, d.properties.cod);
      hover(d.properties.cod);
    })
    .on('pointerleave', () => {
      hide();
      hover(null);
    })
    .on('click', (e, d) => {
      const c = d.properties.cod;
      if ((e.shiftKey || e.ctrlKey || e.metaKey) && S.sel && S.sel != c) { S.cmp = c; render(); }
      else pick(c);
    })
    .on('keydown', (e, d) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick(d.properties.cod);
      }
    });

  
  const camadaPontos = map.append('g').attr('class', 'pontos');

  map.insert('path', ':first-child')
    .attr('class', 'sombra')
    .attr('d', pg({ type: 'FeatureCollection', features: feats }))
    .attr('aria-hidden', 'true');

  const CIDADES = {
    '2304400': ['Fortaleza', 'end', -10, 4],
    '2312908': ['Sobral', 'middle', 0, -8],
    '2307304': ['Juazeiro do Norte', 'start', 9, -3],
    '2304202': ['Crato', 'end', -7, 12],
    '2305506': ['Iguatu', 'middle', 0, 16],
    '2311306': ['Quixadá', 'middle', 0, -8],
    '2313302': ['Tauá', 'end', -8, 4],
    '2302602': ['Camocim', 'middle', 0, -8],
    '2301109': ['Aracati', 'start', 8, 4]
  };
  const camadaRotulos = map.append('g').attr('class', 'rotulos').attr('aria-hidden', 'true');
  feats.filter(f => CIDADES[f.properties.cod]).forEach(f => {
    const [nome, ancora, dx, dy] = CIDADES[f.properties.cod];
    const [cx, cy] = pg.centroid(f);
    camadaRotulos.append('text')
      .attr('x', cx + dx).attr('y', cy + dy)
      .attr('text-anchor', ancora)
      .text(nome);
  });

  // ===== Zoom e arrasto do mapa =====
  // Tudo que desenha o mapa vai para uma camada só, que recebe o zoom.
  const camadaZoom = map.append('g').attr('id', 'zoom-layer');
  [...map.node().children].forEach(n => { if (n !== camadaZoom.node()) camadaZoom.node().appendChild(n); });

  const ZMAX = 14, ZPASSO = 1.7;
  let kAtual = 1;
  map.style('touch-action', 'pan-y pinch-zoom');

  const zoom = d3.zoom()
    .scaleExtent([1, ZMAX])
    .wheelDelta(e => -e.deltaY * (e.deltaMode === 1 ? 0.08 : e.deltaMode ? 1 : (Math.abs(e.deltaY) < 30 ? 0.02 : 0.0035)))
    .extent([[0, 0], [W, H]])
    .translateExtent([[0, 0], [W, H]])
    .filter(e => {
      if (e.type === 'wheel') return e.ctrlKey || e.metaKey;           // Ctrl/⌘ + rolagem (ou pinça no trackpad)
      if (e.type === 'dblclick') return false;                          // duplo clique não amplia (clique seleciona)
      if (e.type.startsWith('touch')) return kAtual > 1.001 || (e.touches && e.touches.length > 1);
      return !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey;      // arrastar com o botão esquerdo
    })
    .on('start', () => { hide(); hover(null); })
    .on('zoom', e => {
      kAtual = e.transform.k;
      camadaZoom.attr('transform', e.transform);
      map.style('--k', kAtual);
      map.classed('ampliado', kAtual > 1.001);
      map.style('touch-action', kAtual > 1.001 ? 'none' : 'pan-y pinch-zoom');
      botoesZoom();
    });
  map.call(zoom).on('dblclick.zoom', null);

  const caixaMapa = map.node().parentNode;
  const ctlZoom = document.createElement('div');
  ctlZoom.className = 'zoom-ctl';
  ctlZoom.innerHTML =
    '<button type="button" data-z="in" aria-label="Aproximar o mapa" title="Aproximar">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' +
    '<button type="button" data-z="out" aria-label="Afastar o mapa" title="Afastar">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button>' +
    '<button type="button" data-z="reset" aria-label="Mostrar o mapa inteiro" title="Mostrar o mapa inteiro">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button>';
  caixaMapa.appendChild(ctlZoom);

  const dicaZoom = document.createElement('div');
  dicaZoom.className = 'zoom-dica';
  dicaZoom.setAttribute('aria-hidden', 'true');
  dicaZoom.textContent = (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl') + ' + rolagem para ampliar o mapa';
  caixaMapa.appendChild(dicaZoom);

  function botoesZoom() {
    ctlZoom.querySelector('[data-z=in]').disabled = kAtual >= ZMAX - 0.001;
    ctlZoom.querySelector('[data-z=out]').disabled = kAtual <= 1.001;
    ctlZoom.querySelector('[data-z=reset]').disabled = kAtual <= 1.001;
  }
  botoesZoom();

  ctlZoom.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const t = map.transition().duration(RM ? 0 : 250);
    if (b.dataset.z === 'in') zoom.scaleBy(t, ZPASSO);
    else if (b.dataset.z === 'out') zoom.scaleBy(t, 1 / ZPASSO);
    else zoom.transform(t, d3.zoomIdentity);
  });

  // Rolagem comum sobre o mapa continua rolando a página; avisa como ampliar.
  let tDica = 0;
  map.on('wheel.dica', e => {
    if (e.ctrlKey || e.metaKey) return;
    dicaZoom.classList.add('on');
    clearTimeout(tDica);
    tDica = setTimeout(() => dicaZoom.classList.remove('on'), 1400);
  }, { passive: true });

  function desenharPontos() {
    const pontos = (D.pontos?.[S.cur]) || [];

    camadaPontos.selectAll('*').remove();

    if (!pontos.length) return;

    const grupos = d3.rollups(
      pontos,
      lista => ({
        cod: lista[0].cod,
        lista,
        xy: [
          d3.mean(lista, p => proj([p.lon, p.lat])[0]),
          d3.mean(lista, p => proj([p.lon, p.lat])[1])
        ]
      }),
      p => p.cod
    ).map(([, g]) => g);

    const marcador = camadaPontos.selectAll('g')
      .data(grupos)
      .join('g')
      .attr('class', 'ponto')
      .attr('transform', g => `translate(${g.xy})`)
      .on('pointermove', (e, g) => {
        showPointTip(e, g);
        hover(g.cod);
      })
      .on('pointerleave', () => {
        hide();
        hover(null);
      })
      .on('click', (e, g) => pick(g.cod));

    marcador.append('circle')
      .attr('r', g => g.lista.length > 1 ? 11 : 7);

    marcador.filter(g => g.lista.length > 1)
      .append('text')
      .attr('dy', '0.35em')
      .text(g => g.lista.length);
  }

  function showPointTip(e, g) {
    if (!tip) return;

    tip.textContent = '';

    const title = document.createElement('b');
    title.textContent = D.meta[g.cod]?.n || '';
    tip.appendChild(title);

    g.lista.forEach(p => {
      tip.appendChild(document.createElement('br'));
      tip.appendChild(document.createTextNode(`${p.nome} (${p.ano})`));
    });

    tip.style.opacity = 1;
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - 260)) + 'px';
    tip.style.top = Math.max(8, Math.min(e.clientY + 14, innerHeight - 110)) + 'px';
  }

  function hl() {
    paths
      .classed('hov', d => d.properties.cod == S.hov)
      .classed('sel', d => d.properties.cod == S.sel);

    if (!scAnimando) d3.selectAll('#sc circle')
      .attr('r', d =>
        d.c == S.hov || d.c == S.sel ? 7 : 4
      )
      .attr('stroke-width', d =>
        d.c == S.hov || d.c == S.sel ? 2 : 0.8
      );

    d3.selectAll('.bar-rect')
      .attr('stroke', d =>
        d.c == S.hov || d.c == S.sel ? 'var(--hi)' : 'none'
      )
      .attr('stroke-width', d =>
        d.c == S.hov || d.c == S.sel ? 2 : 0
      );

    paths.filter(d => d.properties.cod == S.sel).raise();
    paths.filter(d => d.properties.cod == S.hov).raise();
    paths.classed('cmp', d => d.properties.cod == S.cmp);
    paths.filter(d => d.properties.cod == S.cmp).raise();
    camadaPontos.raise();
    camadaRotulos.raise();
  }

  function legendaSemDado(L, nota) {
    const s = document.createElement('span'), c = document.createElement('i');
    c.style.background = 'var(--na)';
    s.append(c, 'sem dado');
    L.appendChild(s);
    if (nota) {
      const n = document.createElement('small');
      n.className = 'leg-note';
      n.textContent = 'Faixas por quantis: cada cor reúne ~a mesma quantidade de municípios.';
      L.appendChild(n);
    }
  }

  function marcadorSel(I) {
    const L = $('#leg');
    if (!L || !S.sel) return;
    const v = get(I, S.sel);
    if (v == null) return;
    const n = document.createElement('small');
    n.className = 'leg-sel';
    n.textContent = `▲ ${D.meta[S.sel].n}: ${formatarValor(I, v)}`;
    L.appendChild(n);
  }

  function legend(I) {
    legendBase(I);
    marcadorSel(I);
  }

  function legendBase(I) {
    const L = $('#leg');

    if (!L) return;

    const sc = scale(I);
    const valoresLegenda = sc.legendValues || [];

    if (sc.discrete) {
      L.classList.add('leg-discrete');
      L.style.background = 'none';
      L.innerHTML = '';

      sc.discrete.forEach(valor => {
        const item = document.createElement('span');
        const chip = document.createElement('i');

        chip.style.background = sc.cores.get(valor);
        item.appendChild(chip);
        item.appendChild(document.createTextNode(formatarValor(I, valor)));
        L.appendChild(item);
      });

      legendaSemDado(L, false);
      return;
    }

    L.classList.add('leg-discrete');
    L.style.background = 'none';
    L.innerHTML = '';

    const fl = v => I.fmt === 'brl' ? 'R$ ' + cp.format(v) : formatarValor(I, v);
    const selV = S.sel ? get(I, S.sel) : null;
    let marcado = false;

    for (let k = 0; k < valoresLegenda.length - 1; k++) {
      const x0 = valoresLegenda[k], x1 = valoresLegenda[k + 1];
      if (x0 == null || x1 == null) continue;
      const item = document.createElement('span'), chip = document.createElement('i');
      chip.style.background = sc((x0 + x1) / 2);
      if (selV != null && !marcado && selV <= x1) { item.classList.add('on'); marcado = true; }
      item.append(chip, fl(x0) + ' – ' + fl(x1));
      L.appendChild(item);
    }

    legendaSemDado(L, true);
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[ch]);
  }

  function blocoComparar(el) {
    const box = document.createElement('div');
    box.className = 'cmp-box';

    if (!S.cmp) {
      box.innerHTML =
        '<label class="mun-search"><span>Comparar com outro município</span>' +
        '<input id="cmp-in" list="munlist" placeholder="Digite um nome ou use Shift+clique no mapa" autocomplete="off"></label>';
    } else {
      const grp = ind(S.cur)?.grupo;
      const linhas = D.ind.filter(i => i.grupo === grp).map(i => {
        const va = get(i, S.sel), vb = get(i, S.cmp);
        const mx = (va != null && vb != null && va !== vb) ? (va > vb ? 'a' : 'b') : '';
        return `<tr><th>${escapeHTML(i.nome)}</th>` +
          `<td class="${mx === 'a' ? 'mx' : ''}">${formatarValor(i, va)}</td>` +
          `<td class="${mx === 'b' ? 'mx' : ''}">${formatarValor(i, vb)}</td></tr>`;
      }).join('');
      box.innerHTML =
        `<table class="cmp"><thead><tr><th></th>` +
        `<td><i class="dot a"></i>${escapeHTML(D.meta[S.sel].n)}</td>` +
        `<td><i class="dot b"></i>${escapeHTML(D.meta[S.cmp].n)}</td></tr></thead><tbody>${linhas}</tbody></table>` +
        '<button type="button" id="cmp-x" class="cmp-x">Remover comparação</button>';
    }

    (el.querySelector('p.desc') || el.querySelector('h3')).after(box);

    const inp = box.querySelector('#cmp-in');
    if (inp) inp.onchange = e => {
      const q = normalizarNome(e.target.value);
      const cod = Object.keys(D.meta).find(c => normalizarNome(D.meta[c].n) === q);
      if (cod && cod != S.sel) { S.cmp = cod; render(); }
    };
    const x = box.querySelector('#cmp-x');
    if (x) x.onclick = () => { S.cmp = null; render(); };
  }

  function card() {
    const el = $('#card');

    if (!el) return;

    if (!S.sel) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }

    const c = S.sel;
    const m = D.meta[c];

    if (!m) return;

    const I = ind(S.cur);

    const linha = i => {
      const v = get(i, c);
      let detalhe = '';

      if (v != null) {
        const valores = Object.keys(i.v)
          .map(k => get(i, k))
          .filter(x => x != null);
        const ano = i.anos ? `${anoDe(i)} · ` : '';

        const r = valores.filter(x => x > v).length + 1, n = valores.length;
        const pc = n > 1 ? Math.round((n - r) / (n - 1) * 100) : 100;
        detalhe = `<small>${ano}${r}º de ${n}</small><span class="pbar" title="Percentil ${pc}"><b style="width:${pc}%"></b></span>`;
      }

      return `<dt>${escapeHTML(i.nome)}</dt><dd>${formatarValor(i, v)} ${detalhe}</dd>`;
    };

    const grupoAtual = I?.grupo || 'Indicadores';
    let blocos = '';

    porGrupo(IND).forEach((lista, g) => {
      const aberto = g === grupoAtual || cardAbertos.has(g);

      blocos += `<details class="cg" data-g="${escapeHTML(g)}"${aberto ? ' open' : ''}>` +
        `<summary><span>${icone(g)}${escapeHTML(g)}</span><span class="n">${lista.length}</span></summary>` +
        `<dl>${lista.map(linha).join('')}</dl></details>`;
    });

    el.hidden = false;
    const chaveCard = S.sel + '|' + S.cur + '|' + S.cmp;
    el.classList.toggle('anima', !RM && chaveCard !== ultimaChaveCard);
    ultimaChaveCard = chaveCard;
    el.innerHTML = `
      <button type="button" class="x" id="card-x" aria-label="Fechar detalhes">×</button>
      <h3>${escapeHTML(m.n)}</h3>
      <p class="desc">Região imediata de ${escapeHTML(m.rm || '—')}, região intermediária de ${escapeHTML(m.ri || '—')}.</p>
      ${I?.anos ? '<svg id="sp" viewBox="0 0 320 90"></svg>' : ''}
      <svg id="bar" viewBox="0 0 340 150" style="margin-top:10px;width:100%"></svg>
      <p class="gh">Todos os indicadores deste município</p>
      <div class="cgs">${blocos}</div>
    `;

    blocoComparar(el);
    blocoResumo(el);
    $('#card-x').onclick = () => pick(S.sel);

    el.querySelectorAll('details.cg > summary').forEach(sm => {
      sm.addEventListener('click', () => {
        const d = sm.parentElement;
        if (d.open) cardAbertos.delete(d.dataset.g);
        else cardAbertos.add(d.dataset.g);
      });
    });

    if (I?.anos) {
      const sx = d3.scalePoint()
        .domain(I.anos)
        .range([12, 308]);

      const vs = I.anos.map((_, k) => I.v[c]?.[k] ?? null);

      const med = I.anos.map((_, k) =>
        d3.median(
          Object.values(I.v)
            .map(a => a[k])
            .filter(x => x != null && Number.isFinite(Number(x)))
        )
      );

      const values = vs.concat(med).filter(x => x != null);
      const ex = d3.extent(values);

      const sy = d3.scaleLinear()
        .domain(
          ex[0] === ex[1]
            ? [ex[0] - 1, ex[1] + 1]
            : ex
        )
        .range([74, 14]);

      const ln = arr => d3.line()
        .defined(x => x != null && Number.isFinite(Number(x)))
        .x((x, k) => sx(I.anos[k]))
        .y(x => sy(x))(arr);

      const k = I.anos.indexOf(S.year);
      const s = d3.select('#sp');

      s.append('path')
        .attr('d', ln(med))
        .attr('fill', 'none')
        .attr('stroke', 'var(--mut)')
        .attr('stroke-dasharray', '4 3');

      const linhaSp = s.append('path')
        .attr('class', 'sp-linha')
        .attr('d', ln(vs))
        .attr('fill', 'none')
        .attr('stroke', 'var(--hi)')
        .attr('stroke-width', 2.5);
      linhaSp.style('--len', linhaSp.node().getTotalLength());

      if (k >= 0 && vs[k] != null) {
        s.append('circle')
          .attr('cx', sx(S.year))
          .attr('cy', sy(vs[k]))
          .attr('r', 4.5)
          .attr('fill', 'var(--hi)');
      }

      s.append('text')
        .attr('x', 12)
        .attr('y', 88)
        .attr('font-size', 10)
        .attr('fill', 'var(--mut)')
        .text(
          `${I.anos[0]}–${I.anos.at(-1)} · linha cheia: município · tracejada: mediana do CE`
        );
    }

    renderCardBar(c, I);
  }

  function renderCardBar(selCod, I) {
    const sv = d3.select('#bar');
    if (sv.empty() || !I) return;

    const todos = feats
      .map(f => {
        const c = f.properties.cod;
        return {
          c,
          n: D.meta[c]?.n || c,
          v: get(I, c)
        };
      })
      .filter(d => d.v != null && !(I.contagem && d.v <= 0))
      .sort((a, b) => b.v - a.v);

    const posicao = d => todos.filter(x => x.v > d.v).length + 1;

    const data = todos.slice(0, 5).map(d => ({ ...d, pos: posicao(d) }));
    const nTop = data.length;

    if (!data.some(d => d.c === selCod)) {
      const sel = todos.find(d => d.c === selCod);
      if (sel) data.push({ ...sel, pos: posicao(sel) });
    }

    if (!data.length) return;

    const w = 340, h = 150;
    const m = { l: 124, r: 66, t: 20, b: 6 };

    const extent = d3.extent(data, d => d.v);
    const min = Math.min(0, extent[0]);
    const max = Math.max(0, extent[1]);

    const ax = d3.scaleLinear()
      .domain(min === max ? [min, max + 1] : [min, max])
      .range([m.l, w - m.r]);

    const ay = d3.scaleBand()
      .domain(data.map(d => d.c))
      .range([m.t, h - m.b])
      .padding(0.2);

    const rotulo = d => {
      const nome = d.n.length > 17 ? d.n.slice(0, 16) + '…' : d.n;
      return `${d.pos}º ${nome}`;
    };

    sv.append('g')
      .selectAll('rect')
      .data(data)
      .join('rect')
      .attr('class', 'bar-rect')
      .attr('x', d => Math.min(ax(0), ax(d.v)))
      .attr('y', d => ay(d.c))
      .attr('width', d => Math.abs(ax(d.v) - ax(0)))
      .attr('height', ay.bandwidth())
      .attr('fill', d =>
        d.c === selCod ? 'var(--hi)' : 'var(--mut)'
      )
      .attr('opacity', 0.85)
      .on('click', (e, d) => pick(d.c))
      .on('pointermove', (e, d) => {
        showTip(e, d.c);
        hover(d.c);
      })
      .on('pointerleave', () => {
        hide();
        hover(null);
      });

    sv.append('g')
      .selectAll('text')
      .data(data)
      .join('text')
      .attr('x', d => Math.max(ax(0), ax(d.v)) + 4)
      .attr('y', d => ay(d.c) + ay.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('font-size', 11)
      .attr('fill', 'var(--ink)')
      .text(d => formatarValor(I, d.v));

    sv.append('g')
      .attr('transform', `translate(${m.l},0)`)
      .call(
        d3.axisLeft(ay)
          .tickSize(0)
          .tickFormat(c => rotulo(data.find(d => d.c === c)))
      )
      .call(g => g.select('.domain').remove())
      .selectAll('text')
      .attr('font-size', 11)
      .attr('fill', 'var(--ink)');

    sv.append('text')
      .attr('x', 4)
      .attr('y', 11)
      .attr('font-size', 11)
      .attr('font-weight', 'bold')
      .attr('fill', 'var(--mut)')
      .text(`Top ${nTop} · ${abrev(I.nome, 38)}`);
  }

  function scatter() {
    const X = ind(S.x);
    const Y = ind(S.y);
    const CI = ind(S.cur);
    const s = d3.select('#sc').html('');
    const cap = $('#cap');

    if (!X || !Y || !CI) {
      if (cap) cap.textContent = 'Selecione indicadores numéricos para comparar.';
      return;
    }

    const sc = scale(CI);

    const ok = (I, v) =>
      v != null &&
      Number.isFinite(Number(v)) &&
      (!I.log || v > 0);

    const pts = feats.map(f => {
      const c = f.properties.cod;
      return {
        c,
        x: get(X, c),
        y: get(Y, c)
      };
    }).filter(p => ok(X, p.x) && ok(Y, p.y));

    if (!pts.length) {
      if (cap) cap.textContent = 'Não há municípios com dados suficientes para comparar.';
      return;
    }

    const narrow = matchMedia('(max-width: 600px)').matches;
    const chaveSc = `${S.x}|${S.y}|${anoDe(X)}|${anoDe(Y)}`;
    const animaSc = !RM && chaveSc !== ultimaChaveSc;
    if (chaveSc !== ultimaChaveSc) { brushSet = null; brushPx = null; }
    ultimaChaveSc = chaveSc;

    const w = narrow ? 360 : 640, h = narrow ? 370 : 400;
    const m = narrow ? { l: 46, r: 10, t: 10, b: 44 } : { l: 56, r: 14, t: 10, b: 44 };
    s.attr('viewBox', `0 0 ${w} ${h}`);

    const mk = I => I.log ? d3.scaleLog() : d3.scaleLinear();

    const dm = (I, key) => {
      const e = d3.extent(pts, p => p[key]);

      if (I.log) {
        if (e[0] === e[1]) return [e[0] / 1.1, e[1] * 1.1];
        return [e[0] * 0.9, e[1] * 1.1];
      }

      return e[0] === e[1]
        ? [e[0] - 1, e[1] + 1]
        : e;
    };

    const fx = v => cp.format(v);

    const ax = mk(X)
      .domain(dm(X, 'x'))
      .range([m.l, w - m.r]);

    const ay = mk(Y)
      .domain(dm(Y, 'y'))
      .range([h - m.b, m.t]);

    if (!X.log) ax.nice();
    if (!Y.log) ay.nice();

    s.append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(0,${h - m.b})`)
      .call(d3.axisBottom(ax).ticks(narrow ? 4 : 6).tickFormat(v => (X.log && ![1,2,5].includes(Math.round(v / 10 ** Math.floor(Math.log10(v))))) ? '' : fx(v)));

    s.append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${m.l},0)`)
      .call(d3.axisLeft(ay).ticks(narrow ? 5 : 6).tickFormat(v => (Y.log && ![1,2,5].includes(Math.round(v / 10 ** Math.floor(Math.log10(v))))) ? '' : fx(v)));

    s.append('text')
      .attr('x', (w + m.l) / 2)
      .attr('y', h - 6)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--mut)')
      .attr('font-size', 12)
      .text(abrev(X.nome + (X.anos ? ` (${anoDe(X)})` : '') + (X.log ? ' (escala log)' : ''), narrow ? 46 : 80));

    s.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(h - m.b + m.t) / 2)
      .attr('y', 14)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--mut)')
      .attr('font-size', 12)
      .text(abrev(Y.nome + (Y.anos ? ` (${anoDe(Y)})` : '') + (Y.log ? ' (escala log)' : ''), narrow ? 40 : 62));

    const tx = v => X.log ? Math.log(v) : v;
    const ty = v => Y.log ? Math.log(v) : v;

    let r = NaN;

    if (pts.length > 2 && X.id !== Y.id) {
      const xs = pts.map(p => tx(p.x));
      const ys = pts.map(p => ty(p.y));

      const mx = d3.mean(xs);
      const my = d3.mean(ys);

      const sxx = d3.sum(xs, x => (x - mx) ** 2);
      const syy = d3.sum(ys, y => (y - my) ** 2);
      const sxy = d3.sum(xs, (x, i) => (x - mx) * (ys[i] - my));

      if (sxx > 0 && syy > 0) {
        r = sxy / Math.sqrt(sxx * syy);

        const b = sxy / sxx;
        const x0 = d3.min(xs);
        const x1 = d3.max(xs);

        const bk = (v, I) => I.log ? Math.exp(v) : v;

        const lx1 = ax(bk(x0, X)), ly1 = ay(bk(my + b * (x0 - mx), Y));
        const lx2 = ax(bk(x1, X)), ly2 = ay(bk(my + b * (x1 - mx), Y));
        const reta = s.append('line')
          .attr('x1', lx1).attr('y1', ly1)
          .attr('x2', animaSc ? lx1 : lx2).attr('y2', animaSc ? ly1 : ly2)
          .attr('stroke', 'var(--ink)')
          .attr('stroke-opacity', 0.5)
          .attr('stroke-width', 1.4)
          .attr('stroke-dasharray', '5 4');
        if (animaSc) {
          reta.transition().delay(700).duration(800).ease(d3.easeCubicOut)
            .attr('x2', lx2).attr('y2', ly2);
        }
      }
    }

    const gb = s.append('g').attr('class', 'brush');
    const br = d3.brush()
      .extent([[m.l, m.t], [w - m.r, h - m.b]])
      .on('brush end', ev => {
        if (movendoBrush) return;
        if (!ev.selection) { brushPx = null; setBrush(null); return; }
        brushPx = ev.selection;
        const [[x0, y0], [x1, y1]] = ev.selection;
        setBrush(new Set(pts.filter(p => {
          const px = ax(p.x), py = ay(p.y);
          return px >= x0 && px <= x1 && py >= y0 && py <= y1;
        }).map(p => p.c)));
      });
    gb.call(br);
    if (brushPx) { movendoBrush = true; gb.call(br.move, brushPx); movendoBrush = false; }

    const pontosSc = s.selectAll('circle')
      .data(pts)
      .join('circle')
      .attr('cx', p => ax(p.x))
      .attr('cy', p => ay(p.y))
      .attr('r', animaSc ? 0 : 4)
      .attr('fill', p => {
        const v = get(CI, p.c);
        return v == null ? 'var(--mut)' : sc(v);
      })
      .attr('stroke', 'var(--ink)')
      .attr('opacity', 0.9)
      .on('pointermove', (e, p) => {
        showTip(e, p.c);
        tip.appendChild(document.createElement('br'));
        tip.appendChild(document.createTextNode(
          `${abrev(X.nome, 26)}: ${formatarValor(X, p.x)} · ${abrev(Y.nome, 26)}: ${formatarValor(Y, p.y)}`));
        hover(p.c);
      })
      .on('pointerleave', () => {
        hide();
        hover(null);
      })
      .on('click', (e, p) => pick(p.c));

    if (animaSc) {
      scAnimando = true;
      setTimeout(() => {
        scAnimando = false;
        d3.selectAll('#sc circle').attr('r', d => d.c == S.hov || d.c == S.sel ? 7 : 4);
      }, 1300);
      pontosSc.transition().delay((p, i) => i * 4).duration(450)
        .ease(d3.easeBackOut.overshoot(1.6)).attr('r', 4);
    }

    aplicarBrush();

    const f = Math.abs(r);
    const fw = f < 0.2 ? 'muito fraca'
      : f < 0.4 ? 'fraca'
      : f < 0.6 ? 'moderada'
      : f < 0.8 ? 'forte'
      : 'muito forte';

    if (cap) {
      cap.textContent =
        X.id === Y.id || !Number.isFinite(r)
          ? 'Escolha dois indicadores diferentes com dados variáveis para comparar.'
          : `Entre os ${pts.length} municípios com os dois dados, a correlação é ${r.toFixed(2).replace('.', ',')}: relação ${fw}${r < 0 ? ' e negativa' : ' e positiva'}. Cada ponto usa a cor do indicador do mapa. Correlação não prova causa.`;
    }
  }

  function abrev(texto, max) {
    return texto.length > max ? texto.slice(0, max - 1) + '…' : texto;
  }

  function quebrar(texto, max, linhas) {
    const palavras = String(texto).split(/\s+/);
    const out = [];
    let atual = '';

    palavras.forEach(p => {
      if (atual && (atual + ' ' + p).length > max) {
        out.push(atual);
        atual = p;
      } else {
        atual = atual ? atual + ' ' + p : p;
      }
    });

    if (atual) out.push(atual);

    if (out.length > linhas) {
      const resto = out.slice(linhas - 1).join(' ');
      return [...out.slice(0, linhas - 1), abrev(resto, max)];
    }

    return out.map(l => abrev(l, max));
  }

  const ROTULOS_CURTOS = {
    pib_pc: 'PIB per capita',
    pop: 'População',
    ideb_i: 'IDEB 1º–5º',
    ideb_f: 'IDEB 6º–9º',
    hospitais: 'Hospitais',
    delegacias: 'Delegacias'
  };

  function atrasosOnda() {
    if (!centros) centros = paths.data().map(d => pg.centroid(d));
    const alvo = paths.data().findIndex(d => d.properties.cod == (S.sel || '2304400'));
    const o = centros[alvo >= 0 ? alvo : 0];
    const ds = centros.map(c => Math.hypot(c[0] - o[0], c[1] - o[1]));
    const mx = d3.max(ds) || 1;
    return ds.map(x => x / mx * 600);
  }

  function textoResumo(c) {
    const I = ind(S.cur);
    if (!I) return '';
    const nome = D.meta[c].n;
    const vals = Object.keys(D.meta).map(k => get(I, k)).filter(x => x != null);
    const v = get(I, c);
    if (v == null) return `${nome} não tem dado em “${I.nome}”.`;
    const med = d3.median(vals), r = vals.filter(x => x > v).length + 1;
    const rel = v > med ? 'acima da' : v < med ? 'abaixo da' : 'igual à';
    let t = `${nome} ocupa a ${r}ª posição entre ${vals.length} municípios em “${I.nome}” (${formatarValor(I, v)}), ${rel} mediana do estado (${formatarValor(I, med)}).`;
    const s = I.anos && I.v[c];
    if (Array.isArray(s)) {
      const last = I.anos.indexOf(anoDe(I));
      let k0 = Math.max(0, last - 5);
      while (k0 < last && s[k0] == null) k0++;
      if (k0 < last && s[k0] != null && s[last] != null) {
        const col = k => Object.values(I.v).map(a => a && a[k]).filter(x => x != null);
        const r0 = col(k0).filter(x => x > s[k0]).length + 1;
        const r1 = col(last).filter(x => x > s[last]).length + 1;
        const d = s[last] - s[k0];
        const va = d === 0 ? 'ficou estável'
          : (d > 0 ? 'subiu' : 'caiu') + (I.fmt === 'pct'
            ? ` ${Math.abs(d).toFixed(1).replace('.', ',')} p.p.`
            : s[k0] ? ` ${Math.round(Math.abs(d / s[k0]) * 100)}%` : '');
        t += ` Desde ${I.anos[k0]}, o valor ${va} e a posição ${r1 < r0 ? 'melhorou' : r1 > r0 ? 'piorou' : 'não mudou'} (${r0}ª → ${r1}ª).`;
      }
    }
    return t;
  }

  function blocoResumo(el) {
    const c = S.sel;
    const box = document.createElement('div');
    box.className = 'resumo-box';
    const p = document.createElement('p');
    p.className = 'resumo';
    p.textContent = textoResumo(c);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill ficha-btn';
    b.innerHTML = '<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:16px;height:16px"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>Baixar ficha (PNG)';
    b.onclick = () => exportarFicha(c);
    box.append(p, b);
    (el.querySelector('p.desc') || el.querySelector('h3')).after(box);
  }

  function exportarFicha(c) {
    const I = ind(S.cur), nome = D.meta[c].n;
    if (!I) return;
    const root = getComputedStyle(document.documentElement);
    const cor = n => root.getPropertyValue(n).trim();
    const vb = $('#map').viewBox.baseVal, mh = 620, mw = mh * vb.width / vb.height;
    const sel = f => f.properties.cod == c;
    const caminho = f => `<path d="${pg(f)}" fill="${sel(f) ? cor('--hi') : cor('--ln')}" stroke="${sel(f) ? cor('--ink') : cor('--bg')}" stroke-width="${sel(f) ? 1.4 : 0.7}"/>`;
    const ord = [...feats.filter(f => !sel(f)), ...feats.filter(sel)];
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb.width} ${vb.height}" width="${mw}" height="${mh}">${ord.map(caminho).join('')}</svg>`;
    const img = new Image();
    img.onload = async () => {
      try { await document.fonts.ready; } catch (e) {}
      const W = 1080, H = 1350, R = 2;
      const cv = document.createElement('canvas');
      cv.width = W * R; cv.height = H * R;
      const g = cv.getContext('2d');
      g.scale(R, R);
      const ff = getComputedStyle(document.body).fontFamily;
      const quebra = (t, x, y, larg, lh) => {
        let l = '';
        String(t).split(' ').forEach(w => {
          if (l && g.measureText(l + w).width > larg) { g.fillText(l, x, y); y += lh; l = ''; }
          l += w + ' ';
        });
        g.fillText(l, x, y);
        return y + lh;
      };
      g.fillStyle = cor('--bg'); g.fillRect(0, 0, W, H);
      g.fillStyle = cor('--ac'); g.fillRect(0, 0, W, 14);
      g.fillStyle = cor('--ink'); g.font = `700 72px ${ff}`; g.fillText(nome, 60, 130);
      g.fillStyle = cor('--mut'); g.font = `400 24px ${ff}`;
      quebra($('#card p.desc')?.textContent || 'Município do Ceará', 60, 176, 900, 32);
      g.drawImage(img, W - mw - 60, 220, mw, mh);

      const vals = Object.keys(D.meta).map(k => get(I, k)).filter(x => x != null);
      const v = get(I, c);
      g.fillStyle = cor('--ink'); g.font = `700 30px ${ff}`;
      let y = quebra(I.nome, 60, 270, 400, 38);
      g.fillStyle = cor('--mut'); g.font = `400 22px ${ff}`;
      if (I.anos) g.fillText(`em ${anoDe(I)}`, 60, y - 6);
      const txt = v == null ? 'sem dado' : formatarValor(I, v);
      let fs = 96;
      g.font = `700 ${fs}px ${ff}`;
      while (g.measureText(txt).width > 400 && fs > 40) { fs -= 4; g.font = `700 ${fs}px ${ff}`; }
      g.fillStyle = cor('--ac'); g.fillText(txt, 60, y + 90);
      if (v != null) {
        g.fillStyle = cor('--ink'); g.font = `600 34px ${ff}`;
        g.fillText(`${vals.filter(x => x > v).length + 1}ª de ${vals.length}`, 60, y + 150);
        g.fillStyle = cor('--mut'); g.font = `400 24px ${ff}`;
        quebra(`mediana do estado: ${formatarValor(I, d3.median(vals))}`, 60, y + 190, 400, 32);
      }

      g.fillStyle = cor('--ink'); g.font = `400 28px ${ff}`;
      quebra(textoResumo(c), 60, 890, 960, 40);

      const s = I.anos && I.v[c];
      if (Array.isArray(s)) {
        const pts = s.map((q, k) => [k, q]).filter(q => q[1] != null);
        if (pts.length > 1) {
          const ex = d3.extent(pts, q => q[1]);
          const X = k => 60 + k / (s.length - 1) * 960;
          const Y = q => 1240 - ((q - ex[0]) / ((ex[1] - ex[0]) || 1)) * 130;
          g.strokeStyle = cor('--hi'); g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
          pts.forEach((q, i) => i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])));
          g.stroke();
          const u = pts[pts.length - 1];
          g.fillStyle = cor('--hi'); g.beginPath(); g.arc(X(u[0]), Y(u[1]), 9, 0, 7); g.fill();
          g.fillStyle = cor('--mut'); g.font = `400 22px ${ff}`;
          g.textAlign = 'left'; g.fillText(String(I.anos[0]), 60, 1272);
          g.textAlign = 'right'; g.fillText(String(I.anos[I.anos.length - 1]), 1020, 1272);
          g.textAlign = 'left';
        }
      }
      g.fillStyle = cor('--mut'); g.font = `400 20px ${ff}`;
      g.fillText('Ceará em dados · Fontes: IBGE, INEP e secretarias do Ceará', 60, 1318);
      cv.toBlob(bl => {
        const l = document.createElement('a');
        l.href = URL.createObjectURL(bl);
        l.download = `ficha-${normalizarNome(nome).replace(/\s+/g, '-')}.png`;
        l.click();
        setTimeout(() => URL.revokeObjectURL(l.href), 2000);
      });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }

  function movimentos() {
    const box = $('#mov-chart'), sa = $('#mov-a'), sb = $('#mov-b'), desc = $('#mov-desc');
    if (!box || !sa || !sb) return;
    const I = ind(S.cur);
    const lab = [sa, sb].map(x => x.parentElement);
    if (!I || !I.anos || I.anos.length < 2) {
      lab.forEach(l => { l.hidden = true; });
      desc.textContent = 'Escolha um indicador com série histórica (os que têm o botão de play) para ver quem subiu e quem caiu de posição.';
      box.innerHTML = ''; movInd = ''; movChave = '';
      return;
    }
    lab.forEach(l => { l.hidden = false; });
    if (movInd !== I.id) {
      const ops = I.anos.map((an, k) => `<option value="${k}">${an}</option>`).join('');
      sa.innerHTML = ops; sb.innerHTML = ops;
      sa.value = Math.max(0, I.anos.length - 6); sb.value = I.anos.length - 1;
      movInd = I.id; movChave = '';
    }
    const i0 = Math.min(+sa.value, +sb.value), i1 = Math.max(+sa.value, +sb.value);
    const chave = `${I.id}|${i0}|${i1}`;
    if (chave !== movChave) {
      movChave = chave;
      if (i0 === i1) {
        desc.textContent = '';
        box.innerHTML = '<p class="desc">Escolha dois anos diferentes.</p>';
      } else {
        const L = Object.keys(D.meta).map(c => {
          const ar = I.v[c];
          return ar && ar[i0] != null && ar[i1] != null ? { c, va: ar[i0], vb: ar[i1] } : null;
        }).filter(Boolean);
        const cA = L.map(l => l.va), cB = L.map(l => l.vb);
        L.forEach(l => {
          l.ra = cA.filter(x => x > l.va).length + 1;
          l.rb = cB.filter(x => x > l.vb).length + 1;
          l.d = l.ra - l.rb;
        });
        const sobe = L.filter(l => l.d > 0).sort((p, q) => q.d - p.d).slice(0, 8);
        const cai = L.filter(l => l.d < 0).sort((p, q) => p.d - q.d).slice(0, 8);
        const mx = d3.max([...sobe, ...cai], l => Math.abs(l.d)) || 1;
        const col = (tit, lista, cls) => `<div class="mov-col"><h3>${tit}</h3>${lista.map(l =>
          `<button type="button" class="mov-row ${cls}" data-c="${l.c}"><span class="mn">${escapeHTML(D.meta[l.c].n)}</span><span class="mb"><i style="width:${Math.abs(l.d) / mx * 100}%"></i></span><span class="mv">${l.d > 0 ? '+' : '−'}${Math.abs(l.d)} · ${l.ra}º → ${l.rb}º</span></button>`
        ).join('') || '<p class="desc">Nenhuma mudança.</p>'}</div>`;
        box.innerHTML = `<div class="mov-grid">${col('Mais subiram', sobe, 'mov-up')}${col('Mais caíram', cai, 'mov-down')}</div>`;
        desc.textContent = `${I.nome}: posição de ${L.length} municípios em ${I.anos[i0]} e em ${I.anos[i1]} (1º = maior valor). Os 8 que mais subiram e os 8 que mais caíram.`;
      }
    }
    box.querySelectorAll('.mov-row').forEach(b => b.classList.toggle('sel', b.dataset.c == S.sel));
  }

  function setBrush(set) {
    brushSet = set && set.size ? set : null;
    aplicarBrush();
  }

  function limparBrush() {
    brushSet = null; brushPx = null;
    scatter();
  }

  function aplicarBrush() {
    paths.classed('dim', d => !!brushSet && !brushSet.has(d.properties.cod));
    d3.selectAll('#sc circle').classed('fora', d => !!brushSet && d && !brushSet.has(d.c));
    const el = $('#brush-info');
    if (!el) return;
    if (!brushSet) { el.hidden = true; el.innerHTML = ''; return; }
    const nomes = [...brushSet].map(c => ({ c, n: D.meta[c].n })).sort((p, q) => p.n.localeCompare(q.n, 'pt'));
    el.hidden = false;
    el.innerHTML =
      `<div class="bi-top"><strong>${nomes.length} município${nomes.length > 1 ? 's' : ''} no recorte</strong>` +
      '<button type="button" id="brush-x" class="pill">Limpar recorte</button></div><div class="chips">' +
      nomes.slice(0, 24).map(x => `<button type="button" class="chip" data-c="${x.c}">${escapeHTML(x.n)}</button>`).join('') +
      (nomes.length > 24 ? `<span class="mais">+${nomes.length - 24}</span>` : '') + '</div>';
  }

  function mostrarInfo() {
    const I = ind(S.cur), dlg = $('#info-dlg');
    if (!I || !dlg) return;
    const vals = Object.keys(D.meta).map(k => get(I, k)).filter(x => x != null);
    const tipos = { brl: 'Valor em reais (R$)', pct: 'Porcentagem (%)', int: 'Número inteiro', d1: 'Número com 1 casa decimal', d2: 'Número com 2 casas decimais' };
    const linha = (t, v) => `<dt>${t}</dt><dd>${v}</dd>`;
    dlg.innerHTML =
      `<h3 id="info-t">${escapeHTML(I.nome)}</h3><p class="info-desc">${escapeHTML(I.desc || '')}</p><dl>` +
      linha('Tema', escapeHTML(I.grupo || '—')) +
      linha('Tipo de valor', (tipos[I.fmt] || escapeHTML(String(I.fmt))) + (I.contagem ? ' · contagem de unidades' : '')) +
      linha('Período', I.anos ? `${I.anos[0]}–${I.anos[I.anos.length - 1]} (${I.anos.length} edições)` : 'Dado único, sem série histórica') +
      linha('Cobertura', `${vals.length} de ${Object.keys(D.meta).length} municípios${I.anos ? ` em ${anoDe(I)}` : ''}`) +
      (vals.length ? linha('Menor · mediana · maior', `${formatarValor(I, d3.min(vals))} · ${formatarValor(I, d3.median(vals))} · ${formatarValor(I, d3.max(vals))}`) : '') +
      (I.fonte ? linha('Fonte', escapeHTML(I.fonte)) : '') +
      `</dl><p class="info-nota">Cores do mapa por quantis${I.log ? '; escala logarítmica no gráfico de dispersão' : ''}. Fontes gerais do painel: IBGE, INEP, SEDUC-CE, SEFAZ-CE, JUCEC, SESA-CE, SECULT-CE, SSPDS-CE e IPS Brasil.</p>` +
      '<button type="button" id="info-x" class="pill">Fechar</button>';
    dlg.showModal();
  }

  function escreverHash() {
    const I = ind(S.cur), p = new URLSearchParams();
    p.set('ind', S.cur);
    if (I && I.anos) p.set('ano', S.year);
    if (S.sel) p.set('mun', S.sel);
    if (S.cmp) p.set('cmp', S.cmp);
    p.set('x', S.x); p.set('y', S.y);
    hashAtual = p.toString();
    if (location.hash.slice(1) !== hashAtual) history.replaceState(history.state, '', '#' + hashAtual);
  }

  function lerHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (![...p].length) return;
    const i = p.get('ind'), x = p.get('x'), y = p.get('y');
    if (i && ind(i)) S.cur = i;
    if (x && ind(x)) S.x = x;
    if (y && ind(y)) S.y = y;
    const I = ind(S.cur), an = Number(p.get('ano'));
    if (I && I.anos && an) S.year = maisProximo(I.anos, an);
    const m = p.get('mun'), c = p.get('cmp');
    if (m && D.meta[m]) S.sel = m;
    if (c && D.meta[c] && c != S.sel) S.cmp = c;
  }

  function copiarLink() {
    const b = $('#link-btn'), url = location.href;
    const ok = () => {
      b.lastChild.textContent = 'Link copiado';
      setTimeout(() => { b.lastChild.textContent = 'Copiar link'; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, () => window.prompt('Copie o link:', url));
    else window.prompt('Copie o link:', url);
  }

  function renderKpis(I) {
    const el = $('#kpis');
    if (!el) return;
    const arr = Object.keys(D.meta)
      .map(c => [c, get(I, c)])
      .filter(x => x[1] != null)
      .sort((p, q) => q[1] - p[1]);
    if (!arr.length) { el.innerHTML = ''; return; }
    const nome = lado => {
      const alvo = lado[1], n = arr.filter(x => x[1] === alvo).length;
      return n > 1
        ? `<span class="kn">${n} municípios empatados</span>`
        : `<button type="button" class="kn" data-c="${lado[0]}">${escapeHTML(D.meta[lado[0]].n)}</button>`;
    };
    const card = (rot, val, sub) =>
      `<div class="kpi"><span class="kl">${rot}</span><strong class="kv">${val}</strong>${sub}</div>`;
    el.innerHTML =
      card('Maior valor', formatarValor(I, arr[0][1]), nome(arr[0])) +
      card('Mediana do estado', formatarValor(I, d3.median(arr, x => x[1])), '<span class="kn">184 municípios</span>'.replace('184', Object.keys(D.meta).length)) +
      card('Menor valor', formatarValor(I, arr[arr.length - 1][1]), nome(arr[arr.length - 1])) +
      card('Com dado', `${arr.length} de ${Object.keys(D.meta).length}`, '<span class="kn">municípios</span>');
  }

  let painelAberto = false;
  const mqMobile = matchMedia('(max-width: 900px)');

  function syncPainel() {
    const p = document.querySelector('.indicator-panel');
    if (!p) return;
    const barra = mqMobile.matches || !!S.sel;
    const compacto = barra && !painelAberto;
    p.classList.toggle('has-bar', barra);
    p.classList.toggle('compact', compacto);
    const t = $('#cur-toggle');
    if (t) {
      t.setAttribute('aria-expanded', String(!compacto));
      t.textContent = compacto ? 'Trocar' : 'Fechar';
    }
    const n = $('#cur-nome');
    if (n) n.textContent = ind(S.cur)?.nome || '';
  }

  function render() {
    const I = ind(S.cur);
    if (!I) return;

    const years = anosSlider();
    if (years.length && !years.includes(S.year)) S.year = maisProximo(years, S.year);

    const sc = scale(I);

    const na = getComputedStyle(document.documentElement).getPropertyValue('--na').trim();
    document.documentElement.style.setProperty('--ac', corTema(I.grupo));
    const corDe = d => {
      const v = get(I, d.properties.cod);
      return v == null ? na : sc(v);
    };

    if (!primeiroRender) {
      const onda = !RM && S.cur !== ultimoCur ? atrasosOnda() : null;
      paths.interrupt().transition().duration(RM ? 0 : 450)
        .delay((d, i) => onda ? onda[i] : 0)
        .attr('fill', corDe);
    } else {
      paths.attr('fill', corDe);
      if (!RM) {
        const ys = paths.data().map(d => pg.centroid(d)[1]);
        const [y0, y1] = d3.extent(ys);
        paths.style('animation-delay', (d, i) => ((ys[i] - y0) / ((y1 - y0) || 1) * 900) + 'ms');
        d3.select('#map').classed('entrada', true);
        setTimeout(() => {
          d3.select('#map').classed('entrada', false);
          paths.style('animation-delay', null);
        }, 1900);
      }
      primeiroRender = false;
      document.querySelector('.skel')?.remove();
    }

    ultimoCur = S.cur;
    renderKpis(I);

    if ($('#mt')) {
      $('#mt').textContent = I.nome + (I.anos ? ' em ' + anoDe(I) : '');
    }

    if ($('#md')) {
      $('#md').textContent =
        (I.desc || '') + (I.anos ? '' : ' Dado único, sem série histórica.');
    }

    legend(I);
    desenharPontos();

    if ($('#yr')) {
      $('#yr').hidden = !I.anos;
    }

    if ($('#rng')) {
      $('#rng').max = Math.max(0, years.length - 1);
      $('#rng').value = Math.max(0, years.indexOf(S.year));
    }

    if ($('#yl')) {
      $('#yl').textContent = S.year ?? '—';
    }

    document.querySelectorAll('.ind').forEach(b => {
      b.setAttribute('aria-pressed', b.dataset.id === S.cur);
    });

    scatter();
    movimentos();
    escreverHash();
    card();
    syncPainel();
    hl();
  }

  function quantitativos() {
    return IND.filter(i =>
      i.v &&
      Object.keys(i.v).some(c => get(i, c) != null)
    );
  }

  function porGrupo(lista) {
    const m = new Map();
    lista.forEach(i => {
      const g = i.grupo || 'Indicadores';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(i);
    });
    return m;
  }

  function filtrarLista(texto) {
    const q = normalizarCabecalho(texto);
    const atual = ind(S.cur)?.grupo || 'Indicadores';

    document.querySelectorAll('#list details.grp').forEach(d => {
      let visiveis = 0;

      d.querySelectorAll('.ind').forEach(b => {
        const i = ind(b.dataset.id);
        const bate = !q ||
          normalizarCabecalho(i?.nome).includes(q) ||
          normalizarCabecalho(i?.grupo).includes(q);
        b.hidden = !bate;
        if (bate) visiveis++;
      });

      d.hidden = visiveis === 0;
      d.open = q ? visiveis > 0 : (d.dataset.g === atual || gruposAbertos.has(d.dataset.g));
    });
  }

  function build() {
    const atual = ind(S.cur)?.grupo || 'Indicadores';
    let html = '';

    porGrupo(IND).forEach((lista, g) => {
      const aberto = g === atual || gruposAbertos.has(g);

      html += `<details class="grp" data-g="${escapeHTML(g)}"${aberto ? ' open' : ''}>` +
        `<summary><span>${icone(g)}${escapeHTML(g)}</span><span class="n">${lista.length}</span></summary>` +
        lista.map(i =>
          `<button class="ind" data-id="${escapeHTML(i.id)}">${escapeHTML(i.nome)}</button>`
        ).join('') +
        '</details>';
    });

    if ($('#list')) {
      $('#list').innerHTML = html;
    }

    document.querySelectorAll('#list details.grp > summary').forEach(sm => {
      sm.addEventListener('click', () => {
        const d = sm.parentElement;
        if (d.open) gruposAbertos.delete(d.dataset.g);
        else gruposAbertos.add(d.dataset.g);
      });
    });

    document.querySelectorAll('.ind').forEach(b => {
      b.onclick = () => {
        S.cur = b.dataset.id;
        painelAberto = false;
        render();
        if (mqMobile.matches) {
          $('#mt')?.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
        }
      };
    });

    if ($('#busca')) {
      $('#busca').oninput = e => filtrarLista(e.target.value);
      if ($('#busca').value) filtrarLista($('#busca').value);
    }

    const qs = quantitativos();

    ['sx', 'sy'].forEach(k => {
      const e = $('#' + k);
      if (!e) return;

      e.innerHTML = [...porGrupo(qs)].map(([g, lista]) =>
        `<optgroup label="${escapeHTML(g)}">` +
        lista.map(i =>
          `<option value="${escapeHTML(i.id)}">${escapeHTML(i.nome)}</option>`
        ).join('') +
        '</optgroup>'
      ).join('');

      const stateKey = k[1];

      if (!qs.some(i => i.id === S[stateKey])) {
        S[stateKey] = qs.find(i => i.id === (stateKey === 'x' ? 'pib_pc' : 'ideb_i'))?.id
          || qs[0]?.id
          || '';
      }

      e.value = S[stateKey];

      e.onchange = () => {
        S[stateKey] = e.value;
        render();
      };
    });
  }

  if ($('#rng')) {
    $('#rng').oninput = e => {
      const years = anosSlider();
      if (!years.length) return;

      S.year = years[Number(e.target.value)];
      cache = {};
      render();
    };
  }

  let tm = null;

  if ($('#play')) {
    $('#play').onclick = () => {
      if (tm) {
        clearInterval(tm);
        tm = null;
        $('#play').textContent = '▶';
        return;
      }

      if (!anosSlider().length) return;

      $('#play').textContent = '❚❚';

      tm = setInterval(() => {
        const years = anosSlider();
        if (!years.length) return;

        const k = (years.indexOf(S.year) + 1) % years.length;
        S.year = years[k];
        cache = {};
        render();
      }, 900);
    };
  }

  let addedCsvIds = [];

  function addCSV(txt, name) {
    const msg = $('#msg');

    const erro = mensagem => {
      if (msg) msg.textContent = mensagem;
    };

    if (!txt || !txt.trim()) {
      erro('O arquivo CSV está vazio.');
      return;
    }

    txt = txt.replace(/^\uFEFF/, '').trim();

    const detectarSeparador = texto => {
      const primeiraLinha = texto.split(/\r?\n/)[0] || '';
      const candidatos = [',', ';', '\t', '|'];

      let melhor = ',';
      let maiorQuantidade = 0;

      candidatos.forEach(separador => {
        const quantidade = primeiraLinha.split(separador).length;

        if (quantidade > maiorQuantidade) {
          maiorQuantidade = quantidade;
          melhor = separador;
        }
      });

      return melhor;
    };

    let rows = null;
    const separadorInicial = detectarSeparador(txt);
    const separadores = [
      separadorInicial,
      ...[',', ';', '\t', '|'].filter(s => s !== separadorInicial)
    ];

    for (const sep of separadores) {
      try {
        const tentativa = d3.dsvFormat(sep).parse(txt);

        if (
          tentativa.columns.length > 1 &&
          tentativa.length > 0 &&
          (!rows || tentativa.columns.length > rows.columns.length)
        ) {
          rows = tentativa;
        }
      } catch (_) {
      }
    }

    if (!rows || !rows.columns?.length) {
      erro('Não consegui interpretar o CSV. Verifique o cabeçalho e o separador.');
      return;
    }

    const colunas = rows.columns;

    const normalizarCabecalhoSeguro = valor =>
      String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const aliasesIBGE = new Set([
      'ibge', 'ibge7', 'codibge', 'codigoibge', 'codigoibge7',
      'codigodoibge', 'codigodemunicipio', 'codigodomunicipio',
      'codigomunicipio', 'codigomunicipioibge', 'idmunicipio',
      'idmunicipioibge', 'codmunicipio', 'cdmun', 'cdmun7',
      'codmun', 'codmun7', 'geocodigo', 'codigoibgedomunicipio',
      'codigomunicipioibge7', 'codigoibge7digitos'
    ]);

    const aliasesNome = new Set([
      'municipio', 'nomemunicipio', 'municipionome',
      'nomedomunicipio', 'nomedemunicipio', 'nmmun',
      'nmmunicipio', 'cidade', 'nomecidade', 'municipality',
      'city', 'nome'
    ]);

    const idc = colunas.find(c =>
      aliasesIBGE.has(normalizarCabecalhoSeguro(c))
    ) || colunas.find(c =>
      /^(cd|cod|codigo)(ibge|mun|municipio)(7)?$/.test(
        normalizarCabecalhoSeguro(c)
      )
    );

    const nomec = colunas.find(c =>
      aliasesNome.has(normalizarCabecalhoSeguro(c))
    );

    if (!idc && !nomec) {
      erro(
        'Não encontrei uma coluna de código IBGE ou nome do município. ' +
        'Colunas disponíveis: ' + colunas.join(', ')
      );
      return;
    }

    
    const codigosMeta = new Map();
    const nomesMeta = new Map();

    Object.keys(D.meta).forEach(cod => {
      codigosMeta.set(String(cod), cod);
      codigosMeta.set(String(cod).slice(0, 6), cod);
      nomesMeta.set(normalizarNome(D.meta[cod].n), cod);
    });

    const normalizarIBGE = valor => {
      if (valor == null) return null;

      let codigo = String(valor).trim();

      if (/^\d+\.0+$/.test(codigo)) {
        codigo = codigo.split('.')[0];
      }

      codigo = codigo.replace(/\s/g, '');

      if (!/^\d+$/.test(codigo) || codigo.length > 7) {
        return null;
      }

      return codigosMeta.get(codigo)
        ?? codigosMeta.get(codigo.padStart(7, '0'))
        ?? null;
    };

    const codigoDaLinha = linha => {
      if (idc) {
        const codigo = normalizarIBGE(linha[idc]);
        if (codigo) return codigo;
      }

      if (nomec) {
        return nomesMeta.get(normalizarNome(linha[nomec])) ?? null;
      }

      return null;
    };

  
    const converterCSVNumero = valor => {
      if (valor == null) return null;

      if (typeof valor === 'number') {
        return Number.isFinite(valor) ? valor : null;
      }

      let s = String(valor).trim();

      if (
        !s ||
        /^(?:-|--|—|n\/?a|na|n\.d\.|null|undefined|sem dado|sem dados)$/i.test(s)
      ) {
        return null;
      }

      const negativoParenteses = /^\(.*\)$/.test(s);

      s = s
        .replace(/[R$€£¥]/g, '')
        .replace(/%/g, '')
        .replace(/\s/g, '')
        .replace(/[\u00A0\u202F]/g, '')
        .replace(/[^\d.,+\-]/g, '');

      if (!s || !/\d/.test(s)) return null;

      const ultimaVirgula = s.lastIndexOf(',');
      const ultimoPonto = s.lastIndexOf('.');

      if (ultimaVirgula >= 0 && ultimoPonto >= 0) {
        if (ultimaVirgula > ultimoPonto) {
          s = s.replace(/\./g, '').replace(',', '.');
        } else {
          s = s.replace(/,/g, '');
        }
      } else if (ultimaVirgula >= 0) {
        const partes = s.split(',');

        if (partes.length === 2) {
          s = partes[0].replace(/\./g, '') + '.' + partes[1];
        } else {
          const decimal = partes.pop();
          const inteiro = partes.join('');

          s = decimal.length <= 2
            ? inteiro + '.' + decimal
            : inteiro + decimal;
        }
      } else if (ultimoPonto >= 0) {
        const partes = s.split('.');

        if (partes.length > 2) {
          const decimal = partes.pop();
          const inteiro = partes.join('');

          s = decimal.length <= 2
            ? inteiro + '.' + decimal
            : inteiro + decimal;
        } else if (
          partes.length === 2 &&
          partes[1].length === 3 &&
          partes[0].length >= 1 &&
          partes[0].length <= 3 &&
          !/^0/.test(partes[0])
        ) {
          s = partes.join('');
        }
      }

      let numero = Number(s);

      if (!Number.isFinite(numero)) return null;

      if (negativoParenteses) numero = -Math.abs(numero);

      return numero;
    };

    const colunasIgnoradas = new Set([idc, nomec].filter(Boolean));

    const metadados = new Set([
      'ano', 'anos', 'uf', 'estado', 'regiao',
      'latitude', 'longitude', 'lat', 'lon', 'long',
      'nome', 'fonte', 'id', 'identificador',
      'geocodigo', 'geocodigoibge', 'codigouf',
      'codigoestado', 'codigoregiao', 'codigoibge',
      'codigomunicipio', 'idmunicipio', 'codmun',
      'cdmun', 'ibge', 'ibge7'
    ]);

    colunas.forEach(c => {
      if (metadados.has(normalizarCabecalhoSeguro(c))) {
        colunasIgnoradas.add(c);
      }
    });

    const valoresPorLinha = rows.map(linha => ({
      codigo: codigoDaLinha(linha),
      linha
    }));

    const municipiosCorrespondidos = new Set(
      valoresPorLinha
        .map(item => item.codigo)
        .filter(Boolean)
    );

    if (!municipiosCorrespondidos.size) {
      erro(
        idc
          ? 'Nenhum código IBGE corresponde aos municípios do Ceará. ' +
            'Confira os códigos e se possuem 7 dígitos.'
          : 'Nenhum nome de município corresponde aos dados do Ceará.'
      );
      return;
    }

    const minimo = Math.min(
      21,
      Math.max(1, Math.ceil(municipiosCorrespondidos.size * 0.1))
    );

    const detectarFormatoCSV = (coluna, valoresOriginais) => {
      const nome = normalizarCabecalhoSeguro(coluna);
      const amostras = valoresOriginais.filter(
        v => v != null && String(v).trim() !== ''
      );

      if (
        /(percent|percentual|porcent|taxa|proporcao|indicepercent|participacao|cobertura)/.test(nome) ||
        amostras.some(v => String(v).includes('%'))
      ) {
        return 'pct';
      }

      if (
        /(renda|salario|pib|valor|custo|preco|receita|despesa|reais|brl|monetario|monetaria)/.test(nome) ||
        amostras.some(v => /R\$|€|£/.test(String(v)))
      ) {
        return 'brl';
      }

      const numeros = amostras
        .map(converterCSVNumero)
        .filter(v => v != null);

      if (numeros.length && numeros.every(Number.isInteger)) {
        return 'int';
      }

      if (numeros.length) {
        const possuiDuasOuMaisCasas = amostras.some(v => {
          const s = String(v).trim().replace(/[^\d.,]/g, '');
          const separador = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
          return separador >= 0 && s.length - separador - 1 >= 2;
        });

        return possuiDuasOuMaisCasas ? 'd2' : 'd1';
      }

      return 'auto';
    };

    const novosIndicadores = [];

    colunas
      .filter(c => !colunasIgnoradas.has(c))
      .forEach(c => {
        const valores = {};
        const codigosComValor = new Set();
        const amostras = [];

        valoresPorLinha.forEach(({ codigo, linha }) => {
          const original = linha[c];

          if (original != null && String(original).trim() !== '') {
            amostras.push(original);
          }

          if (!codigo) return;

          const valor = converterCSVNumero(original);

          if (valor != null) {
            valores[codigo] = valor;
            codigosComValor.add(codigo);
          }
        });

        if (codigosComValor.size >= minimo) {
          const id =
            `csv_${Date.now()}_${novosIndicadores.length}_` +
            Math.random().toString(36).slice(2, 7);

          novosIndicadores.push({
            id,
            nome: c,
            grupo: 'Dados adicionados',
            desc: `Coluna "${c}" do arquivo ${name}.`,
            fmt: detectarFormatoCSV(c, amostras),
            log: false,
            anos: null,
            v: valores
          });
        }
      });

    if (!novosIndicadores.length) {
      const candidatas = colunas.filter(c => !colunasIgnoradas.has(c));

      erro(
        `Foram reconhecidos ${municipiosCorrespondidos.size} município(s), ` +
        'mas não encontrei colunas numéricas com dados suficientes. ' +
        'Colunas analisadas: ' + candidatas.join(', ') + '.'
      );
      return;
    }

    IND.push(...novosIndicadores);
    addedCsvIds.push(...novosIndicadores.map(i => i.id));

    S.cur = novosIndicadores[0].id;

    cache = {};

    build();
    render();
    updateCsvControls();

    erro(
      `${novosIndicadores.length} indicador(es) importado(s) de "${name}". ` +
      `${municipiosCorrespondidos.size} município(s) reconhecido(s).`
    );
  }

  function removeAddedCSVs() {
    if (!addedCsvIds.length) return;

    for (let i = IND.length - 1; i >= 0; i--) {
      if (addedCsvIds.includes(IND[i].id)) {
        IND.splice(i, 1);
      }
    }

    addedCsvIds = [];
    cache = {};

    if (!ind(S.cur)) S.cur = 'pib_pc';
    if (!ind(S.x)) S.x = 'pib_pc';
    if (!ind(S.y)) S.y = 'ideb_i';

    build();
    render();
    updateCsvControls();

    if ($('#msg')) {
      $('#msg').textContent = 'Dados adicionados removidos.';
    }
  }

  function updateCsvControls() {
    let button = $('#remove-csv');

    if (addedCsvIds.length && !button && $('#add')) {
      button = document.createElement('button');
      button.id = 'remove-csv';
      button.textContent = 'Excluir CSVs adicionados';
      button.className = $('#add').className;
      button.style.marginLeft = '8px';
      button.style.background = 'var(--err, #dc2626)';
      button.style.color = '#fff';
      button.onclick = removeAddedCSVs;

      $('#add').parentNode.insertBefore(button, $('#add').nextSibling);
    } else if (!addedCsvIds.length && button) {
      button.remove();
    }
  }

  const rd = file => {
    if (!file) return;

    file.text()
      .then(text => addCSV(text, file.name))
      .catch(() => {
        if ($('#msg')) {
          $('#msg').textContent = 'Não foi possível ler o arquivo selecionado.';
        }
      });
  };

  if ($('#add') && $('#file')) {
    $('#add').onclick = () => $('#file').click();

    $('#file').onchange = e => {
      rd(e.target.files[0]);
      e.target.value = '';
    };
  }

  addEventListener('dragover', e => {
    e.preventDefault();
    document.body.classList.add('drop');
  });

  addEventListener('dragleave', () => {
    document.body.classList.remove('drop');
  });

  addEventListener('drop', e => {
    e.preventDefault();
    document.body.classList.remove('drop');

    if (e.dataTransfer.files.length) {
      rd(e.dataTransfer.files[0]);
    }
  });

  const reth = () => {
    cache = {};
    render();
  };

  matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', reth);

  new MutationObserver(reth).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });

  function exportarPNG() {
    const I = ind(S.cur);
    const svg = $('#map');
    if (!I || !svg) return;
    const root = getComputedStyle(document.documentElement);
    const cor = n => root.getPropertyValue(n).trim();
    // exporta sempre o mapa inteiro, mesmo que a tela esteja ampliada
    const clone = (() => {
      const tz = camadaZoom.attr('transform'), kz = map.style('--k');
      camadaZoom.attr('transform', null); map.style('--k', 1);
      try {
        const clone = svg.cloneNode(true);
        const o = svg.querySelectorAll('*'), d = clone.querySelectorAll('*');
        o.forEach((el, i) => {
          const cs = getComputedStyle(el);
          ['fill', 'stroke', 'stroke-width', 'opacity', 'font-size', 'font-weight', 'text-anchor', 'paint-order']
            .forEach(k => d[i].style.setProperty(k, cs.getPropertyValue(k)));
          d[i].removeAttribute('class');
        });
        return clone;
      } finally {
        camadaZoom.attr('transform', tz); map.style('--k', kz);
      }
    })();
    const W = 1200, H = 1320, R = 2, mh = 900, mw = mh * 600 / 680;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', mw);
    clone.setAttribute('height', mh);
    const img = new Image();
    img.onload = async () => {
      try { await document.fonts.ready; } catch (e) {}
      const cv = document.createElement('canvas');
      cv.width = W * R; cv.height = H * R;
      const g = cv.getContext('2d');
      g.scale(R, R);
      const ff = getComputedStyle(document.body).fontFamily;
      g.fillStyle = cor('--bg') || '#fff';
      g.fillRect(0, 0, W, H);
      g.fillStyle = cor('--ink');
      g.font = `700 38px ${ff}`;
      g.fillText($('#mt').textContent, 48, 76);
      g.fillStyle = cor('--mut');
      g.font = `400 18px ${ff}`;
      let linha = '', y = 112;
      ($('#md').textContent || '').split(' ').forEach(p => {
        if (g.measureText(linha + p).width > W - 96 && y < 140) { g.fillText(linha, 48, y); y += 26; linha = ''; }
        linha += p + ' ';
      });
      g.fillText(linha.slice(0, 150), 48, y);
      g.drawImage(img, (W - mw) / 2, 180, mw, mh);
      let x = 48, ly = 180 + mh + 40;
      document.querySelectorAll('#leg > span').forEach(s => {
        const chip = s.querySelector('i');
        g.font = `400 15px ${ff}`;
        const t = s.textContent, w = g.measureText(t).width + 40;
        if (x + w > W - 48) { x = 48; ly += 30; }
        g.fillStyle = chip ? getComputedStyle(chip).backgroundColor : '#999';
        g.fillRect(x, ly - 11, 22, 12);
        g.fillStyle = cor('--ink');
        g.fillText(t, x + 30, ly);
        x += w + 12;
      });
      g.fillStyle = cor('--mut');
      g.font = `400 14px ${ff}`;
      g.fillText('Ceará em dados · Fontes: IBGE, INEP e secretarias do Ceará', 48, H - 28);
      cv.toBlob(b => {
        const l = document.createElement('a');
        l.href = URL.createObjectURL(b);
        l.download = `ceara-${I.id}${I.anos ? '-' + anoDe(I) : ''}.png`;
        l.click();
        setTimeout(() => URL.revokeObjectURL(l.href), 2000);
      });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  }
  if ($('#png-btn')) $('#png-btn').addEventListener('click', exportarPNG);

  const temaBtn = $('#tema-btn');
  const bi = p => `<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:16px;height:16px">${p}</svg>`;
  const ICO_SOL = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const ICO_LUA = '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>';
  const rotuloTema = () => {
    if (temaBtn) temaBtn.innerHTML = dark() ? bi(ICO_SOL) + 'Tema claro' : bi(ICO_LUA) + 'Tema escuro';
  };

  if ($('#stats')) {
    const n = Object.keys(D.meta).length, k = D.ind.length, t = new Set(D.ind.map(i => i.grupo)).size;
    $('#stats').innerHTML = [[n, 'municípios'], [k, 'indicadores'], [t, 'temas']]
      .map(([v, r]) => `<div><strong>${v}</strong><span>${r}</span></div>`).join('');
  }
  rotuloTema();
  if (temaBtn) temaBtn.addEventListener('click', () => {
    const t = dark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('ced-tema', t); } catch (err) {}
    rotuloTema();
  });

  const dl = document.createElement('datalist');
  dl.id = 'munlist';
  dl.innerHTML = Object.values(D.meta).map(m => `<option value="${escapeHTML(m.n)}">`).join('');
  document.body.appendChild(dl);

  if ($('#mun')) {
    $('#mun').onchange = e => {
      const q = normalizarNome(e.target.value);
      const cod = Object.keys(D.meta).find(c => normalizarNome(D.meta[c].n) === q);
      if (cod) { S.sel = cod; render(); e.target.blur(); }
    };
  }

  if ($('#kpis')) {
    $('#kpis').addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (b) pick(b.dataset.c);
    });
  }

  (function abertura() {
    const root = document.documentElement, box = $('#intro');
    if (!box) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { box.remove(); return; }

    let aberto = root.classList.contains('intro-on');
    let tSai = 0, tFoco = 0;

    // Histórico: entrada {ced: 0} = abertura; entrada {ced: 1} = painel.
    // Assim o botão "voltar" do navegador leva do painel de volta à abertura.
    try {
      if (!history.state || history.state.ced == null) {
        history.replaceState({ ced: 0 }, '', location.href);
        if (!aberto) history.pushState({ ced: 1 }, '', location.href);
      }
    } catch (err) {}

    const contorno = document.querySelector('#map path.sombra');
    const p = $('#intro-map .im-borda');
    if (contorno && p) {
      p.setAttribute('d', contorno.getAttribute('d'));
      try { p.style.setProperty('--len', Math.ceil(p.getTotalLength())); } catch (err) {}
    }

    const gm = $('#intro-map .im-muns');
    const ms = [...document.querySelectorAll('#map path')].filter(x => !x.classList.contains('sombra'));
    function copiarCores(tent = 0) {
      if (!gm) return;
      const qs = gm.querySelectorAll('path');
      let falta = false;
      ms.forEach((x, i) => {
        const f = x.getAttribute('fill');
        if (f && qs[i]) qs[i].setAttribute('fill', f); else falta = true;
      });
      if (falta && tent < 20) setTimeout(() => copiarCores(tent + 1), 50);
    }
    if (gm) {
      const cy = ms.map(x => { const b = x.getBBox(); return b.y + b.height / 2; });
      const [a, z] = d3.extent(cy);
      ms.forEach((x, i) => {
        const q = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        q.setAttribute('d', x.getAttribute('d'));
        q.style.setProperty('--d', (0.9 + (cy[i] - a) / ((z - a) || 1) * 1.2) + 's');
        gm.appendChild(q);
      });
      copiarCores();
    }

    const alvo = [
      [Object.keys(D.meta).length, 'municípios'],
      [D.ind.length, 'indicadores'],
      [new Set(D.ind.map(i => i.grupo)).size, 'temas']
    ];
    $('#intro-n').innerHTML = alvo.map(([v, r]) => `<div><strong data-v="${v}">0</strong><span>${r}</span></div>`).join('');

    function contar() {
      const t0 = performance.now(), DUR = 1500;
      (function conta(t) {
        const k = Math.min(1, (t - t0) / DUR), e = 1 - Math.pow(1 - k, 3);
        box.querySelectorAll('strong').forEach(s => { s.textContent = Math.round(s.dataset.v * e); });
        if (k < 1 && aberto) requestAnimationFrame(conta);
      })(t0);
    }
    contar();

    const ir = $('#intro-go');
    function focar() {
      clearTimeout(tFoco);
      tFoco = setTimeout(() => { if (aberto) ir.focus({ preventScroll: true }); }, 1200);
    }

    function fechar(empilhar = true) {
      if (!aberto) return;
      aberto = false;
      try { sessionStorage.setItem('ced-intro', '1'); } catch (err) {}
      try {
        if (empilhar && (!history.state || history.state.ced !== 1)) history.pushState({ ced: 1 }, '', location.href);
      } catch (err) {}
      box.classList.add('saindo');
      tSai = setTimeout(() => {
        root.classList.remove('intro-on');
        const ps = [...document.querySelectorAll('#map path')].filter(x => !x.classList.contains('sombra'));
        const ys = ps.map(x => { const b = x.getBBox(); return b.y + b.height / 2; });
        const [y0, y1] = d3.extent(ys);
        ps.forEach((x, i) => { x.style.animationDelay = ((ys[i] - y0) / ((y1 - y0) || 1) * 700) + 'ms'; });
        d3.select('#map').classed('entrada', true);
        setTimeout(() => {
          d3.select('#map').classed('entrada', false);
          ps.forEach(x => { x.style.animationDelay = null; });
        }, 1600);
      }, 500);
    }

    function abrir() {
      if (aberto) return;
      aberto = true;
      clearTimeout(tSai);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      box.classList.remove('saindo');
      root.classList.add('intro-on');
      copiarCores();
      contar();
      focar();
    }

    ir.addEventListener('click', () => fechar());
    addEventListener('keydown', e => { if (e.key === 'Enter' && aberto) fechar(); });

    // Botão voltar/avançar do navegador
    addEventListener('popstate', e => {
      const c = e.state && e.state.ced;
      if (c === 0) {
        // mantém o painel como estava: não deixa a URL antiga reescrever os filtros
        try {
          if (hashAtual && location.hash.slice(1) !== hashAtual) history.replaceState(history.state, '', '#' + hashAtual);
        } catch (err) {}
        abrir();
      } else if (c === 1) {
        fechar(false);
      }
    });

    focar();
  })();

  const TOUR = [
    ['.side', 'Escolha um indicador aqui. Cada grupo (educação, saúde, economia…) tem a sua cor no mapa.'],
    ['#map', 'Clique num município para abrir o painel dele. Com um selecionado, Shift+clique em outro para comparar os dois.'],
    ['#kpis', 'Aqui ficam os destaques do indicador. Os que têm série histórica ganham um controle de anos, com botão de play.']
  ];
  let ti = -1;
  const tourBox = document.createElement('div');
  tourBox.id = 'tour';
  tourBox.setAttribute('role', 'dialog');
  tourBox.setAttribute('aria-label', 'Como usar');
  tourBox.hidden = true;
  document.body.appendChild(tourBox);

  function tourShow(n) {
    document.querySelectorAll('.tour-alvo').forEach(x => x.classList.remove('tour-alvo'));
    if (n >= TOUR.length) {
      tourBox.hidden = true; ti = -1;
      try { localStorage.setItem('ced-tour', '1'); } catch (err) {}
      return;
    }
    ti = n;
    const alvo = document.querySelector(TOUR[n][0]);
    if (alvo) {
      alvo.classList.add('tour-alvo');
      alvo.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' });
    }
    tourBox.hidden = false;
    tourBox.innerHTML =
      `<p>${TOUR[n][1]}</p><div><small>${n + 1} de ${TOUR.length}</small>` +
      `<button type="button" class="sk">Pular</button>` +
      `<button type="button" class="nx">${n === TOUR.length - 1 ? 'Concluir' : 'Próximo'}</button></div>`;
    tourBox.querySelector('.sk').onclick = () => tourShow(99);
    tourBox.querySelector('.nx').onclick = () => tourShow(n + 1);
  }

  if ($('#cur-toggle')) $('#cur-toggle').addEventListener('click', () => {
    painelAberto = !painelAberto;
    syncPainel();
  });
  mqMobile.addEventListener('change', syncPainel);
  matchMedia('(max-width: 600px)').addEventListener('change', () => scatter());

  if ($('#tour-btn')) $('#tour-btn').addEventListener('click', () => {
    $('#tour-btn').classList.remove('pulse');
    try { localStorage.setItem('ced-tour', '1'); } catch (err) {}
    tourShow(0);
  });
  let tourVisto = false;
  try { tourVisto = localStorage.getItem('ced-tour') === '1'; } catch (err) {}
  if (!tourVisto && $('#tour-btn')) $('#tour-btn').classList.add('pulse');

  if ($('#info-btn')) $('#info-btn').addEventListener('click', mostrarInfo);
  if ($('#link-btn')) $('#link-btn').addEventListener('click', copiarLink);
  const dlgInfo = $('#info-dlg');
  if (dlgInfo) dlgInfo.addEventListener('click', e => {
    if (e.target === dlgInfo || e.target.closest('#info-x')) dlgInfo.close();
  });
  if ($('#brush-info')) $('#brush-info').addEventListener('click', e => {
    const b = e.target.closest('[data-c]');
    if (b) { pick(b.dataset.c); return; }
    if (e.target.closest('#brush-x')) limparBrush();
  });
  addEventListener('hashchange', () => {
    if (location.hash.slice(1) !== hashAtual) { lerHash(); render(); }
  });

  if ($('#mov-chart')) {
    $('#mov-chart').addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (b) pick(b.dataset.c);
    });
    ['#mov-a', '#mov-b'].forEach(q => $(q).addEventListener('change', movimentos));
  }

  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (ti >= 0) { tourShow(99); return; }
    if (S.sel) { S.sel = null; S.cmp = null; render(); }
  });

  lerHash();
  build();
  render();
  updateCsvControls();
}