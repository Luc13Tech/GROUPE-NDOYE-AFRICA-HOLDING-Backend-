/* Administration — Groupe Ndoye Africa Holding.
 * Application sans dépendance externe, servie par l'API (même origine) :
 * aucune donnée n'est insérée en HTML brut (textContent uniquement), jeton CSRF gardé en mémoire. */
(() => {
  'use strict';

  // ───────── Outils ─────────
  const LANGS = [
    ['fr', 'Français'],
    ['en', 'English'],
    ['es', 'Español'],
    ['de', 'Deutsch'],
    ['zh', '中文'],
  ];
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const state = { csrf: '', email: '', siteOrigin: 'https://groupendoyeafrica.com', contact: {} };

  /** Crée un élément : h('div', { class: 'x', onclick: fn }, 'texte', enfant…). */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat(Infinity)) {
      if (c === undefined || c === null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
  const fmtDate = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '');

  function toast(message, error = false) {
    const el = h('div', { class: error ? 'error' : '' }, message);
    $toast.append(el);
    setTimeout(() => el.remove(), error ? 7000 : 3500);
  }

  /** Aperçu d'image : chemins /Images/… servis par le site public. */
  const imgSrc = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? state.siteOrigin + v : v || '');
  const safeImgSrc = (v) => {
    const s = imgSrc(v);
    return /^https:\/\//.test(s) || s.startsWith('data:') ? s : '';
  };
  // Image tirée de la vidéo Cloudinary (1re seconde), utilisée quand aucune miniature n'est fournie.
  const posterOf = (url) => (typeof url === 'string' && /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url)
    ? url.replace('/video/upload/', '/video/upload/so_1,w_640,c_limit,q_auto/').replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg') : '');
  const fmtDuration = (sec) => {
    const s = Math.max(0, Math.round(Number(sec) || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  };

  // ───────── API ─────────
  async function api(path, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-CSRF-Token'] = state.csrf;
    const res = await fetch(path, { method, headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith('/api/auth/login')) {
      state.csrf = '';
      showLogin('Votre session a expiré. Reconnectez-vous.');
      throw new Error('Session expirée.');
    }
    if (!res.ok) {
      const details = Array.isArray(data.details) ? ` — ${data.details.map((d) => (d.path ? `${d.path} : ${d.message}` : d.message || d)).join(' ; ')}` : '';
      throw new Error((data.error || `Erreur ${res.status}`) + details);
    }
    return data;
  }

  async function guarded(btn, fn) {
    if (btn) btn.disabled = true;
    try {
      return await fn();
    } catch (err) {
      if (err.message !== 'Session expirée.') toast(err.message, true);
      return undefined;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ───────── Description des rubriques ─────────
  const ICONS = ['building', 'layers', 'chart', 'road', 'leaf', 'zap', 'star', 'globe', 'home', 'heart'];
  const CATEGORIES = ['Immobilier', 'Infrastructure', 'Agriculture', 'Énergie', 'Autre'];
  const GALLERY = [
    ['company', 'L’entreprise'],
    ['projects', 'Projets'],
    ['events', 'Événements'],
    ['other', 'Autres'],
    ['overview', 'Vue générale'],
    ['exterior', 'Extérieur'],
    ['interior', 'Intérieur'],
    ['plans', 'Plans 3D'],
    ['buildings', 'Immeubles'],
    ['amenities', 'Commodités'],
  ];
  const ASSISTANT_CATEGORIES = [
    ['conversation', 'Conversation (bonjour, merci…)'],
    ['groupe', 'Le groupe'],
    ['plateforme', 'La plateforme'],
    ['residence', 'Résidence Moderne'],
    ['services', 'Services'],
    ['investissement', 'Investissement et collaboration'],
    ['contact', 'Contact'],
    ['immobilier', 'Immobilier (général)'],
  ];

  const COLLECTIONS = {
    services: {
      label: 'Services',
      title: (d) => d.fr?.title,
      fields: [
        { key: 'icon', label: 'Icône', type: 'select', options: ICONS },
        { key: '*', label: 'Textes', type: 'langBlock', keys: [['title', 'Titre'], ['desc', 'Description', true]], required: 'title' },
      ],
    },
    villas: {
      label: 'Villas',
      title: (d) => d.fr?.name,
      thumb: (d) => d.img,
      fields: [
        { key: 'code', label: 'Code (ex. f3, f4-duplex) — identifiant utilisé par le site', type: 'text', required: true },
        { key: 'color', label: 'Couleur', type: 'color' },
        { key: 'surface', label: 'Surface du terrain', type: 'text' },
        { key: 'bati', label: 'Surface bâtie', type: 'text' },
        { key: 'img', label: 'Image principale', type: 'image', folder: 'villas', publicId: 'imgPublicId' },
        { key: 'planImg', label: 'Plan', type: 'image', folder: 'villas', publicId: 'planImgPublicId' },
        { key: '*', label: 'Nom et standing', type: 'langBlock', keys: [['name', 'Nom'], ['standing', 'Standing']], required: 'name' },
        { key: 'rooms', label: 'Pièces', type: 'rooms' },
        { key: 'features', label: 'Points forts (un par ligne)', type: 'features' },
      ],
    },
    partners: {
      label: 'Partenaires',
      title: (d) => (d.kind === 'africa' ? `${d.name} (Afrique)` : `${d.code || ''} — ${d.fr?.country || ''}`),
      fields: [
        { key: 'kind', label: 'Type', type: 'select', options: [['world', 'Partenaire mondial'], ['africa', 'Pays africain partenaire']] },
        { key: 'name', label: 'Nom du pays (pays africain)', type: 'text', when: (d) => d.kind === 'africa' },
        { key: 'code', label: 'Code pays à 2 lettres (ex. TR)', type: 'text', when: (d) => d.kind !== 'africa' },
        { key: '*', label: 'Pays et domaine', type: 'langBlock', keys: [['country', 'Pays'], ['focus', 'Domaine', true]], when: (d) => d.kind !== 'africa' },
      ],
      defaults: { kind: 'world' },
    },
    companies: {
      label: 'Entreprises',
      title: (d) => d.name,
      thumb: (d) => d.logo,
      fields: [
        { key: 'name', label: 'Nom', type: 'text', required: true },
        { key: 'logo', label: 'Logo', type: 'image', folder: 'companies', publicId: 'logoPublicId' },
        { key: 'sector', label: 'Secteur', type: 'langMap', required: true },
        { key: 'desc', label: 'Description', type: 'langMap', multiline: true, required: true },
        { key: 'website', label: 'Site web (https://…)', type: 'text' },
        { key: 'country', label: 'Pays', type: 'text' },
      ],
    },
    projects: {
      label: 'Projets',
      title: (d) => d.title?.fr,
      thumb: (d) => d.img,
      fields: [
        { key: 'category', label: 'Catégorie', type: 'select', options: CATEGORIES },
        { key: 'img', label: 'Image', type: 'image', folder: 'projects', publicId: 'imgPublicId' },
        { key: 'title', label: 'Titre', type: 'langMap', required: true },
        { key: 'desc', label: 'Description', type: 'langMap', multiline: true, required: true },
        { key: 'waMsg', label: 'Message WhatsApp', type: 'langMap', multiline: true },
      ],
    },
    gallery: {
      label: 'Galerie',
      title: (d) => d.fr,
      thumb: (d) => d.src,
      fields: [
        { key: 'cat', label: 'Catégorie', type: 'select', options: GALLERY },
        { key: 'src', label: 'Photo', type: 'image', folder: 'gallery', publicId: 'srcPublicId', required: true },
        { key: 'fallback', label: 'Image de secours (lien https, facultatif)', type: 'text' },
        { key: '*', label: 'Légende', type: 'langStrings', required: true },
      ],
      defaults: { cat: 'exterior' },
    },
    videos: {
      label: 'Vidéos',
      title: (d) => d.fr?.title,
      thumb: (d) => d.thumbnail || posterOf(d.video),
      fields: [
        { key: 'video', label: 'Fichier vidéo (MP4, MOV ou WebM)', type: 'video', folder: 'videos', publicId: 'videoPublicId', required: true },
        { key: 'thumbnail', label: 'Miniature (facultatif : sinon une image est tirée de la vidéo)', type: 'image', folder: 'videos', publicId: 'thumbnailPublicId' },
        { key: '*', label: 'Titre et description', type: 'langBlock', keys: [['title', 'Titre'], ['desc', 'Description', true]], required: 'title' },
      ],
      defaults: {},
    },
    ads: {
      label: 'Publicités',
      title: (d) => d.title,
      thumb: (d) => d.img,
      fields: [
        { key: 'title', label: 'Nom interne (non affiché)', type: 'text', required: true },
        { key: 'img', label: 'Visuel (format 8:3 conseillé)', type: 'image', folder: 'ads', publicId: 'imgPublicId', required: true },
        { key: 'alt', label: 'Texte alternatif', type: 'langMap' },
        { key: 'link', label: 'Lien au clic (https://… ou /page)', type: 'text' },
        { key: 'startsAt', label: 'Début de diffusion (facultatif)', type: 'date' },
        { key: 'endsAt', label: 'Fin de diffusion (facultatif)', type: 'date' },
      ],
    },
    assistant: {
      label: 'Assistant',
      title: (d) => d.question?.fr || d.code,
      thumb: () => '',
      fields: [
        { key: 'code', label: 'Code (identifiant unique : lettres minuscules et tirets, ex. villa-f3)', type: 'text', required: true },
        { key: 'category', label: 'Catégorie', type: 'select', options: ASSISTANT_CATEGORIES },
        { key: 'keywords', label: 'Mots-clés (séparés par des virgules, toutes langues : ex. prix, tarif, combien, price, 价格)', type: 'textarea', required: true },
        { key: 'question', label: 'Question type (affichée dans les suggestions)', type: 'langMap', required: true },
        { key: 'answer', label: 'Réponse — **gras**, [lien](/page), lignes « - » pour une liste ; repères : {{fixe}} {{whatsapp}} {{wa}} {{email}} {{adresse}} {{maps}} {{villas}} {{villa:f3}} {{services}} {{partenaires}} {{afrique}} {{entreprises}} {{capacite}} {{operations}} {{engagements}} {{commodites}} {{lotissement}}', type: 'langMap', multiline: true, required: true },
      ],
      defaults: { category: 'plateforme' },
    },
  };

  const BLOCKS = {
    site: 'Coordonnées et réseaux sociaux',
    tagline: 'Slogan',
    subtitle: 'Sous-titre',
    stats: 'Chiffres clés',
    companyIntro: 'Présentation de la société',
    consortium: 'Consortium',
    strategy: 'Stratégie',
    objectives: 'Objectifs',
    operations: 'Opérations',
    investCapacity: 'Capacités d’investissement',
    commitments: 'Engagements',
    africaOpps: 'Opportunités africaines',
    yayeSlides: 'Diaporama Résidence Moderne',
    amenities: 'Commodités Résidence Moderne',
    lotissement: 'Lotissement',
    archPhilosophy: 'Philosophie architecturale',
    materials: 'Matériaux',
    processSteps: 'Services — étapes de la méthode',
    collabBenefits: 'Collaboration — avantages',
    collabTypes: 'Collaboration — types de partenariat',
    expertiseList: 'Collaboration — domaines d’expertise',
    contactSubjects: 'Contact — objets du message',
  };

  const KEY_LABELS = {
    fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', zh: '中文',
    t: 'Titre', d: 'Description', title: 'Titre', desc: 'Description', tag: 'Étiquette', sub: 'Sous-titre',
    img: 'Image', icon: 'Icône', val: 'Valeur', value: 'Montant', range: 'Fourchette', type: 'Type', country: 'Pays',
    n: 'Numéro', items: 'Éléments', intro: 'Introduction', marble: 'Marbre', name: 'Nom', short: 'Sigle',
    phone: 'Téléphone (WhatsApp)', phoneFixed: 'Téléphone fixe', whatsapp: 'WhatsApp (chiffres uniquement)', email: 'E-mail', address_fr: 'Adresse',
    lat: 'Latitude du bureau (carte)', lng: 'Longitude du bureau (carte)', mapsUrl: 'Lien Google Maps du bureau',
    social: 'Réseaux sociaux', waMsg: 'Message WhatsApp', facebook: 'Facebook', instagram: 'Instagram',
    tiktok: 'TikTok', threads: 'Threads', linkedin: 'LinkedIn', youtube: 'YouTube',
  };

  const TARGET_LABELS = { ...Object.fromEntries(Object.entries(COLLECTIONS).map(([k, v]) => [k, v.label])) };
  const ACTION_LABELS = {
    create: 'Création', update: 'Modification', delete: 'Mise à la corbeille', restore: 'Restauration', active: 'Affichage',
    reorder: 'Ordre', sync: 'Synchronisation avec le site', import: 'Import', revert: 'Retour à une version',
  };
  const targetLabel = (t) => (t.startsWith('block:') ? `Texte : ${BLOCKS[t.slice(6)] || t.slice(6)}` : TARGET_LABELS[t] || t);

  // ───────── Champs de formulaire ─────────
  function langTabs(render) {
    const body = h('div');
    const tabs = h('div', { class: 'tabs' });
    const select = (code) => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.lang === code);
      body.replaceChildren(render(code));
    };
    for (const [code, name] of LANGS) tabs.append(h('button', { type: 'button', 'data-lang': code, onclick: () => select(code) }, name));
    select('fr');
    return h('div', null, tabs, body);
  }

  function input(value, onChange, { multiline = false, type = 'text', id } = {}) {
    if (multiline) return h('textarea', { id, value: value ?? '', oninput: (e) => onChange(e.target.value) });
    return h('input', { id, type, value: value ?? '', oninput: (e) => onChange(e.target.value) });
  }

  async function uploadImage(folder, file) {
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) throw new Error('Format accepté : JPG, PNG, WebP ou AVIF.');
    const sign = await api('/api/admin/uploads/sign', { method: 'POST', body: { folder } });
    if (file.size > sign.maxBytes) throw new Error(`Image trop lourde (maximum ${Math.round(sign.maxBytes / 1048576)} Mo).`);
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', sign.apiKey);
    form.append('timestamp', String(sign.timestamp));
    form.append('signature', sign.signature);
    form.append('folder', sign.folder);
    form.append('allowed_formats', sign.allowedFormats);
    const res = await fetch(sign.uploadUrl, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.secure_url) throw new Error(data.error?.message || 'Échec de l’envoi de l’image.');
    return { url: data.secure_url, publicId: data.public_id };
  }

  let videoUploads = 0; // envois vidéo en cours (l'enregistrement attend leur fin)

  /** Envoi direct navigateur → Cloudinary, par morceaux de 20 Mo, avec suivi de progression. */
  async function uploadVideo(folder, file, onProgress) {
    if (!/^video\/(mp4|quicktime|webm|x-m4v)$/.test(file.type) && !/\.(mp4|mov|webm|m4v)$/i.test(file.name)) throw new Error('Format accepté : MP4, MOV ou WebM.');
    const sign = await api('/api/admin/uploads/sign', { method: 'POST', body: { folder, kind: 'video' } });
    if (file.size > sign.maxBytes) throw new Error(`Vidéo trop lourde (maximum ${Math.round(sign.maxBytes / 1048576)} Mo). Réduisez-la avant l’envoi.`);
    const id = `gnah-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const step = sign.chunkBytes || 20 * 1024 * 1024;
    let data = null;
    for (let start = 0; start < file.size; start += step) {
      const end = Math.min(file.size, start + step);
      const form = new FormData();
      form.append('file', file.slice(start, end), file.name);
      form.append('api_key', sign.apiKey);
      form.append('timestamp', String(sign.timestamp));
      form.append('signature', sign.signature);
      form.append('folder', sign.folder);
      form.append('allowed_formats', sign.allowedFormats);
      form.append('eager', sign.eager);
      form.append('eager_async', sign.eagerAsync);
      const res = await fetch(sign.uploadUrl, { method: 'POST', body: form, headers: { 'X-Unique-Upload-Id': id, 'Content-Range': `bytes ${start}-${end - 1}/${file.size}` } });
      data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || 'Échec de l’envoi de la vidéo.');
      onProgress?.(end / file.size);
    }
    if (!data?.secure_url) throw new Error('Envoi incomplet : Cloudinary n’a pas renvoyé la vidéo.');
    return { url: data.secure_url, publicId: data.public_id, duration: data.duration };
  }

  function videoField(value, onChange, folder) {
    const player = h('video', { controls: true, preload: 'metadata', playsinline: true });
    const bar = h('div', { class: 'progress' }, h('i'));
    const info = h('div', { class: 'muted' });
    const file = h('input', { type: 'file', accept: 'video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v', class: 'hidden' });
    const show = (v) => {
      player.style.display = v ? 'block' : 'none';
      if (v) { player.src = v; player.poster = posterOf(v); }
      info.textContent = v ? 'Vidéo enregistrée sur Cloudinary.' : 'Aucune vidéo pour l’instant.';
    };
    file.addEventListener('change', () => {
      const f = file.files[0];
      if (!f) return;
      bar.style.display = 'block';
      bar.firstChild.style.width = '0%';
      info.textContent = `Envoi de « ${f.name} » (${(f.size / 1048576).toFixed(1)} Mo)…`;
      guarded(pick, async () => {
        videoUploads += 1;
        try {
          const { url, publicId, duration } = await uploadVideo(folder, f, (p) => { bar.firstChild.style.width = `${Math.round(p * 100)}%`; info.textContent = `Envoi : ${Math.round(p * 100)} %`; });
          show(url);
          onChange(url, publicId, duration);
          toast('Vidéo envoyée. Pensez à enregistrer la fiche.');
        } finally {
          videoUploads -= 1;
          bar.style.display = 'none';
        }
      });
      file.value = '';
    });
    const pick = h('button', { type: 'button', class: 'btn light small', onclick: () => file.click() }, value ? 'Remplacer la vidéo…' : 'Envoyer une vidéo…');
    bar.style.display = 'none';
    show(value);
    return h('div', { class: 'video-field' }, player, info, bar, h('div', { class: 'row' }, pick, file));
  }

  function imageField(value, onChange, folder) {
    const preview = h('img', { alt: '' });
    const text = h('input', { type: 'text', value: value ?? '', placeholder: '/Images/… ou https://…', oninput: (e) => update(e.target.value) });
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif', class: 'hidden' });
    function update(v, publicId) {
      preview.src = safeImgSrc(v);
      onChange(v, publicId);
    }
    file.addEventListener('change', () => {
      const f = file.files[0];
      if (!f) return;
      guarded(pick, async () => {
        const { url, publicId } = await uploadImage(folder, f);
        text.value = url;
        update(url, publicId);
        toast('Image envoyée.');
      });
      file.value = '';
    });
    const pick = h('button', { type: 'button', class: 'btn light small', onclick: () => file.click() }, 'Envoyer une image…');
    preview.src = safeImgSrc(value);
    return h('div', { class: 'img-field' }, preview, h('div', null, text, h('div', { class: 'row' }, pick, file)));
  }

  /** Construit le formulaire d'une rubrique ; renvoie { el, value() }. */
  function itemForm(spec, doc) {
    const data = clone(doc) || clone(spec.defaults) || {};
    const root = h('div');
    function draw() {
      root.replaceChildren();
      for (const f of spec.fields) {
        if (f.when && !f.when(data)) continue;
        root.append(fieldFor(f));
      }
    }
    function fieldFor(f) {
      const box = h('div', { class: 'field' });
      const label = h('label', null, f.label, f.required ? ' *' : '');
      switch (f.type) {
        case 'select': {
          const opts = f.options.map((o) => (Array.isArray(o) ? o : [o, o]));
          const sel = h('select', { onchange: (e) => { data[f.key] = e.target.value; if (f.key === 'kind') draw(); } }, opts.map(([v, l]) => h('option', { value: v }, l)));
          sel.value = data[f.key] ?? opts[0][0];
          data[f.key] = sel.value;
          box.append(label, sel);
          break;
        }
        case 'color':
          box.append(label, h('input', { type: 'color', value: data[f.key] || '#64748b', oninput: (e) => { data[f.key] = e.target.value; } }));
          break;
        case 'date':
          box.append(label, input(data[f.key] ? String(data[f.key]).slice(0, 10) : '', (v) => { data[f.key] = v || null; }, { type: 'date' }));
          break;
        case 'image':
          box.append(label, imageField(data[f.key], (v, publicId) => {
            data[f.key] = v;
            if (f.publicId) data[f.publicId] = publicId || (v === doc?.[f.key] ? doc?.[f.publicId] || '' : '');
          }, f.folder));
          break;
        case 'video':
          box.append(label, videoField(data[f.key], (v, publicId, duration) => {
            data[f.key] = v;
            if (f.publicId) data[f.publicId] = publicId || '';
            if (duration) data.duration = fmtDuration(duration);
          }, f.folder));
          break;
        case 'langBlock':
          box.append(label, langTabs((lang) => h('div', null, f.keys.map(([k, l, multi]) =>
            h('div', { class: 'field' }, h('label', null, l), input(data[lang]?.[k], (v) => { data[lang] = { ...(data[lang] || {}), [k]: v }; }, { multiline: multi }))))));
          break;
        case 'langMap':
          data[f.key] = data[f.key] || {};
          box.append(label, langTabs((lang) => input(data[f.key][lang], (v) => { data[f.key][lang] = v; }, { multiline: f.multiline })));
          break;
        case 'langStrings':
          box.append(label, langTabs((lang) => input(data[lang], (v) => { data[lang] = v; })));
          break;
        case 'features':
          data.features = data.features || {};
          box.append(label, langTabs((lang) => input((data.features[lang] || []).join('\n'), (v) => {
            data.features[lang] = v.split('\n').map((s) => s.trim()).filter(Boolean);
          }, { multiline: true })));
          break;
        case 'rooms': {
          data.rooms = Array.isArray(data.rooms) ? data.rooms : [];
          const list = h('div');
          const drawRooms = () => {
            list.replaceChildren(...data.rooms.map((room, i) => h('div', { class: 'group-box' },
              h('div', { class: 'head' }, `Pièce ${i + 1}`, h('button', { type: 'button', class: 'btn danger small', onclick: () => { data.rooms.splice(i, 1); drawRooms(); } }, 'Retirer')),
              h('div', { class: 'field' }, h('label', null, 'Surface (ex. 12,50 m²)'), input(room.val, (v) => { room.val = v; })),
              langTabs((lang) => input(room[lang], (v) => { room[lang] = v; })))));
          };
          drawRooms();
          box.append(label, list, h('button', { type: 'button', class: 'btn light small', onclick: () => { data.rooms.push({ fr: '', val: '' }); drawRooms(); } }, '+ Ajouter une pièce'));
          break;
        }
        case 'textarea':
          box.append(label, input(data[f.key], (v) => { data[f.key] = v; }, { multiline: true }));
          break;
        default:
          box.append(label, input(data[f.key], (v) => { data[f.key] = v; }));
      }
      return box;
    }
    draw();
    return { el: root, value: () => cleanItem(spec, data) };
  }

  /** Retire les langues vides et les champs non concernés avant envoi. */
  function cleanItem(spec, data) {
    const out = {};
    for (const f of spec.fields) {
      if (f.when && !f.when(data)) continue;
      if (f.type === 'langBlock') {
        for (const [lang] of LANGS) {
          const block = Object.fromEntries(Object.entries(data[lang] || {}).filter(([k, v]) => f.keys.some(([key]) => key === k) && String(v ?? '').trim()));
          out[lang] = Object.keys(block).length ? block : lang === 'fr' ? {} : null;
        }
      } else if (f.type === 'langMap') {
        out[f.key] = Object.fromEntries(Object.entries(data[f.key] || {}).filter(([, v]) => String(v ?? '').trim()));
      } else if (f.type === 'langStrings') {
        for (const [lang] of LANGS) out[lang] = String(data[lang] ?? '').trim();
      } else if (f.type === 'features') {
        out.features = Object.fromEntries(Object.entries(data.features || {}).filter(([, list]) => Array.isArray(list) && list.length));
      } else if (f.type === 'rooms') {
        out.rooms = (data.rooms || []).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => String(v ?? '').trim()))).filter((r) => Object.keys(r).length);
      } else {
        out[f.key] = data[f.key] ?? (f.type === 'date' ? null : '');
        if (f.publicId && data[f.publicId] !== undefined) out[f.publicId] = data[f.publicId];
        if (f.type === 'video' && data.duration) out.duration = data.duration;
      }
    }
    if (spec === COLLECTIONS.partners) {
      if (out.kind === 'africa') Object.assign(out, { code: '' });
      else out.name = '';
    }
    return out;
  }

  // ───────── Éditeur générique des blocs de texte ─────────
  function blockEditor(initial) {
    const data = { v: clone(initial) };
    const root = h('div');
    const emptyLike = (v) => {
      if (typeof v === 'string') return '';
      if (typeof v === 'number') return 0;
      if (Array.isArray(v)) return v.length ? [emptyLike(v[0])] : [];
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, emptyLike(x)]));
      return v;
    };
    const isImageKey = (key, v) => key === 'img' || (typeof v === 'string' && /^\/Images\//.test(v));

    function node(value, set, key, depth) {
      if (typeof value === 'string') {
        if (isImageKey(key, value)) return imageField(value, (v) => set(v), 'misc');
        return input(value, set, { multiline: value.length > 90 });
      }
      if (typeof value === 'number') return input(String(value), (v) => set(Number(v) || 0), { type: 'number' });
      if (Array.isArray(value)) {
        const box = h('div');
        const draw = () => {
          box.replaceChildren(
            ...value.map((item, i) => h('div', { class: 'group-box' },
              h('div', { class: 'head' }, `Élément ${i + 1}`, h('span', { class: 'row' },
                i > 0 ? h('button', { type: 'button', class: 'btn light small', title: 'Monter', onclick: () => { [value[i - 1], value[i]] = [value[i], value[i - 1]]; draw(); } }, '↑') : null,
                h('button', { type: 'button', class: 'btn danger small', onclick: async () => { if (await ask('Retirer cet élément ? (la version actuelle restera dans l’historique)', { ok: 'Retirer', danger: true })) { value.splice(i, 1); draw(); } } }, 'Retirer'))),
              node(item, (v) => { value[i] = v; }, key, depth + 1))),
            h('button', { type: 'button', class: 'btn light small', onclick: () => { value.push(value.length ? emptyLike(value[value.length - 1]) : ''); draw(); } }, '+ Ajouter un élément'));
        };
        draw();
        return box;
      }
      if (value && typeof value === 'object') {
        const keys = Object.keys(value);
        const langKeys = keys.filter((k) => LANGS.some(([c]) => c === k));
        const others = keys.filter((k) => !langKeys.includes(k));
        const wrap = h('div');
        for (const k of others) {
          wrap.append(h('div', { class: 'field' }, h('label', null, KEY_LABELS[k] || k), node(value[k], (v) => { value[k] = v; }, k, depth + 1)));
        }
        if (langKeys.length) {
          wrap.append(langTabs((lang) => {
            if (value[lang] === undefined) value[lang] = emptyLike(value.fr);
            return node(value[lang], (v) => { value[lang] = v; }, lang, depth + 1);
          }));
        }
        return wrap;
      }
      return h('span', { class: 'muted' }, '—');
    }
    // Une langue ouverte mais laissée vide n'est pas enregistrée (le site affiche alors le français).
    const isEmptyDeep = (v) => (typeof v === 'string' ? !v.trim() : Array.isArray(v) ? v.every(isEmptyDeep) : v && typeof v === 'object' ? Object.values(v).every(isEmptyDeep) : v === undefined || v === null);
    const prune = (v) => {
      if (Array.isArray(v)) return v.map(prune);
      if (v && typeof v === 'object') {
        const out = {};
        for (const [k, x] of Object.entries(v)) {
          if (k !== 'fr' && LANGS.some(([c]) => c === k) && isEmptyDeep(x)) continue;
          out[k] = prune(x);
        }
        return out;
      }
      return v;
    };
    root.append(node(data.v, (v) => { data.v = v; }, '', 0));
    return { el: root, value: () => prune(data.v) };
  }

  // ───────── Icônes, graphiques et fenêtres ─────────
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    for (const c of children.flat(Infinity)) if (c !== undefined && c !== null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const ICON_PATHS = {
    home: 'M3 11l9-8 9 8M5 10v10h14V10',
    chart: 'M4 20V11M10 20V4M16 20v-7M2 20h20',
    mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
    users: 'M16 20v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 11a4 4 0 100-8 4 4 0 000 8M22 20v-1a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
    text: 'M4 6h16M4 12h16M4 18h10',
    briefcase: 'M3 7h18v13H3zM8 7V4h8v3M3 12h18',
    villa: 'M3 21h18M5 21V10l7-6 7 6v11M10 21v-6h4v6',
    building: 'M4 21V3h10v18M14 9h6v12M7 7h4M7 11h4M7 15h4',
    grid: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
    globe: 'M12 2a10 10 0 100 20 10 10 0 000-20zM2 12h20M12 2c3.5 3.5 3.5 16.5 0 20M12 2c-3.5 3.5-3.5 16.5 0 20',
    image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15.5 8.5h.01',
    play: 'M3 4h18v16H3zM10 8.5l5 3.5-5 3.5z',
    megaphone: 'M3 10v4h3l6 4V6l-6 4zM16 8.5a5 5 0 010 7M19 6a9 9 0 010 12',
    chat: 'M4 4h16v12H9l-5 4z',
    trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14',
    clock: 'M12 2a10 10 0 100 20 10 10 0 000-20zM12 6v6l4 2',
    download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    logout: 'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'M6 6l12 12M18 6L6 18',
    eye: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
    phone: 'M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.6a2 2 0 01-.5 2.1L8 9.7a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.8.3 1.7.6 2.6.7a2 2 0 011.7 2z',
    reply: 'M9 17l-5-5 5-5M4 12h11a5 5 0 015 5v2',
    search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
    pulse: 'M2 12h4l3-8 4 16 3-8h6',
    pin: 'M12 22s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12zM12 8a2 2 0 100 4 2 2 0 000-4',
    plus: 'M12 5v14M5 12h14',
    check: 'M4 12l5 5L20 6',
    arrow: 'M5 12h14M13 6l6 6-6 6',
  };
  const icon = (name, size = 18) =>
    s('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' },
      s('path', { d: ICON_PATHS[name] || ICON_PATHS.grid }));

  const nf = (n) => Number(n || 0).toLocaleString('fr-FR');
  const dayLabel = (d, long = false) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
  const PALETTE = ['#2F5D46', '#B5603B', '#C9A45C', '#5B7F95', '#8A6E9E', '#6E8B3D', '#B98B6E', '#4A4A52', '#9DB5A0', '#D8B48A'];

  /** Courbes jour par jour (aire + ligne) avec info-bulle au survol. */
  function lineChart(rows, keys, { height = 240 } = {}) {
    const W = 760, H = height, L = 44, R = 12, T = 14, B = 30;
    const max = Math.max(1, ...rows.flatMap((r) => keys.map((k) => r[k.key] || 0)));
    const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
    const x = (i) => L + (rows.length <= 1 ? 0 : (i * (W - L - R)) / (rows.length - 1));
    const y = (v) => T + (H - T - B) * (1 - v / nice);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': keys.map((k) => k.label).join(', ') });
    for (let i = 0; i <= 4; i += 1) {
      const v = (nice * i) / 4;
      svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), s('text', { x: L - 8, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }, nf(Math.round(v))));
    }
    const step = Math.max(1, Math.ceil(rows.length / 8));
    rows.forEach((r, i) => { const last = i === rows.length - 1; if ((i % step === 0 && (last || rows.length - 1 - i >= step * 0.6)) || last) svg.append(s('text', { x: x(i), y: H - 8, class: 'axis', 'text-anchor': 'middle' }, dayLabel(r.day))); });
    keys.forEach((k) => {
      const pts = rows.map((r, i) => `${x(i).toFixed(1)},${y(r[k.key] || 0).toFixed(1)}`);
      if (k.area) svg.append(s('polygon', { points: `${L},${y(0)} ${pts.join(' ')} ${x(rows.length - 1)},${y(0)}`, fill: k.color, opacity: 0.12 }));
      svg.append(s('polyline', { points: pts.join(' '), fill: 'none', stroke: k.color, 'stroke-width': k.width || 2.4, 'stroke-linejoin': 'round', 'stroke-dasharray': k.dash || null }));
    });
    // Zones de survol
    const tip = h('div', { class: 'chart-tip' });
    const cursor = s('line', { y1: T, y2: H - B, class: 'cursor' });
    svg.append(cursor);
    const colW = (W - L - R) / Math.max(1, rows.length - 1);
    rows.forEach((r, i) => {
      const hit = s('rect', { x: x(i) - colW / 2, y: T, width: colW, height: H - T - B, fill: 'transparent' });
      hit.addEventListener('mouseenter', () => {
        cursor.setAttribute('x1', x(i)); cursor.setAttribute('x2', x(i)); cursor.style.opacity = 1;
        tip.replaceChildren(h('strong', null, dayLabel(r.day, true)), ...keys.map((k) => h('div', null, h('i', { style: `background:${k.color}` }), `${k.label} : ${nf(r[k.key])}`)));
        tip.style.left = `${(x(i) / W) * 100}%`; tip.style.opacity = 1;
      });
      svg.append(hit);
    });
    svg.addEventListener('mouseleave', () => { cursor.style.opacity = 0; tip.style.opacity = 0; });
    const legend = h('div', { class: 'legend' }, keys.map((k) => h('span', null, h('i', { style: `background:${k.color}` }), k.label)));
    return h('div', { class: 'chart-wrap' }, legend, h('div', { class: 'chart-box' }, svg, tip));
  }

  /** Anneau de répartition avec légende. */
  function donut(items, { empty = 'Pas encore de données.' } = {}) {
    const total = items.reduce((a, it) => a + it.value, 0);
    if (!total) return h('p', { class: 'muted small' }, empty);
    const R = 60, C = 2 * Math.PI * R;
    let offset = 0;
    const svg = s('svg', { viewBox: '0 0 160 160', class: 'donut' }, s('circle', { cx: 80, cy: 80, r: R, fill: 'none', stroke: '#EEE7DB', 'stroke-width': 22 }));
    items.forEach((it, i) => {
      const len = (it.value / total) * C;
      svg.append(s('circle', { cx: 80, cy: 80, r: R, fill: 'none', stroke: PALETTE[i % PALETTE.length], 'stroke-width': 22, 'stroke-dasharray': `${len} ${C - len}`, 'stroke-dashoffset': -offset, transform: 'rotate(-90 80 80)' }, s('title', null, `${it.label} : ${nf(it.value)}`)));
      offset += len;
    });
    svg.append(s('text', { x: 80, y: 78, 'text-anchor': 'middle', class: 'donut-n' }, nf(total)), s('text', { x: 80, y: 98, 'text-anchor': 'middle', class: 'donut-l' }, 'au total'));
    return h('div', { class: 'donut-wrap' }, svg, h('ul', { class: 'legend-list' }, items.map((it, i) =>
      h('li', null, h('i', { style: `background:${PALETTE[i % PALETTE.length]}` }), h('span', null, it.label), h('b', null, `${Math.round((it.value / total) * 100)} %`)))));
  }

  /** Barres horizontales (classements). */
  function barList(items, { empty = 'Pas encore de données.', label = (x) => x } = {}) {
    if (!items.length) return h('p', { class: 'muted small' }, empty);
    const max = Math.max(...items.map((it) => it.value));
    return h('ul', { class: 'bars' }, items.map((it, i) => h('li', null,
      h('div', { class: 'bar-head' }, h('span', null, label(it.label)), h('b', null, nf(it.value))),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(3, (it.value / max) * 100)}%;background:${PALETTE[i % 3]}` })))));
  }

  /** Petites colonnes (ex. inscriptions par jour). */
  function miniColumns(rows, color = '#2F5D46') {
    const max = Math.max(1, ...rows.map((r) => r.n));
    return h('div', { class: 'mini-cols' }, rows.map((r) => h('i', { title: `${dayLabel(r.day, true)} : ${r.n}`, style: `height:${Math.max(2, (r.n / max) * 100)}%;background:${color}` })));
  }

  /** Fenêtre de confirmation (remplace confirm()). */
  function ask(message, { ok = 'Confirmer', danger = false } = {}) {
    return new Promise((resolve) => {
      const close = (v) => { veil.remove(); resolve(v); };
      const yes = h('button', { type: 'button', class: `btn ${danger ? 'danger' : 'gold'}`, onclick: () => close(true) }, ok);
      const veil = h('div', { class: 'modal-veil', onclick: (e) => { if (e.target === veil) close(false); } },
        h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
          h('p', null, message),
          h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn light', onclick: () => close(false) }, 'Annuler'), yes)));
      document.body.append(veil);
      yes.focus();
    });
  }

  const kpi = (ic, value, label, { sub, to, tone } = {}) => {
    const body = [h('span', { class: 'kpi-ico' }, icon(ic, 22)), h('span', { class: 'kpi-val' }, value), h('span', { class: 'kpi-lab' }, label), sub ? h('span', { class: 'kpi-sub' }, sub) : null];
    return to ? h('a', { class: `kpi ${tone || ''}`, href: to }, body) : h('div', { class: `kpi ${tone || ''}` }, body);
  };
  const card = (title, body, { action, cls } = {}) => h('section', { class: `card ${cls || ''}` }, h('div', { class: 'card-head' }, h('h2', null, title), action || null), body);
  const PAGE_NAMES = { '/': 'Accueil', '/services': 'Services', '/projets': 'Projets', '/partenaires': 'Partenaires', '/entreprises': 'Entreprises', '/investisseurs': 'Investisseurs', '/collaboration': 'Collaboration', '/a-propos': 'À propos', '/contact': 'Contact', '/galerie': 'Galerie', '/videos': 'Vidéos', '/engagements': 'Engagements' };
  const pageName = (p) => PAGE_NAMES[p] || p;
  const REQUEST_TYPE_LABELS = { contact: 'Contact', services: 'Services / devis', projets: 'Résidence Moderne', collaboration: 'Collaboration', investisseurs: 'Investisseurs' };
  const REQUEST_STATUS = { nouveau: ['Nouvelle', 'new'], en_cours: ['En cours', 'doing'], traite: ['Traitée', 'done'] };
  const statusBadge = (st) => h('span', { class: `badge st-${(REQUEST_STATUS[st] || [])[1] || 'new'}` }, (REQUEST_STATUS[st] || [st])[0]);
  const LANG_NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', zh: '中文' };

  // ───────── Écrans ─────────
  function showLogin(message) {
    const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', required: true });
    const password = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true });
    const error = h('div', { class: message ? 'notice error' : 'hidden' }, message || '');
    const submit = h('button', { type: 'submit', class: 'btn gold wide' }, 'Se connecter');
    const form = h('form', {
      class: 'login-card',
      onsubmit: (e) => {
        e.preventDefault();
        guarded(submit, async () => {
          try {
            const res = await api('/api/auth/login', { method: 'POST', body: { email: email.value.trim(), password: password.value } });
            state.csrf = res.csrfToken;
            state.email = res.admin.email;
            await start();
          } catch (err) {
            error.className = 'notice error';
            error.textContent = err.message;
          }
        });
      },
    },
    h('h1', null, 'Connexion'),
    h('p', { class: 'muted' }, 'Espace réservé à l’équipe de Groupe Ndoye Africa Holding.'),
    error,
    h('div', { class: 'field' }, h('label', { for: 'email' }, 'Adresse e-mail'), email),
    h('div', { class: 'field' }, h('label', { for: 'password' }, 'Mot de passe'), password),
    submit);
    $app.replaceChildren(h('main', { class: 'login' },
      h('div', { class: 'login-brand' }, h('img', { src: '/brand-light.png', alt: 'Groupe Ndoye Africa Holding' }), h('p', null, 'Administration de la plateforme'), h('small', null, 'Contenu, statistiques, demandes et utilisateurs')),
      form));
    email.focus();
  }

  const NAV = [
    { group: null, items: [['', 'Tableau de bord', 'home']] },
    { group: 'Activité', items: [['statistiques', 'Statistiques', 'chart'], ['demandes', 'Demandes', 'mail', 'requests'], ['utilisateurs', 'Utilisateurs', 'users']] },
    {
      group: 'Contenu du site',
      items: [['textes', 'Textes et coordonnées', 'text'], ['services', 'Services', 'briefcase'], ['villas', 'Villas', 'villa'], ['projects', 'Projets', 'building'],
        ['companies', 'Entreprises', 'grid'], ['partners', 'Partenaires', 'globe'], ['gallery', 'Galerie photo', 'image'], ['videos', 'Vidéos', 'play'], ['ads', 'Publicités', 'megaphone'], ['assistant', 'Assistant', 'chat']],
    },
    { group: 'Sécurité et compte', items: [['corbeille', 'Corbeille', 'trash'], ['historique', 'Historique', 'clock'], ['sauvegarde', 'Sauvegarde', 'download'], ['compte', 'Mot de passe', 'lock']] },
  ];
  const TITLES = Object.fromEntries(NAV.flatMap((g) => g.items.map(([k, l]) => [k, l])));

  let $main;
  let $side;
  let $title;
  const badges = {};
  function shell() {
    const nav = h('nav', { class: 'side-nav' });
    for (const g of NAV) {
      const box = h('div', { class: 'side-group' }, g.group ? h('span', { class: 'side-label' }, g.group) : null);
      for (const [hash, label, ic, badge] of g.items) {
        const b = badge ? h('span', { class: 'side-badge hidden' }) : null;
        if (badge) badges[badge] = b;
        box.append(h('a', { href: `#/${hash}`, class: 'side-link', 'data-key': hash }, icon(ic), h('span', null, label), b));
      }
      nav.append(box);
    }
    const logout = h('button', { type: 'button', class: 'side-link', onclick: () => guarded(logout, async () => {
      await api('/api/auth/logout', { method: 'POST' });
      state.csrf = '';
      showLogin();
    }) }, icon('logout'), h('span', null, 'Se déconnecter'));
    $side = h('aside', { class: 'side', 'aria-label': 'Menu de l’administration' },
      h('div', { class: 'side-brand' }, h('img', { src: '/brand-light.png', alt: 'GNAH' }), h('span', null, 'Administration')),
      nav,
      h('div', { class: 'side-foot' }, h('a', { class: 'side-link', href: state.siteOrigin, target: '_blank', rel: 'noopener' }, icon('external'), h('span', null, 'Voir le site')), logout));
    const veil = h('div', { class: 'side-veil', onclick: () => document.body.classList.remove('menu-open') });
    $title = h('span', { class: 'top-title' }, 'Administration');
    const initial = (state.email || '?').slice(0, 1).toUpperCase();
    const top = h('header', { class: 'top' },
      h('button', { type: 'button', class: 'icon-btn burger', 'aria-label': 'Menu', onclick: () => document.body.classList.toggle('menu-open') }, icon('menu', 22)),
      $title,
      h('a', { class: 'top-user', href: '#/compte' }, h('span', { class: 'avatar' }, initial), h('span', { class: 'top-mail' }, state.email)));
    $main = h('div', { class: 'content' });
    $app.replaceChildren(h('div', { class: 'shell' }, $side, veil, h('div', { class: 'main' }, top, $main)));
    refreshBadges();
  }

  async function refreshBadges() {
    try {
      const r = await api('/api/admin/requests?status=nouveau');
      const b = badges.requests;
      if (b) { b.textContent = r.total > 99 ? '99+' : String(r.total); b.classList.toggle('hidden', !r.total); }
    } catch { /* sans conséquence */ }
  }

  /** En-tête de page : titre, sous-titre facultatif, actions. */
  function page(title, ...content) {
    let sub = null;
    let actions = null;
    if (content[0] && content[0].__head) ({ sub, actions } = content.shift());
    $main.replaceChildren(h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('p', { class: 'muted' }, sub) : null), actions ? h('div', { class: 'row' }, actions) : null), ...content.filter((c) => c !== null && c !== undefined && c !== false));
    window.scrollTo(0, 0);
  }
  const head = (sub, actions) => ({ __head: true, sub, actions });

  // ───────── Tableau de bord ─────────
  async function viewDashboard() {
    const [st, o] = await Promise.all([api('/api/admin/stats?days=30'), api('/api/admin/overview')]);
    const v = st.visitors;
    const hour = new Date().getHours();
    const tiles = [
      ['services', o.services, 'Services', 'briefcase'], ['villas', o.villas, 'Villas', 'villa'], ['projects', o.projects, 'Projets', 'building'],
      ['companies', o.companies, 'Entreprises', 'grid'], ['partners', o.partnersWorld + o.partnersAfrica, 'Partenaires', 'globe'],
      ['gallery', o.gallery, 'Photos', 'image'], ['videos', o.videos, 'Vidéos', 'play'], ['ads', o.ads, 'Publicités', 'megaphone'],
    ];
    page(`${hour < 18 ? 'Bonjour' : 'Bonsoir'} 👋`,
      head(st.since ? `Activité de groupendoyeafrica.com — visites comptées depuis le ${dayLabel(st.since, true).replace(/\.$/, '')}` : 'Le comptage des visites démarre avec cette version du site : les premiers chiffres apparaîtront dès les prochaines visites.',
        h('a', { class: 'btn light', href: '#/statistiques' }, icon('chart'), 'Statistiques détaillées')),
      h('div', { class: 'kpis' },
        kpi('eye', nf(v.today), 'Visiteurs aujourd’hui', { sub: `${nf(v.viewsToday)} pages vues`, to: '#/statistiques', tone: 'accent' }),
        kpi('pulse', nf(v.online), 'En ligne maintenant', { sub: 'actifs ces 5 dernières minutes' }),
        kpi('chart', nf(v.week), 'Visiteurs sur 7 jours', { sub: `${nf(v.period)} sur 30 jours`, to: '#/statistiques' }),
        kpi('globe', nf(v.total), 'Visiteurs depuis le début', { sub: `${nf(v.viewsTotal)} pages vues au total` }),
        kpi('users', nf(st.users.total), 'Utilisateurs inscrits', { sub: `+${nf(st.users.newInPeriod)} ces 30 jours`, to: '#/utilisateurs' }),
        kpi('mail', nf(st.requests.new), 'Nouvelles demandes', { sub: `${nf(st.requests.total)} au total`, to: '#/demandes', tone: st.requests.new ? 'hot' : '' })),
      card('Fréquentation — 30 derniers jours', lineChart(st.series, [
        { key: 'visitors', label: 'Visiteurs', color: '#2F5D46', area: true },
        { key: 'views', label: 'Pages vues', color: '#B5603B', width: 1.6, dash: '5 4' },
      ])),
      h('div', { class: 'two' },
        card('D’où viennent les visiteurs', donut(st.sources)),
        card('Appareils utilisés', donut(st.devices))),
      h('div', { class: 'two' },
        card('Pages les plus consultées', barList(st.topPages, { label: pageName })),
        card('Dernières demandes', requestMiniList(st.requests.latest), { action: h('a', { class: 'link', href: '#/demandes' }, 'Tout voir') })),
      card('Contenu du site', h('div', { class: 'tiles' }, tiles.map(([k, n, l, ic]) => h('a', { class: 'tile', href: `#/${k}` }, icon(ic, 22), h('strong', null, nf(n)), h('span', null, l)))),
        { action: h('a', { class: 'link', href: state.siteOrigin, target: '_blank', rel: 'noopener' }, 'Ouvrir le site') }),
      card('Dernières modifications', historyTable(o.recent || [], false), { action: h('a', { class: 'link', href: '#/historique' }, 'Historique complet') }));
  }

  function requestMiniList(items) {
    if (!items?.length) return h('p', { class: 'muted small' }, 'Aucune demande pour le moment. Elles arriveront ici dès qu’un visiteur enverra un formulaire du site.');
    return h('ul', { class: 'mini-list' }, items.map((r) => h('li', null, h('a', { href: `#/demandes/${r.id}` },
      h('span', null, h('strong', null, r.contact?.name || '—'), h('small', null, `${REQUEST_TYPE_LABELS[r.type] || r.type} · ${fmtDate(r.createdAt)}`)), statusBadge(r.status)))));
  }

  // ───────── Statistiques ─────────
  async function viewStats(days = 30) {
    const st = await api(`/api/admin/stats?days=${days}`);
    const v = st.visitors;
    const ranges = h('div', { class: 'seg' }, [7, 30, 90, 365].map((d) => h('button', { type: 'button', class: d === st.days ? 'on' : '', onclick: () => viewStats(d) }, d === 365 ? '1 an' : `${d} jours`)));
    const per = st.days === 365 ? 'sur 1 an' : `sur ${st.days} jours`;
    page('Statistiques',
      head('Comptage anonyme : aucune adresse IP n’est enregistrée et les robots (Google, etc.) ne sont pas comptés. Pays estimé d’après le fuseau horaire du visiteur.', ranges),
      h('div', { class: 'kpis' },
        kpi('eye', nf(v.period), `Visiteurs ${per}`, { tone: 'accent', sub: `${nf(v.today)} aujourd’hui` }),
        kpi('text', nf(v.viewsPeriod), `Pages vues ${per}`, { sub: v.period ? `${(v.viewsPeriod / v.period).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} pages par visite` : '' }),
        kpi('plus', nf(v.newInPeriod), `Nouveaux visiteurs ${per}`),
        kpi('reply', nf(v.returning), 'Visiteurs revenus', { sub: 'venus au moins 2 jours différents' }),
        kpi('globe', nf(v.total), 'Visiteurs depuis le début'),
        kpi('pulse', nf(v.online), 'En ligne maintenant')),
      card(`Visiteurs et pages vues — ${per}`, lineChart(st.series, [
        { key: 'visitors', label: 'Visiteurs', color: '#2F5D46', area: true },
        { key: 'views', label: 'Pages vues', color: '#B5603B', width: 1.6, dash: '5 4' },
      ], { height: 280 })),
      h('div', { class: 'three' },
        card('Provenance', donut(st.sources)),
        card('Appareils', donut(st.devices)),
        card('Langue du site', donut(st.langs))),
      h('div', { class: 'two' },
        card('Pages les plus consultées', barList(st.topPages, { label: pageName })),
        card('Pays (estimés)', barList(st.countries))),
      h('div', { class: 'two' },
        card(`Inscriptions ${per}`, h('div', null, h('p', { class: 'big' }, nf(st.users.newInPeriod), h('small', null, ` nouveaux utilisateurs · ${nf(st.users.total)} au total`)), miniColumns(st.users.series, '#2F5D46')), { action: h('a', { class: 'link', href: '#/utilisateurs' }, 'Voir les utilisateurs') }),
        card('Demandes par formulaire', barList(Object.entries(st.requests.byType).map(([k, n]) => ({ label: REQUEST_TYPE_LABELS[k] || k, value: n })).filter((x) => x.value).sort((a, b) => b.value - a.value)), { action: h('a', { class: 'link', href: '#/demandes' }, 'Voir les demandes') })));
  }

  // ───────── Demandes ─────────
  const REPLY = {
    fr: (r, c) => ({ subject: `Votre demande ${r.ref} — Groupe Ndoye Africa Holding`, body: `Bonjour ${r.contact.name},\n\nNous vous remercions pour votre demande (réf. ${r.ref}) envoyée depuis notre site. Nous l’avons bien reçue et notre équipe vous recontactera très prochainement.\n\nCordialement,\n\nGroupe Ndoye Africa Holding\nWhatsApp : ${c.phone}\n${c.web}` }),
    en: (r, c) => ({ subject: `Your request ${r.ref} — Groupe Ndoye Africa Holding`, body: `Hello ${r.contact.name},\n\nThank you for your request (ref. ${r.ref}) sent from our website. We have received it and our team will get back to you very shortly.\n\nKind regards,\n\nGroupe Ndoye Africa Holding\nWhatsApp: ${c.phone}\n${c.web}` }),
  };

  async function viewRequests(query = {}) {
    const q = { status: '', type: '', q: '', page: 1, trash: '', ...query };
    const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v !== null));
    const res = await api(`/api/admin/requests?${params}`);
    const go = (patch) => viewRequests({ ...q, page: 1, ...patch });
    const tabs = h('div', { class: 'seg' },
      [['', 'Toutes'], ['nouveau', 'Nouvelles'], ['en_cours', 'En cours'], ['traite', 'Traitées']].map(([k, l]) =>
        h('button', { type: 'button', class: q.status === k ? 'on' : '', onclick: () => go({ status: k }) }, l, k && res.byStatus?.[k] ? h('span', { class: 'count' }, res.byStatus[k]) : null)));
    const type = h('select', { onchange: (e) => go({ type: e.target.value }) }, h('option', { value: '' }, 'Tous les formulaires'), Object.entries(REQUEST_TYPE_LABELS).map(([k, l]) => h('option', { value: k }, l)));
    type.value = q.type;
    const search = h('input', { type: 'search', placeholder: 'Rechercher (nom, e-mail, téléphone, référence…)', value: q.q });
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') go({ q: search.value.trim() }); });
    const rows = res.items.map((r) => h('tr', { class: r.status === 'nouveau' ? 'unread' : '', onclick: () => { location.hash = `#/demandes/${r.id}`; } },
      h('td', null, h('strong', null, r.contact?.name || '—'), h('small', { class: 'muted block' }, r.contact?.email || '')),
      h('td', null, REQUEST_TYPE_LABELS[r.type] || r.type, r.subject ? h('small', { class: 'muted block' }, r.subject) : null),
      h('td', { class: 'nowrap' }, fmtDate(r.createdAt), h('small', { class: 'muted block' }, r.ref)),
      h('td', null, statusBadge(r.status))));
    const pager = res.pages > 1 ? h('div', { class: 'row pager' },
      q.page > 1 ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewRequests({ ...q, page: q.page - 1 }) }, '← Précédentes') : null,
      h('span', { class: 'muted' }, `Page ${res.page} / ${res.pages}`),
      q.page < res.pages ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewRequests({ ...q, page: q.page + 1 }) }, 'Suivantes →') : null) : null;
    page('Demandes',
      head(`${nf(res.total)} demande(s). Chaque formulaire envoyé depuis le site arrive ici avec les coordonnées de l’utilisateur.`, h('button', { type: 'button', class: 'btn light', onclick: () => refreshBadges().then(() => viewRequests(q)) }, 'Actualiser')),
      h('div', { class: 'toolbar' }, tabs, type, search),
      res.items.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'table clickable' }, h('thead', null, h('tr', null, h('th', null, 'Client'), h('th', null, 'Formulaire'), h('th', null, 'Reçue le'), h('th', null, 'Statut'))), h('tbody', null, rows)))
        : h('div', { class: 'empty' }, icon('mail', 32), h('p', null, q.q || q.status || q.type ? 'Aucune demande ne correspond à ces filtres.' : 'Aucune demande pour le moment.')),
      pager);
  }

  async function viewRequest(id) {
    const r = await api(`/api/admin/requests/${id}`);
    const c = r.contact || {};
    const contactInfo = { phone: state.contact.phone || '+221 77 972 92 92', web: 'www.groupendoyeafrica.com' };
    const tpl = (REPLY[r.lang] || (r.lang && r.lang !== 'fr' ? REPLY.en : REPLY.fr))(r, contactInfo);
    const mailto = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(tpl.subject)}&body=${encodeURIComponent(tpl.body)}`;
    const wa = c.phone ? `https://wa.me/${c.phone.replace(/[^\d]/g, '')}` : '';
    const status = h('select', null, Object.entries(REQUEST_STATUS).map(([k, [l]]) => h('option', { value: k }, l)));
    status.value = r.status;
    const notes = h('textarea', { placeholder: 'Notes internes (non visibles par le client)…' });
    notes.value = r.notes || '';
    const save = h('button', { type: 'button', class: 'btn gold', onclick: () => guarded(save, async () => {
      await api(`/api/admin/requests/${r.id}`, { method: 'PATCH', body: { status: status.value, notes: notes.value } });
      toast('Demande mise à jour.');
      refreshBadges();
    }) }, 'Enregistrer');
    const reply = h('a', { class: 'btn gold', href: mailto, onclick: () => {
      api(`/api/admin/requests/${r.id}`, { method: 'PATCH', body: { replied: true, ...(r.status === 'nouveau' ? { status: 'en_cours' } : {}) } }).then(() => refreshBadges()).catch(() => {});
    } }, icon('reply'), 'Répondre par e-mail');
    const trash = h('button', { type: 'button', class: 'btn danger light', onclick: async () => {
      if (!(await ask('Mettre cette demande à la corbeille ? Elle pourra être restaurée.', { ok: 'Mettre à la corbeille', danger: true }))) return;
      guarded(trash, async () => { await api(`/api/admin/requests/${r.id}`, { method: 'DELETE' }); toast('Demande mise à la corbeille.'); refreshBadges(); location.hash = '#/demandes'; });
    } }, icon('trash'), 'Corbeille');
    const line = (label, value, href) => (value ? h('div', { class: 'kv' }, h('span', null, label), href ? h('a', { href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener' }, value) : h('b', null, value)) : null);
    page(`Demande ${r.ref}`,
      head(`${REQUEST_TYPE_LABELS[r.type] || r.type} · reçue le ${fmtDate(r.createdAt)}${r.repliedAt ? ` · réponse envoyée le ${fmtDate(r.repliedAt)}` : ''}`, h('a', { class: 'btn light', href: '#/demandes' }, '← Toutes les demandes')),
      h('div', { class: 'two wide-left' },
        h('div', null,
          card('Message', h('div', null,
            r.subject ? h('p', null, h('strong', null, r.subject)) : null,
            r.message ? h('p', { class: 'pre' }, r.message) : null,
            r.fields?.length ? h('div', { class: 'fields' }, r.fields.map((f) => line(f.label, f.value))) : null)),
          card('Suivi', h('div', null, h('div', { class: 'field' }, h('label', null, 'Statut'), status), h('div', { class: 'field' }, h('label', null, 'Notes internes'), notes), h('div', { class: 'row' }, save, trash)))),
        card('Client', h('div', null,
          h('div', { class: 'client' }, h('span', { class: 'avatar big' }, (c.name || '?').slice(0, 1).toUpperCase()), h('div', null, h('strong', null, c.name), h('small', { class: 'muted block' }, r.userRequests > 1 ? `${r.userRequests} demandes envoyées` : 'Première demande'))),
          line('E-mail', c.email, `mailto:${c.email}`),
          line('Téléphone', c.phone, c.phone ? `tel:${c.phone.replace(/[^\d+]/g, '')}` : ''),
          line('Pays', c.country),
          line('Langue du site', LANG_NAMES[r.lang] || r.lang),
          line('Envoyée depuis', r.page ? pageName(r.page) : ''),
          h('div', { class: 'stack' }, reply, wa ? h('a', { class: 'btn light', href: wa, target: '_blank', rel: 'noopener' }, icon('phone'), 'Écrire sur WhatsApp') : null,
            r.user ? h('a', { class: 'btn light', href: `#/utilisateurs/${r.user}` }, icon('users'), 'Fiche utilisateur') : null),
          h('p', { class: 'muted small' }, '« Répondre par e-mail » ouvre votre messagerie avec un message d’accusé de réception déjà rédigé, que vous pouvez compléter.')))));
  }

  // ───────── Utilisateurs ─────────
  async function viewUsers(query = {}) {
    const q = { q: '', page: 1, ...query };
    const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== ''));
    const res = await api(`/api/admin/users?${params}`);
    const search = h('input', { type: 'search', placeholder: 'Rechercher (nom, e-mail, téléphone, pays)…', value: q.q });
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') viewUsers({ q: search.value.trim() }); });
    const exportBtn = h('button', { type: 'button', class: 'btn light', onclick: () => guarded(exportBtn, async () => {
      const r = await fetch('/api/admin/users/export.csv', { credentials: 'same-origin' });
      if (!r.ok) throw new Error('Export impossible.');
      const url = URL.createObjectURL(await r.blob());
      const a = h('a', { href: url, download: `utilisateurs-gnah-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }) }, icon('download'), 'Exporter (Excel)');
    const rows = res.items.map((u) => h('tr', { onclick: () => { location.hash = `#/utilisateurs/${u.id}`; } },
      h('td', null, h('div', { class: 'client' }, h('span', { class: 'avatar' }, (u.name || '?').slice(0, 1).toUpperCase()), h('div', null, h('strong', null, u.name), h('small', { class: 'muted block' }, u.email)))),
      h('td', null, u.phone || '—'), h('td', null, u.country || '—'), h('td', { class: 'num' }, nf(u.requests)),
      h('td', null, u.verifiedAt ? h('span', { class: 'badge st-done', title: u.lastLoginAt ? `Dernière connexion le ${fmtDate(u.lastLoginAt)}` : '' }, 'Activé') : h('span', { class: 'muted small' }, 'Non activé')),
      h('td', { class: 'nowrap' }, fmtDate(u.createdAt))));
    page('Utilisateurs',
      head(`${nf(res.total)} utilisateur(s) inscrit(s), dont ${nf(res.verified ?? 0)} avec l’espace client activé. L’inscription se fait depuis l’icône de compte du site ou au moment d’envoyer un formulaire ; l’espace client est activé à la première connexion par code e-mail.`, exportBtn),
      h('div', { class: 'toolbar' }, search),
      res.items.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'table clickable' }, h('thead', null, h('tr', null, h('th', null, 'Utilisateur'), h('th', null, 'Téléphone'), h('th', null, 'Pays'), h('th', { class: 'num' }, 'Demandes'), h('th', null, 'Espace client'), h('th', null, 'Inscrit le'))), h('tbody', null, rows)))
        : h('div', { class: 'empty' }, icon('users', 32), h('p', null, q.q ? 'Aucun utilisateur ne correspond.' : 'Aucun utilisateur inscrit pour le moment.')),
      res.pages > 1 ? h('div', { class: 'row pager' },
        q.page > 1 ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewUsers({ ...q, page: q.page - 1 }) }, '← Précédents') : null,
        h('span', { class: 'muted' }, `Page ${res.page} / ${res.pages}`),
        q.page < res.pages ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewUsers({ ...q, page: q.page + 1 }) }, 'Suivants →') : null) : null);
  }

  async function viewUser(id) {
    const u = await api(`/api/admin/users/${id}`);
    const line = (label, value, href) => (value ? h('div', { class: 'kv' }, h('span', null, label), href ? h('a', { href }, value) : h('b', null, value)) : null);
    page(u.name,
      head(`Inscrit le ${fmtDate(u.createdAt)} · dernière activité le ${fmtDate(u.lastSeenAt)}`, h('a', { class: 'btn light', href: '#/utilisateurs' }, '← Tous les utilisateurs')),
      h('div', { class: 'two' },
        card('Coordonnées', h('div', null,
          line('E-mail', u.email, `mailto:${u.email}`),
          line('Téléphone', u.phone, u.phone ? `tel:${u.phone.replace(/[^\d+]/g, '')}` : ''),
          line('Pays', u.country), line('Langue du site', LANG_NAMES[u.lang] || u.lang), line('Consentement donné le', fmtDate(u.consentAt)),
          line('Espace client', u.verifiedAt ? `activé le ${fmtDate(u.verifiedAt)}` : 'pas encore activé (aucune connexion par code)'),
          u.lastLoginAt ? line('Dernière connexion', `${fmtDate(u.lastLoginAt)} · ${nf(u.logins || 0)} connexion(s)`) : null,
          u.phone ? h('div', { class: 'stack' }, h('a', { class: 'btn light', href: `https://wa.me/${u.phone.replace(/[^\d]/g, '')}`, target: '_blank', rel: 'noopener' }, icon('phone'), 'Écrire sur WhatsApp')) : null)),
        card(`Demandes (${u.list.length})`, u.list.length ? h('ul', { class: 'mini-list' }, u.list.map((r) => h('li', null, h('a', { href: `#/demandes/${r.id}` },
          h('span', null, h('strong', null, REQUEST_TYPE_LABELS[r.type] || r.type), h('small', null, `${r.ref} · ${fmtDate(r.createdAt)}`)), statusBadge(r.status))))) : h('p', { class: 'muted small' }, 'Aucune demande envoyée.'))));
  }

  async function viewCollection(name) {
    const spec = COLLECTIONS[name];
    const items = await api(`/api/admin/${name}`);
    const list = h('div', { class: 'list' });
    const move = (i, delta) => guarded(null, async () => {
      const ids = items.map((x) => x.id);
      [ids[i], ids[i + delta]] = [ids[i + delta], ids[i]];
      await api(`/api/admin/${name}/reorder`, { method: 'PUT', body: { ids } });
      route();
    });
    items.forEach((doc, i) => {
      const thumb = spec.thumb ? safeImgSrc(spec.thumb(doc)) : '';
      const toggle = h('button', { type: 'button', class: 'btn light small', onclick: () => guarded(toggle, async () => {
        await api(`/api/admin/${name}/${doc.id}/active`, { method: 'PATCH', body: { active: !doc.active } });
        toast(doc.active ? 'Masqué sur le site.' : 'Affiché sur le site.');
        route();
      }) }, doc.active ? 'Masquer' : 'Afficher');
      const trash = h('button', { type: 'button', class: 'btn danger small', onclick: async () => {
        if (!(await ask('Mettre cet élément à la corbeille ? Il pourra être restauré à tout moment.', { ok: 'Mettre à la corbeille', danger: true }))) return;
        guarded(trash, async () => {
          await api(`/api/admin/${name}/${doc.id}`, { method: 'DELETE' });
          toast('Élément mis à la corbeille.');
          route();
        });
      } }, 'Corbeille');
      list.append(h('div', { class: `item${doc.active ? '' : ' off'}` },
        thumb ? h('img', { class: 'thumb', src: thumb, alt: '', loading: 'lazy' }) : h('div', { class: 'thumb' }),
        h('div', { class: 'title' }, spec.title(doc) || '(sans titre)', doc.active ? null : h('span', { class: 'badge off' }, 'masqué')),
        h('div', { class: 'actions row' },
          i > 0 ? h('button', { type: 'button', class: 'btn light small', title: 'Monter', onclick: () => move(i, -1) }, '↑') : null,
          i < items.length - 1 ? h('button', { type: 'button', class: 'btn light small', title: 'Descendre', onclick: () => move(i, 1) }, '↓') : null,
          h('a', { class: 'btn small', href: `#/${name}/${doc.id}` }, 'Modifier'),
          toggle, trash,
          h('a', { class: 'btn light small', href: `#/historique/${name}/${doc.id}` }, 'Historique'))));
    });
    const search = h('input', { type: 'search', placeholder: 'Filtrer la liste…' });
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      for (const row of list.children) row.classList.toggle('hidden', Boolean(q) && !row.textContent.toLowerCase().includes(q));
    });
    page(spec.label,
      head(`${items.length} élément(s) — l’ordre ici est celui du site. Les modifications sont en ligne en une minute au plus.`, h('a', { class: 'btn gold', href: `#/${name}/nouveau` }, icon('plus'), 'Ajouter')),
      name === 'gallery' ? galleryBatch() : null,
      items.length > 6 ? h('div', { class: 'toolbar' }, search) : null,
      items.length ? list : h('div', { class: 'empty' }, icon('grid', 32), h('p', null, 'Rien pour le moment. Cliquez sur « Ajouter ».')));
  }

  /** Galerie : envoi de plusieurs photos d'un coup, dans une même catégorie (légendes modifiables ensuite). */
  function galleryBatch() {
    const cat = h('select', null, GALLERY.map((o) => (Array.isArray(o) ? h('option', { value: o[0] }, o[1]) : h('option', { value: o }, o))));
    const files = h('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/avif', class: 'hidden' });
    const status = h('span', { class: 'muted' });
    const pick = h('button', { type: 'button', class: 'btn light', onclick: () => files.click() }, 'Ajouter plusieurs photos…');
    files.addEventListener('change', () => {
      const list = [...files.files];
      files.value = '';
      if (!list.length) return;
      guarded(pick, async () => {
        let done = 0;
        for (const f of list) {
          status.textContent = `Envoi ${done + 1} / ${list.length}…`;
          const { url, publicId } = await uploadImage('gallery', f);
          const caption = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Photo';
          await api('/api/admin/gallery', { method: 'POST', body: { cat: cat.value, src: url, srcPublicId: publicId, fr: caption } });
          done += 1;
        }
        toast(`${done} photo(s) ajoutée(s). Vous pouvez modifier les légendes.`);
        route();
      });
    });
    return h('div', { class: 'panel row' }, h('strong', null, 'Plusieurs photos :'), h('span', null, 'catégorie'), cat, pick, files, status);
  }

  async function viewItem(name, id) {
    const spec = COLLECTIONS[name];
    const doc = id === 'nouveau' ? null : await api(`/api/admin/${name}/${id}`);
    const form = itemForm(spec, doc);
    const save = h('button', { type: 'button', class: 'btn gold', onclick: () => guarded(save, async () => {
      if (videoUploads > 0) throw new Error('Envoi de la vidéo en cours : attendez la fin avant d’enregistrer.');
      const body = form.value();
      if (spec.fields.some((f) => f.type === 'video' && f.required && !body[f.key])) throw new Error('Envoyez d’abord le fichier vidéo.');
      if (doc) await api(`/api/admin/${name}/${doc.id}`, { method: 'PUT', body });
      else await api(`/api/admin/${name}`, { method: 'POST', body });
      toast('Enregistré. Le site sera à jour dans une minute au plus.');
      location.hash = `#/${name}`;
    }) }, 'Enregistrer');
    page(`${spec.label} — ${doc ? 'modifier' : 'ajouter'}`,
      h('div', { class: 'panel' }, form.el),
      h('div', { class: 'sticky-actions' }, save, h('a', { class: 'btn light', href: `#/${name}` }, 'Annuler')));
  }

  async function viewBlocks() {
    const list = await api('/api/admin/blocks');
    const known = new Map(list.map((b) => [b.key, b.updatedAt]));
    page('Textes et coordonnées',
      h('p', { class: 'muted' }, 'Textes des pages, chiffres clés et coordonnées, dans les 5 langues.'),
      h('div', { class: 'list' }, Object.entries(BLOCKS).map(([key, label]) => h('div', { class: 'item' },
        h('div', { class: 'thumb' }),
        h('div', { class: 'title' }, label, known.has(key) ? h('div', { class: 'muted' }, `Mis à jour le ${fmtDate(known.get(key))}`) : h('span', { class: 'badge off' }, 'non initialisé')),
        h('div', { class: 'actions row' },
          known.has(key) ? h('a', { class: 'btn small', href: `#/textes/${key}` }, 'Modifier') : null,
          h('a', { class: 'btn light small', href: `#/historique/block:${key}` }, 'Historique'))))));
  }

  async function viewBlock(key) {
    const block = await api(`/api/admin/blocks/${key}`);
    // Coordonnées : le champ « Téléphone fixe » est proposé même s'il n'a jamais été rempli.
    if (key === 'site' && block.data && !('phoneFixed' in block.data)) {
      const withFixed = {};
      for (const [k, v] of Object.entries(block.data)) { withFixed[k] = v; if (k === 'phone') withFixed.phoneFixed = '+221 33 838 43 50'; }
      if (!('phoneFixed' in withFixed)) withFixed.phoneFixed = '+221 33 838 43 50';
      block.data = withFixed;
    }
    // Réseaux sociaux : le champ YouTube est proposé même s'il n'a jamais été rempli.
    if (key === 'site' && block.data && typeof block.data.social === 'object' && block.data.social && !('youtube' in block.data.social)) {
      block.data.social = { youtube: '', ...block.data.social };
    }
    const editor = blockEditor(block.data);
    const save = h('button', { type: 'button', class: 'btn gold', onclick: () => guarded(save, async () => {
      await api(`/api/admin/blocks/${key}`, { method: 'PUT', body: { data: editor.value() } });
      toast('Enregistré. Le site sera à jour dans une minute au plus.');
      location.hash = '#/textes';
    }) }, 'Enregistrer');
    page(BLOCKS[key] || key, h('div', { class: 'panel' }, editor.el), h('div', { class: 'sticky-actions' }, save, h('a', { class: 'btn light', href: '#/textes' }, 'Annuler')));
  }

  async function viewTrash() {
    const sections = [];
    for (const [name, spec] of Object.entries(COLLECTIONS)) {
      const items = await api(`/api/admin/${name}?trash=1`);
      if (!items.length) continue;
      sections.push(h('h2', null, spec.label), h('div', { class: 'list' }, items.map((doc) => {
        const restore = h('button', { type: 'button', class: 'btn small', onclick: () => guarded(restore, async () => {
          await api(`/api/admin/${name}/${doc.id}/restore`, { method: 'POST' });
          toast('Élément restauré.');
          route();
        }) }, 'Restaurer');
        const thumb = spec.thumb ? safeImgSrc(spec.thumb(doc)) : '';
        return h('div', { class: 'item' },
          thumb ? h('img', { class: 'thumb', src: thumb, alt: '', loading: 'lazy' }) : h('div', { class: 'thumb' }),
          h('div', { class: 'title' }, spec.title(doc) || '(sans titre)', h('div', { class: 'muted' }, `Mis à la corbeille le ${fmtDate(doc.deletedAt)}`)),
          h('div', { class: 'actions row' }, restore));
      })));
    }
    const trashedRequests = await api('/api/admin/requests?trash=1').catch(() => ({ items: [] }));
    if (trashedRequests.items.length) {
      sections.push(h('h2', null, 'Demandes'), h('div', { class: 'list' }, trashedRequests.items.map((r) => {
        const restore = h('button', { type: 'button', class: 'btn small', onclick: () => guarded(restore, async () => {
          await api(`/api/admin/requests/${r.id}/restore`, { method: 'POST' });
          toast('Demande restaurée.');
          route();
        }) }, 'Restaurer');
        return h('div', { class: 'item' }, h('div', { class: 'thumb' }), h('div', { class: 'title' }, `${r.contact?.name || '—'} — ${REQUEST_TYPE_LABELS[r.type] || r.type}`, h('div', { class: 'muted' }, `${r.ref} · mise à la corbeille le ${fmtDate(r.deletedAt)}`)), h('div', { class: 'actions row' }, restore));
      })));
    }
    page('Corbeille',
      h('p', { class: 'muted' }, 'Les éléments retirés du site restent ici et peuvent être restaurés à tout moment. Rien n’est effacé définitivement.'),
      ...(sections.length ? sections : [h('p', null, 'La corbeille est vide.')]));
  }

  function historyTable(items, withRevert = true) {
    if (!items.length) return h('p', { class: 'muted' }, 'Aucune modification enregistrée.');
    return h('table', { class: 'table' },
      h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Rubrique'), h('th', null, 'Action'), h('th', null, 'Élément'), h('th', null, 'Par'), withRevert ? h('th', null, '') : null)),
      h('tbody', null, items.map((r) => {
        const isBlock = r.target.startsWith('block:');
        const canRevert = withRevert && (isBlock ? r.action !== 'import' : Boolean(r.docId) || r.action === 'reorder');
        const revert = h('button', { type: 'button', class: 'btn light small', onclick: async () => {
          if (!(await ask('Rétablir l’état d’avant cette modification ? L’état actuel sera lui-même gardé dans l’historique.', { ok: 'Rétablir' }))) return;
          guarded(revert, async () => {
            await api(`/api/admin/history/${r.id}/revert`, { method: 'POST' });
            toast('Version rétablie.');
            route();
          });
        } }, 'Rétablir l’état d’avant');
        return h('tr', null,
          h('td', null, fmtDate(r.createdAt)),
          h('td', null, targetLabel(r.target)),
          h('td', null, ACTION_LABELS[r.action] || r.action),
          h('td', null, r.label || ''),
          h('td', { class: 'muted' }, r.by || ''),
          withRevert ? h('td', null, canRevert ? revert : '') : null);
      })));
  }

  async function viewHistory(target, docId, pageNo = 1) {
    const params = new URLSearchParams({ page: String(pageNo) });
    if (target) params.set('target', target);
    if (docId) params.set('docId', docId);
    const res = await api(`/api/admin/history?${params}`);
    const nav = h('div', { class: 'row' },
      pageNo > 1 ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewHistory(target, docId, pageNo - 1) }, '← Plus récentes') : null,
      res.items.length === 50 ? h('button', { type: 'button', class: 'btn light small', onclick: () => viewHistory(target, docId, pageNo + 1) }, 'Plus anciennes →') : null);
    page(target ? `Historique — ${targetLabel(target)}` : 'Historique',
      h('p', { class: 'muted' }, 'Chaque modification garde une copie de l’état précédent, qui peut être rétabli.'),
      target ? h('p', null, h('a', { href: '#/historique' }, 'Voir tout l’historique')) : null,
      historyTable(res.items), h('p'), nav);
  }

  function viewBackup() {
    const download = h('button', { type: 'button', class: 'btn gold', onclick: () => guarded(download, async () => {
      const data = await api('/api/admin/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = h('a', { href: url, download: `gnah-sauvegarde-${data.exportedAt.slice(0, 10)}.json` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }) }, 'Télécharger une sauvegarde');
    const report = h('div');
    const file = h('input', { type: 'file', accept: 'application/json,.json' });
    const send = h('button', { type: 'button', class: 'btn', onclick: () => guarded(send, async () => {
      const f = file.files[0];
      if (!f) throw new Error('Choisissez d’abord un fichier.');
      if (f.size > 4.5 * 1048576) throw new Error('Fichier trop volumineux (4,5 Mo au maximum).');
      let data;
      try {
        data = JSON.parse(await f.text());
      } catch {
        throw new Error('Ce fichier n’est pas un fichier JSON valide.');
      }
      const r = await api('/api/admin/import', { method: 'POST', body: { data } });
      const lines = [h('p', null, `${r.added} élément(s) ajouté(s), ${r.ignored} déjà présent(s) — rien n’a été remplacé.`)];
      if (r.settings) {
        lines.push(h('p', null, 'Anciens paramètres trouvés (ils n’étaient pas publiés sur le site) ; recopiez-les dans « Textes et coordonnées » si besoin :'),
          h('ul', null, Object.entries(r.settings).map(([k, v]) => h('li', null, `${KEY_LABELS[k] || k} : ${v}`))));
      }
      if (r.errors?.length) lines.push(h('p', null, 'Éléments non importés :'), h('ul', null, r.errors.map((e) => h('li', null, e))));
      report.replaceChildren(h('div', { class: r.errors?.length ? 'notice' : 'notice ok' }, lines));
    }) }, 'Importer');
    page('Sauvegarde et import',
      h('div', { class: 'panel' }, h('h2', null, 'Sauvegarder'), h('p', { class: 'muted' }, 'Fichier contenant tout le contenu du site, corbeille comprise (jamais les mots de passe). Conservez-le en lieu sûr.'), download),
      h('div', { class: 'panel' }, h('h2', null, 'Importer'),
        h('p', { class: 'muted' }, 'Accepte une sauvegarde de cette administration, ou le fichier « gnah-ancien-tableau-de-bord.json » téléchargé depuis groupendoyeafrica.com/admin sur l’appareil utilisé avec l’ancien tableau de bord. Seuls les éléments absents sont ajoutés : rien n’est remplacé ni supprimé.'),
        h('div', { class: 'row' }, file, send), h('p'), report));
  }

  function viewAccount() {
    const cur = h('input', { type: 'password', autocomplete: 'current-password' });
    const n1 = h('input', { type: 'password', autocomplete: 'new-password' });
    const n2 = h('input', { type: 'password', autocomplete: 'new-password' });
    const save = h('button', { type: 'button', class: 'btn gold', onclick: () => guarded(save, async () => {
      if (n1.value !== n2.value) throw new Error('Les deux nouveaux mots de passe ne correspondent pas.');
      const r = await api('/api/auth/password', { method: 'PUT', body: { currentPassword: cur.value, newPassword: n1.value } });
      state.csrf = r.csrfToken;
      cur.value = n1.value = n2.value = '';
      toast('Mot de passe modifié. Les autres sessions ont été déconnectées.');
    }) }, 'Changer le mot de passe');
    page('Mot de passe', h('div', { class: 'panel' },
      h('p', { class: 'muted' }, 'Au moins 12 caractères, avec majuscules, minuscules, chiffres et symboles.'),
      h('div', { class: 'field' }, h('label', null, 'Mot de passe actuel'), cur),
      h('div', { class: 'field' }, h('label', null, 'Nouveau mot de passe'), n1),
      h('div', { class: 'field' }, h('label', null, 'Confirmer le nouveau mot de passe'), n2),
      save));
  }

  // ───────── Navigation ─────────
  async function route() {
    if (!$main) return;
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    document.body.classList.remove('menu-open');
    for (const el of $side.querySelectorAll('.side-link[data-key]')) el.classList.toggle('on', el.dataset.key === (parts[0] || ''));
    const [section, a, b] = parts;
    if ($title) $title.textContent = TITLES[section || ''] || 'Administration';
    await guarded(null, async () => {
      if (!section) return viewDashboard();
      if (section === 'statistiques') return viewStats();
      if (section === 'demandes') return a ? viewRequest(a) : viewRequests();
      if (section === 'utilisateurs') return a ? viewUser(a) : viewUsers();
      if (section === 'textes') return a && BLOCKS[a] ? viewBlock(a) : viewBlocks();
      if (section === 'corbeille') return viewTrash();
      if (section === 'historique') return viewHistory(a, b);
      if (section === 'sauvegarde') return viewBackup();
      if (section === 'compte') return viewAccount();
      if (COLLECTIONS[section]) return a ? viewItem(section, a) : viewCollection(section);
      location.hash = '#/';
      return undefined;
    });
  }

  async function start() {
    const cfg = await api('/api/admin/config').catch(() => null);
    if (cfg?.siteOrigin) state.siteOrigin = cfg.siteOrigin;
    const site = await api('/api/admin/blocks/site').catch(() => null);
    if (site?.data) state.contact = site.data;
    shell();
    await route();
  }

  window.addEventListener('hashchange', route);

  // Reprise de session après un rechargement de page.
  (async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (!res.ok) return showLogin();
      const me = await res.json();
      state.csrf = me.csrfToken;
      state.email = me.admin.email;
      return start();
    } catch {
      return showLogin('Serveur injoignable. Réessayez dans un instant.');
    }
  })();
})();
