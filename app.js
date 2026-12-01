'use strict';
/* ============ utilidades ============ */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const brl = (v) => BRL.format(Number(v) || 0);
const brl0 = (v) => 'R$ ' + NUM.format(Math.round(Number(v) || 0));
const pct = (v) => (isFinite(v) ? Math.round(v) : 0) + '%';
const cents = (v) => Math.round((Number(v) || 0) * 100);
const fromCents = (c) => Math.round(c) / 100;
const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

// "1.234,56" | "1234.56" | "1234,5" -> 1234.56
function parseMoney(str) {
  if (typeof str === 'number') return str;
  let s = String(str || '').replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, ''); // 1.500 = mil e quinhentos
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
const moneyInput = (v) => (v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

/* ---- datas (sempre em horário local, sem UTC) ---- */
const pad = (n) => String(n).padStart(2, '0');
function hoje() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const ymOf = (dateStr) => String(dateStr).slice(0, 7);
function ymAdd(ym, n) {
  let [y, m] = ym.split('-').map(Number);
  m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${y}-${pad(m)}`;
}
const ymDiff = (a, b) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return (ya - yb) * 12 + (ma - mb); };
const comp = (ym) => ym + '-01';
const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ymLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MESES[m - 1]} ${y}`; };
const ymShort = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MES3[m - 1]}/${String(y).slice(2)}`; };
function dayLabel(d) {
  const [y, m, dd] = d.split('-').map(Number);
  const dt = new Date(y, m - 1, dd);
  const wd = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  if (d === hoje()) return 'hoje · ' + wd;
  return `${dd} de ${MESES[m - 1]} · ${wd}`;
}
const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };

/* Em qual mês a parcela k (0 = 1ª) de uma compra no cartão vai ser paga */
function competenciaCartao(dataCompra, cartao, k = 0) {
  const [y, m, d] = dataCompra.split('-').map(Number);
  let ym = `${y}-${pad(m)}`;
  if (!cartao) return comp(ymAdd(ym, k));
  const fech = Math.min(cartao.dia_fechamento, daysIn(ym));
  if (d >= fech) ym = ymAdd(ym, 1);                 // comprou no dia do fechamento ou depois -> próxima fatura
  if (cartao.dia_vencimento <= cartao.dia_fechamento) ym = ymAdd(ym, 1); // vence no mês seguinte ao fechamento
  return comp(ymAdd(ym, k));
}

/* Divide um valor em N parcelas (centavos que sobram vão na 1ª) */
function dividirParcelas(total, n) {
  const c = cents(total);
  const base = Math.floor(c / n);
  const resto = c - base * n;
  return Array.from({ length: n }, (_, i) => fromCents(base + (i === 0 ? resto : 0)));
}

/* comprime a foto do comprovante antes de enviar (economiza espaço) */
async function comprimirImagem(file, max = 1600, q = 0.78, forcar = false) {
  if (!file || !file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * r), h = Math.round(bmp.height * r);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', q));
    if (!blob || (!forcar && blob.size > file.size)) return file;
    return new File([blob], (file.name || 'foto').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch (e) { return file; }
}

function toast(msg, tipo = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  if (typeof tipo === 'number') tipo = 'ok';
  const erro = tipo === 'err' || /^(Informe|Escolha|Dê |Os dias|Arquivo|Crie |Ainda não)/.test(msg);
  const d = document.createElement('div'); d.className = 'toast' + (erro ? ' err' : '');
  d.innerHTML = icon(erro ? 'alert' : 'check') + '<span>' + esc(msg) + '</span>';
  box.appendChild(d);
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 380); }, erro ? 4600 : 2800);
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

/* ---- ícones (traço 2px) ---- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  pie: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  clip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>',
  alert: '<path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  repeat: '<path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9a2 2 0 0 0-1.8-1H11a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-2a2 2 0 0 1-1.8-1M12 6.5v1.5M12 16v1.5"/>',
  trendUp: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  trendDown: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
  bars: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  piggy: '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><circle cx="16" cy="11" r=".5"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11"/>',
};
const icon = (name, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[name] || ''}</svg>`;

const LOGOS = (n) => `<svg width="${n}" height="${n}" viewBox="0 0 34 34" aria-hidden="true"><defs><linearGradient id="lg${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a2a"/><stop offset="1" stop-color="#e2540a"/></linearGradient></defs><rect width="34" height="34" rx="9" fill="url(#lg${n})"/><path d="M7 23.5 13.5 17l4.5 4 8.5-9" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M21.5 12h5v5" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const LOGO = LOGOS(38);

/* ---- classes de gasto ---- */
const CLASSES = {
  essencial: { nome: 'Essencial', cor: 'var(--c-essencial)', tag: 'c', nb: 'c', sg: 'ess', desc: 'Sem isso a casa não funciona' },
  importante: { nome: 'Importante', cor: 'var(--c-importante)', tag: 'v', nb: 'v', sg: 'imp', desc: 'Necessário, mas dá para controlar' },
  superfluo: { nome: 'Supérfluo', cor: 'var(--c-superfluo)', tag: '', nb: '', sg: 'sup', desc: 'Desnecessário — dá para cortar' },
};
const CLASSE_KEYS = ['essencial', 'importante', 'superfluo'];
const FORMAS = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', dinheiro: 'Dinheiro', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro' };

/* ============ camada de dados ============ */
function traduzErro(e) {
  const code = String((e && e.code) || '');
  const m = String((e && e.message) || e || '');
  const porCodigo = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'Não existe conta com esse e-mail. Toque em "Criar conta".',
    'auth/email-already-in-use': 'Este e-mail já tem conta. Use "Entrar".',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/missing-password': 'Digite a senha.',
    'auth/too-many-requests': 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
    'auth/network-request-failed': 'Sem internet ou sem conexão com o Firebase.',
    'auth/operation-not-allowed': 'O login por e-mail/senha não está ativado no Firebase (Authentication → Sign-in method → Email/Password).',
    'auth/admin-restricted-operation': 'A criação de contas está bloqueada no Firebase.',
    'auth/api-key-not-valid': 'A configuração do Firebase (config.js) está errada.',
    'auth/invalid-api-key': 'A configuração do Firebase (config.js) está errada.',
    'auth/configuration-not-found': 'O Authentication ainda não foi ativado no Firebase.',
    'permission-denied': 'Sem permissão: este e-mail não está liberado nas regras do Firestore.',
    'unavailable': 'Sem conexão com o Firebase. Confira a internet.',
    'resource-exhausted': 'A cota grátis do Firebase de hoje acabou. Amanhã volta ao normal.',
    'invalid-argument': 'Dado inválido ao salvar.',
  };
  for (const [k, v] of Object.entries(porCodigo)) if (code === k || code.endsWith('/' + k)) return v;
  if (/api-key-not-valid|invalid-api-key/i.test(m)) return porCodigo['auth/invalid-api-key'];
  if (/permission|insufficient permissions/i.test(m)) return porCodigo['permission-denied'];
  if (/failed to fetch|network|offline/i.test(m)) return porCodigo.unavailable;
  if (/exceeds the maximum allowed size|longer than 1048487 bytes/i.test(m)) return 'Comprovante grande demais. Tente uma foto com menos zoom ou um print.';
  return m.replace(/^Firebase:\s*/, '') || 'Algo deu errado.';
}

/* tira campos undefined (o Firestore não aceita) */
const limpa = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/* arquivo -> data URL (foto comprimida até caber num documento do Firestore) */
const LIMITE_ARQ = 700 * 1024;
const lerDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
async function arquivoParaDataURL(file) {
  if (file.type === 'application/pdf') {
    if (file.size > LIMITE_ARQ) throw new Error('PDF grande demais (máx. 700 KB). Mande uma foto ou um print do comprovante.');
    return { data: await lerDataURL(file), ext: 'pdf', tipo: file.type };
  }
  for (const [max, q] of [[1400, 0.72], [1200, 0.65], [1000, 0.6], [800, 0.55], [640, 0.5]]) {
    const f = await comprimirImagem(file, max, q, true);
    if (f.type.startsWith('image/') && f.size <= LIMITE_ARQ) return { data: await lerDataURL(f), ext: 'jpg', tipo: f.type };
  }
  throw new Error('Não consegui reduzir essa imagem. Tente tirar a foto de novo ou mande um print.');
}
async function dataURLParaObjeto(dataUrl) { const b = await (await fetch(dataUrl)).blob(); return URL.createObjectURL(b); }

class FireDB {
  constructor(cfg) {
    this.demo = false; this.unsubs = [];
    this.app = firebase.apps.length ? firebase.app() : firebase.initializeApp(cfg);
    this.auth = firebase.auth();
    this.fs = firebase.firestore();
    if (window.FIN_EMULADOR) {
      this.auth.useEmulator(window.FIN_EMULADOR.auth, { disableWarnings: true });
      this.fs.useEmulator(window.FIN_EMULADOR.host, window.FIN_EMULADOR.porta);
    } else {
      this.fs.enablePersistence({ synchronizeTabs: true }).catch(() => {}); // funciona mesmo com internet ruim
    }
  }
  _u(x) { return x ? { id: x.uid, email: x.email, nome: x.displayName || '' } : null; }
  user() { return new Promise((res) => { const off = this.auth.onAuthStateChanged((x) => { off(); res(this._u(x)); }); }); }
  async signIn(email, senha) { const r = await this.auth.signInWithEmailAndPassword(email, senha); return this._u(r.user); }
  async signUp(email, senha, nome) {
    const r = await this.auth.createUserWithEmailAndPassword(email, senha);
    if (nome) await r.user.updateProfile({ displayName: nome }).catch(() => {});
    return { user: { ...this._u(r.user), nome: nome || '' }, session: true };
  }
  async signOut() { this.unsubs.forEach((u) => u()); this.unsubs = []; await this.auth.signOut(); }
  async resetSenha(email) { this.auth.languageCode = 'pt'; await this.auth.sendPasswordResetEmail(email); }

  col(t) { return this.fs.collection(t); }
  _q(t, opts = {}) {
    let q = this.col(t);
    if (opts.gte) for (const [c, v] of Object.entries(opts.gte)) q = q.where(c, '>=', v);
    if (opts.eq) for (const [c, v] of Object.entries(opts.eq)) q = q.where(c, '==', v);
    if (opts.gte && opts.order) q = q.orderBy(opts.order); // ordenação só junto com filtro do mesmo campo
    return q;
  }
  _docs(snap) { return snap.docs.map((d) => ({ ...d.data(), id: d.id })); }
  async all(t, opts = {}) { return this._docs(await this._q(t, opts).get()); }
  listen(t, opts, cb, onErr) {
    const un = this._q(t, opts).onSnapshot((s) => cb(this._docs(s)), onErr);
    this.unsubs.push(un); return un;
  }
  async insert(t, rows) {
    const arr = Array.isArray(rows) ? rows : [rows];
    const b = this.fs.batch(); const me = this.auth.currentUser ? this.auth.currentUser.uid : null;
    const out = arr.map((r) => {
      const ref = this.col(t).doc();
      const row = limpa({ criado_em: new Date().toISOString(), criado_por: me, ...r });
      b.set(ref, row); return { ...row, id: ref.id };
    });
    await b.commit(); return out;
  }
  async upsert(t, rows, key) {
    const b = this.fs.batch();
    for (const r of Array.isArray(rows) ? rows : [rows]) b.set(this.col(t).doc(String(r[key])), limpa(r));
    await b.commit(); return rows;
  }
  async update(t, id, patch) { const p = limpa(patch); delete p.id; await this.col(t).doc(id).update(p); return [{ ...p, id }]; }
  async updateWhere(t, col, val, patch) {
    const s = await this.col(t).where(col, '==', val).get();
    const p = limpa(patch); delete p.id;
    const b = this.fs.batch(); s.docs.forEach((d) => b.update(d.ref, p)); await b.commit();
    return s.docs.map((d) => ({ ...d.data(), ...p, id: d.id }));
  }
  async updateMembro(uid, patch) { await this.col('membros').doc(uid).set(limpa(patch), { merge: true }); }
  async remove(t, ids) { const b = this.fs.batch(); ids.forEach((id) => b.delete(this.col(t).doc(id))); await b.commit(); }
  async removeWhere(t, col, val) {
    const s = await this.col(t).where(col, '==', val).get();
    const b = this.fs.batch(); s.docs.forEach((d) => b.delete(d.ref)); await b.commit();
  }
  async garantirMembro(user) {
    const ref = this.col('membros').doc(user.id);
    const s = await ref.get(); // falha com permission-denied se o e-mail não estiver nas regras
    if (!s.exists) await ref.set({ nome: user.nome || user.email.split('@')[0], email: user.email, criado_em: new Date().toISOString() });
  }
  /* comprovantes ficam no próprio Firestore (plano grátis) */
  async upload(file) {
    const { data, ext, tipo } = await arquivoParaDataURL(file);
    const ref = this.col('comprovantes').doc();
    await ref.set({ data, tipo, criado_em: new Date().toISOString(), criado_por: this.auth.currentUser.uid });
    return `fs:${ref.id}.${ext}`;
  }
  _idArq(path) { return String(path).replace(/^fs:/, '').replace(/\.\w+$/, ''); }
  async fileUrl(path) {
    const s = await this.col('comprovantes').doc(this._idArq(path)).get();
    if (!s.exists) throw new Error('Comprovante não encontrado.');
    return dataURLParaObjeto(s.data().data);
  }
  async removeFiles(paths) { const b = this.fs.batch(); paths.forEach((p) => b.delete(this.col('comprovantes').doc(this._idArq(p)))); await b.commit(); }
}

/* Banco em memória — usado no modo demonstração */
class DemoDB {
  constructor(seed) { this.demo = true; this.t = seed.tables; this.me = seed.user; this.files = {}; }
  async user() { return this.me; }
  async signIn() { return this.me; }
  async signUp() { return { user: this.me, session: true }; }
  async signOut() { location.href = location.pathname; }
  async resetSenha() {}
  async garantirMembro() {}
  _rows(table) { return (this.t[table] = this.t[table] || []); }
  async all(table, opts = {}) {
    let r = this._rows(table).slice();
    if (opts.gte) for (const [c, v] of Object.entries(opts.gte)) r = r.filter((x) => x[c] >= v);
    if (opts.eq) for (const [c, v] of Object.entries(opts.eq)) r = r.filter((x) => x[c] === v);
    return JSON.parse(JSON.stringify(r));
  }
  async insert(table, rows) {
    const arr = (Array.isArray(rows) ? rows : [rows]).map((r) => limpa({ id: uid(), criado_em: new Date().toISOString(), criado_por: this.me.id, ...r }));
    this._rows(table).push(...arr); return JSON.parse(JSON.stringify(arr));
  }
  async upsert(table, rows, key) {
    for (const r of Array.isArray(rows) ? rows : [rows]) {
      const ex = this._rows(table).find((x) => x[key] === r[key]);
      if (ex) Object.assign(ex, r); else this._rows(table).push({ id: String(r[key]), ...r });
    }
    return rows;
  }
  async update(table, id, patch) { const r = this._rows(table).find((x) => x.id === id); if (r) Object.assign(r, patch); return [{ ...r }]; }
  async updateWhere(table, col, val, patch) { const rs = this._rows(table).filter((x) => x[col] === val); rs.forEach((r) => Object.assign(r, patch)); return rs.map((r) => ({ ...r })); }
  async updateMembro(userId, patch) { const r = this._rows('membros').find((x) => x.id === userId); if (r) Object.assign(r, patch); }
  async remove(table, ids) { this.t[table] = this._rows(table).filter((x) => !ids.includes(x.id)); }
  async removeWhere(table, col, val) { this.t[table] = this._rows(table).filter((x) => x[col] !== val); }
  async upload(file) { const p = 'demo/' + uid(); this.files[p] = URL.createObjectURL(file); return p; }
  async fileUrl(path) { return this.files[path] || 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560"><rect width="400" height="560" fill="#1b1726"/><text x="200" y="270" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#f6f3fb">Comprovante</text><text x="200" y="300" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#bdb6cc">(exemplo da demonstração)</text></svg>'); }
  async removeFiles(paths) { paths.forEach((p) => delete this.files[p]); }
}

/* categorias que já vêm prontas na primeira vez */
const CATS_PADRAO = [
  ['Moradia (aluguel/prestação)', 'despesa', 'essencial', '🏠', 1], ['Energia, água e gás', 'despesa', 'essencial', '💡', 2],
  ['Internet e celular', 'despesa', 'essencial', '📶', 3], ['Mercado', 'despesa', 'essencial', '🛒', 4],
  ['Transporte e combustível', 'despesa', 'essencial', '⛽', 5], ['Saúde e farmácia', 'despesa', 'essencial', '💊', 6],
  ['Educação', 'despesa', 'essencial', '📚', 7], ['Dívidas e empréstimos', 'despesa', 'essencial', '🧾', 8],
  ['Roupas e calçados', 'despesa', 'importante', '👕', 10], ['Manutenção (casa/veículo)', 'despesa', 'importante', '🔧', 11],
  ['Cuidados pessoais', 'despesa', 'importante', '💇', 12], ['Família e presentes', 'despesa', 'importante', '🎁', 13],
  ['Pets', 'despesa', 'importante', '🐾', 14],
  ['Delivery e lanches', 'despesa', 'superfluo', '🍔', 20], ['Restaurantes e bares', 'despesa', 'superfluo', '🍽️', 21],
  ['Lazer e passeios', 'despesa', 'superfluo', '🎉', 22], ['Assinaturas e streaming', 'despesa', 'superfluo', '📺', 23],
  ['Compras por impulso', 'despesa', 'superfluo', '🛍️', 24], ['Outros supérfluos', 'despesa', 'superfluo', '✨', 25],
  ['Salário', 'receita', null, '💼', 30], ['Renda extra', 'receita', null, '💰', 31], ['Outras entradas', 'receita', null, '➕', 32],
];
async function criarDadosIniciais() {
  const cfg = await S.db.all('config');
  if (cfg.some((c) => c.chave === 'inicial')) return;
  await S.db.insert('categorias', CATS_PADRAO.map(([nome, tipo, classe, icone, ordem]) => ({ nome, tipo, classe, icone, ordem, orcamento: 0, ativo: true })));
  await S.db.insert('metas', [
    { nome: 'Reserva de emergência', tipo: 'reserva', valor_alvo: 0, icone: '🛟', ordem: 1, ativo: true },
    { nome: 'Dinheiro para investir', tipo: 'investimento', valor_alvo: 0, icone: '🚀', ordem: 2, ativo: true },
  ]);
  await S.db.upsert('config', [
    { chave: 'limites', valor: { essencial: 50, importante: 15, superfluo: 15, guardar: 20 } },
    { chave: 'meses_reserva', valor: 6 }, { chave: 'inicial', valor: new Date().toISOString() },
  ], 'chave');
}

/* ============ estado e cálculos ============ */
const S = {
  db: null, user: null, membros: [], cats: [], cartoes: [], metas: [], movs: [], lanc: [],
  cfg: { limites: { essencial: 50, importante: 15, superfluo: 15, guardar: 20 }, meses_reserva: 6 },
  mes: ymOf(hoje()), view: 'painel', loadedFrom: null, _lancOld: [],
  filtros: { tipo: 'todos', classe: '', quem: '', q: '', cat: '' },
};

/* atualiza a lista local sem duplicar (o tempo real do Firebase também atualiza) */
function putLocal(key, rows) {
  for (const r of rows) { const i = S[key].findIndex((x) => x.id === r.id); if (i >= 0) S[key][i] = { ...S[key][i], ...r }; else S[key].push(r); }
}
function dropLocal(key, pred) { S[key] = S[key].filter((x) => !pred(x)); if (key === 'lanc') S._lancOld = S._lancOld.filter((x) => !pred(x)); }
const catById = (id) => S.cats.find((c) => c.id === id);
const cartaoById = (id) => S.cartoes.find((c) => c.id === id);
const membroNome = (id) => { const m = S.membros.find((x) => x.user_id === id); return m ? (m.nome || m.email || '').split(' ')[0] : ''; };
const classeDe = (l) => l.classe || (catById(l.categoria_id) || {}).classe || 'importante';
const lancDoMes = (ym) => S.lanc.filter((l) => l.competencia.slice(0, 7) === ym);
const movsDoMes = (ym) => S.movs.filter((m) => m.data.slice(0, 7) === ym);
const aReceber = (ym) => S.lanc.filter((l) => l.receber && !l.recebido_em && (!ym || l.competencia.slice(0, 7) <= ym));
const saldoMeta = (id) => fromCents(sum(S.movs.filter((m) => m.meta_id === id), (m) => cents(m.valor)));

function resumo(ym) {
  const ls = lancDoMes(ym);
  const r = { renda: 0, gastos: 0, porClasse: { essencial: 0, importante: 0, superfluo: 0 }, porCat: {}, n: ls.length, credito: 0, receber: 0 };
  for (const l of ls) {
    const v = cents(l.valor);
    if (l.tipo === 'receita') { r.renda += v; continue; }
    if (l.receber) { r.receber += v; continue; } // emprestado: vai voltar, não é gasto do casal
    r.gastos += v;
    r.porClasse[classeDe(l)] += v;
    const k = l.categoria_id || 'sem';
    r.porCat[k] = (r.porCat[k] || 0) + v;
    if (l.forma_pagamento === 'credito') r.credito += v;
  }
  const ms = movsDoMes(ym);
  r.aportes = sum(ms.filter((m) => m.valor > 0), (m) => cents(m.valor));
  r.resgates = -sum(ms.filter((m) => m.valor < 0), (m) => cents(m.valor));
  r.guardado = r.aportes - r.resgates;
  r.saldo = r.renda - r.gastos;
  r.livre = r.saldo - r.guardado;
  // converte para reais
  for (const k of ['renda', 'gastos', 'credito', 'receber', 'aportes', 'resgates', 'guardado', 'saldo', 'livre']) r[k] = fromCents(r[k]);
  for (const k of CLASSE_KEYS) r.porClasse[k] = fromCents(r.porClasse[k]);
  for (const k in r.porCat) r.porCat[k] = fromCents(r.porCat[k]);
  r.temDados = r.n > 0 || ms.length > 0;
  return r;
}

/* meses anteriores que têm lançamentos (até n) */
function mesesAnteriores(ym, n) {
  const out = [];
  for (let i = 1; i <= 24 && out.length < n; i++) {
    const m = ymAdd(ym, -i);
    if (S.loadedFrom && m < S.loadedFrom) break;
    if (lancDoMes(m).length) out.push(m);
  }
  return out;
}

function custoDeVida(ym) {
  let ms = mesesAnteriores(ym, 3);
  if (!ms.length) ms = [ym];
  const vals = ms.map((m) => { const r = resumo(m); return r.porClasse.essencial + r.porClasse.importante; });
  return { valor: sum(vals) / vals.length, meses: ms.length };
}
function rendaMedia(ym) {
  const ms = [ym, ...mesesAnteriores(ym, 2)];
  const vals = ms.map((m) => resumo(m).renda).filter((v) => v > 0);
  return vals.length ? sum(vals) / vals.length : 0;
}

/* parcelas de cartão já lançadas para meses futuros */
function comprometidoFuturo(ym, n = 12) {
  return Array.from({ length: n }, (_, i) => {
    const m = ymAdd(ym, i + 1);
    const v = sum(lancDoMes(m).filter((l) => l.tipo === 'despesa' && l.forma_pagamento === 'credito'), (l) => l.valor);
    return { ym: m, valor: v };
  });
}

/* ---------- "Onde estamos errando" ---------- */
function insights(ym) {
  const r = resumo(ym);
  const L = S.cfg.limites;
  const A = [];
  const isAtual = ym === ymOf(hoje());
  const renda = r.renda;

  if (!r.n) {
    A.push({ n: 'info', t: 'Nenhum lançamento neste mês', d: 'Comece lançando os salários e os gastos do mês. O painel se monta sozinho.' });
    return A;
  }
  if (renda <= 0) {
    A.push({ n: 'warning', t: 'Faltam as receitas do mês', d: 'Lance os salários (marque "repete todo mês") para o painel calcular quanto da renda vai para cada tipo de gasto.' });
  }
  if (renda > 0 && r.gastos > renda) {
    A.push({ n: 'critical', v: '−' + brl0(r.gastos - renda), t: 'Gastaram mais do que ganharam', d: `Os gastos passaram a renda em ${brl(r.gastos - renda)}. Esse dinheiro está saindo de reserva, cartão ou empréstimo.` });
  }
  if (renda > 0) {
    const sup = (r.porClasse.superfluo / renda) * 100;
    if (sup > L.superfluo) {
      const exc = r.porClasse.superfluo - (renda * L.superfluo) / 100;
      A.push({ n: sup > L.superfluo * 1.5 ? 'critical' : 'serious', v: pct(sup), t: `Supérfluos em ${pct(sup)} da renda`, d: `A meta é até ${L.superfluo}%. Passaram ${brl(exc)} do limite — esse é o primeiro lugar para cortar.`, tag: 'Supérfluo' });
    }
    const ess = (r.porClasse.essencial / renda) * 100;
    if (ess > L.essencial) {
      A.push({ n: 'warning', v: pct(ess), t: `Contas essenciais em ${pct(ess)} da renda`, d: `O ideal é até ${L.essencial}%. Vale renegociar contas fixas (internet, plano de celular, energia) ou rever moradia/transporte.`, tag: 'Essencial' });
    }
    const imp = (r.porClasse.importante / renda) * 100;
    if (imp > L.importante) {
      A.push({ n: 'warning', v: pct(imp), t: `Gastos importantes em ${pct(imp)} da renda`, d: `O limite combinado é ${L.importante}%. Roupas, manutenção e presentes podem ser planejados para outro mês.`, tag: 'Importante' });
    }
  }
  // categorias acima do orçamento
  const estouradas = S.cats.filter((c) => c.tipo === 'despesa' && Number(c.orcamento) > 0 && (r.porCat[c.id] || 0) > Number(c.orcamento))
    .map((c) => ({ c, gasto: r.porCat[c.id], p: (r.porCat[c.id] / c.orcamento) * 100 }))
    .sort((a, b) => b.gasto - b.c.orcamento - (a.gasto - a.c.orcamento));
  for (const x of estouradas.slice(0, 3)) {
    A.push({ n: x.p > 120 ? 'serious' : 'warning', v: pct(x.p), t: `${x.c.icone} ${x.c.nome} passou do orçamento`, d: `${brl(x.gasto)} de ${brl(x.c.orcamento)} (${pct(x.p)}). Excesso de ${brl(x.gasto - x.c.orcamento)}.`, tag: CLASSES[x.c.classe] ? CLASSES[x.c.classe].nome : '' });
  }
  // subiu muito em relação à média
  const ant = mesesAnteriores(ym, 3);
  if (ant.length) {
    const subidas = [];
    for (const c of S.cats.filter((c) => c.tipo === 'despesa' && c.classe !== 'essencial')) {
      const atual = r.porCat[c.id] || 0;
      const media = sum(ant.map((m) => resumo(m).porCat[c.id] || 0)) / ant.length;
      if (media > 0 && atual > media * 1.3 && atual - media >= 80 && !estouradas.find((e) => e.c.id === c.id)) subidas.push({ c, atual, media });
    }
    subidas.sort((a, b) => (b.atual - b.media) - (a.atual - a.media));
    for (const s of subidas.slice(0, 2)) {
      A.push({ n: 'warning', v: '+' + pct(((s.atual - s.media) / s.media) * 100), t: `${s.c.icone} ${s.c.nome} subiu ${pct(((s.atual - s.media) / s.media) * 100)}`, d: `${brl(s.atual)} este mês contra média de ${brl(s.media)} nos meses anteriores (+${brl(s.atual - s.media)}).` });
    }
  }
  // efeito formiguinha
  const peq = lancDoMes(ym).filter((l) => l.tipo === 'despesa' && !l.receber && classeDe(l) === 'superfluo' && l.valor < 50 && l.parcelas <= 1);
  if (peq.length >= 6) {
    A.push({ n: 'warning', v: String(peq.length), t: `${peq.length} gastos pequenos supérfluos somaram ${brl(sum(peq, (l) => l.valor))}`, d: 'Lanches, cafés e “só um pouquinho” parecem nada, mas juntos pesam. Combinem um valor semanal para isso.' });
  }
  // parcelas comprometendo o próximo mês
  const prox = comprometidoFuturo(ym, 1)[0].valor;
  const rm = rendaMedia(ym);
  if (rm > 0 && prox > 0) {
    const p = (prox / rm) * 100;
    if (p >= 15) A.push({ n: p >= 30 ? 'serious' : 'warning', v: pct(p), t: `${pct(p)} da renda de ${ymLabel(ymAdd(ym, 1)).split(' ')[0]} já está no cartão`, d: `Já existem ${brl(prox)} em parcelas/fatura para o mês que vem. Evitem novas compras parceladas até baixar.` });
  }
  // guardou?
  if (renda > 0) {
    const g = (r.guardado / renda) * 100;
    if (g >= L.guardar) A.push({ n: 'good', v: pct(g), t: `Guardaram ${pct(g)} da renda`, d: `Acima da meta de ${L.guardar}%. É assim que a reserva e o dinheiro para investir crescem.` });
    else if (r.livre > 0 && (isAtual || ym < ymOf(hoje()))) A.push({ n: 'info', v: brl0(r.livre), t: `Sobrou ${brl(r.livre)} que ainda não foi guardado`, d: `Meta: guardar ${L.guardar}% da renda (${brl((renda * L.guardar) / 100)}). Dinheiro parado na conta costuma sumir — movam para a reserva.`, act: 'guardar-sobra' });
    else if (r.guardado <= 0 && r.saldo <= 0) A.push({ n: 'serious', v: '0%', t: 'Nada foi guardado este mês', d: `Para chegar na meta de ${L.guardar}%, seria preciso guardar ${brl((renda * L.guardar) / 100)}.` });
  }
  // dinheiro emprestado que ainda não voltou
  for (const l of aReceber(ym).slice(0, 3)) {
    A.push({ n: 'info', v: brl0(l.valor), t: `A receber${l.devedor ? ' de ' + l.devedor : ''}`, d: `${l.descricao || 'Valor emprestado'} · saiu em ${fmtDate(l.data)}. Não entra nos gastos de vocês.`, act: 'recebi', id: l.id });
  }
  if (!A.some((a) => a.n !== 'good' && a.n !== 'info')) {
    A.push({ n: 'good', t: 'Nenhum exagero encontrado', d: 'Todos os tipos de gasto estão dentro dos limites combinados. Continuem assim!' });
  }
  const ord = { critical: 0, serious: 1, warning: 2, info: 3, good: 4 };
  return A.sort((a, b) => ord[a.n] - ord[b.n]);
}

/* quanto dá para economizar */
function potencialEconomia(ym) {
  const r = resumo(ym);
  const corteSup = r.porClasse.superfluo * 0.5;
  let excessoOrc = 0;
  for (const c of S.cats) {
    if (c.tipo === 'despesa' && c.classe !== 'superfluo' && Number(c.orcamento) > 0) excessoOrc += Math.max(0, (r.porCat[c.id] || 0) - c.orcamento);
  }
  return { corteSup, excessoOrc, total: corteSup + excessoOrc };
}

function metaReserva() { return S.metas.find((m) => m.tipo === 'reserva' && m.ativo !== false); }
function metaInvest() { return S.metas.find((m) => m.tipo === 'investimento' && m.ativo !== false); }

/* ============ gráficos neon (mesmo padrão da Gestão Patrimonial) ============
   barras com degradê + brilho que crescem ao abrir a página, linhas que se desenham,
   rosca que se preenche e números que contam até o valor */
const GRAD_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<linearGradient id="go" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffa357"/><stop offset=".35" stop-color="#ff7a1a"/><stop offset="1" stop-color="#ea6418" stop-opacity=".5"/></linearGradient>
<linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7eeaf9"/><stop offset=".35" stop-color="#22c5e0"/><stop offset="1" stop-color="#0aa2c0" stop-opacity=".5"/></linearGradient>
<linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bbf7d0"/><stop offset=".35" stop-color="#4ade80"/><stop offset="1" stop-color="#16a34a" stop-opacity=".5"/></linearGradient>
<linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cbbcff"/><stop offset=".35" stop-color="#8b62f2"/><stop offset="1" stop-color="#6d3fe0" stop-opacity=".5"/></linearGradient>
<linearGradient id="ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a1a" stop-opacity=".32"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></linearGradient>
<linearGradient id="ac" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee" stop-opacity=".3"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient>
<linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ade80" stop-opacity=".3"/><stop offset="1" stop-color="#4ade80" stop-opacity="0"/></linearGradient>
<linearGradient id="av" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b62f2" stop-opacity=".34"/><stop offset="1" stop-color="#8b62f2" stop-opacity="0"/></linearGradient>
<linearGradient id="ay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbbf24" stop-opacity=".3"/><stop offset="1" stop-color="#fbbf24" stop-opacity="0"/></linearGradient>
<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs></svg>`;
const LINHA = { o: '#ff8a3d', c: '#3ddcf3', g: '#5ee08f', v: '#a98bff', y: '#fbbf24' };
const COR = { o: '#ff7a1a', c: '#22d3ee', g: '#4ade80', v: '#8b62f2', y: '#fbbf24' };
const Rk = (v) => { const a = Math.abs(v); return a >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: a >= 10000 ? 0 : 1 }) + ' mil' : 'R$ ' + NUM.format(v); };
const tipAttr = (linhas) => `data-tip="${esc(linhas.join('|'))}"`;

function nice(m) { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m)), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
function bp(x, y, w, h, r) { r = Math.min(r, w / 2, h); return `M${x.toFixed(1)},${(y + h).toFixed(1)}V${(y + r).toFixed(1)}Q${x.toFixed(1)},${y.toFixed(1)} ${(x + r).toFixed(1)},${y.toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + r).toFixed(1)}V${(y + h).toFixed(1)}Z`; }

/* barras agrupadas: um eixo só, cantos de 4px na ponta, 2px entre barras, faixa de destaque no mês escolhido */
function bchart(labels, series, o = {}) {
  const W = innerWidth < 640 ? 380 : 640, L = W < 500 ? 50 : 62, T = o.valores ? 26 : 16, h = o.h || 170, B = 24, iw = W - L - 4;
  const mx = nice(Math.max(0, ...series.flatMap((s) => s.d))), g = iw / labels.length, n = series.length, gap = 2;
  const bw = Math.min(22, (g * 0.66 - gap * (n - 1)) / n), tl = o.tl || labels;
  let s = `<svg class="ch2" viewBox="0 0 ${W} ${T + h + B}" role="img" aria-label="${esc(o.al || 'Gráfico de barras')}">`;
  const temDado = series.some((se) => se.d.some((v) => v > 0));
  (temDado ? [0, 0.5, 1] : [0]).forEach((f) => { const y = T + h - f * h; s += `<line x1="${L}" x2="${W - 4}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 10}" y="${y + 3.5}" text-anchor="end" class="ax">${f ? Rk(mx * f) : '0'}</text>`; });
  if (o.sel != null) s += `<rect x="${L + o.sel * g + 2}" y="${T - 10}" width="${g - 4}" height="${h + 10}" rx="6" class="selb"/>`;
  if (!temDado && o.empty) s += `<text x="${L + iw / 2}" y="${T + h / 2 + 4}" text-anchor="middle" class="emp">${esc(o.empty)}</text>`;
  labels.forEach((l, i) => {
    const x0 = L + i * g + (g - (n * bw + (n - 1) * gap)) / 2;
    series.forEach((se, k) => {
      const v = se.d[i], bh = (v / mx) * h;
      if (bh > 0.4) s += `<path class="br" style="animation-delay:${i * 45 + k * 90}ms" d="${bp(x0 + k * (bw + gap), T + h - bh, bw, bh, 4)}" fill="url(#g${se.k})" filter="url(#glow)"/>`;
    });
    if (o.valores && series.length === 1 && series[0].d[i] > 0 && (o.valores === 'todos' || (o.valores === 'max' ? series[0].d[i] === Math.max(...series[0].d) : i === o.sel))) {
      const v = series[0].d[i]; s += `<text x="${L + i * g + g / 2}" y="${T + h - (v / mx) * h - 6}" text-anchor="middle" class="vl">${Rk(v)}</text>`;
    }
    s += `<text x="${L + i * g + g / 2}" y="${T + h + 17}" text-anchor="middle" class="ax${o.sel === i ? ' on' : ''}">${l}</text>`;
    s += `<rect class="hit" x="${L + i * g}" y="${T}" width="${g}" height="${h}" ${tipAttr([tl[i], ...series.map((se) => se.n + ': ' + brl(se.d[i]))])}/>`;
  });
  return s + '</svg>';
}

/* linha pequena com área (dentro dos KPIs) */
function spark(d, k) {
  if (!d || d.length < 2 || d.every((v) => !v)) return '<div class="sp0"></div>';
  const W = 220, H = 46, mx = Math.max(...d), mn = Math.min(...d), rg = mx - mn;
  const pts = d.map((v, i) => [i * (W / (d.length - 1)), rg ? H - 5 - ((v - mn) / rg) * (H - 16) : H / 2]);
  const ln = 'M' + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L');
  return `<svg class="sp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${ln}L${W},${H}L0,${H}Z" fill="url(#a${k})" class="ar"/><path d="${ln}" pathLength="1" class="ln" stroke="${LINHA[k]}" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" filter="url(#glow)"/></svg>`;
}

/* rosca com brilho */
function donut(items, tot, rotulo = 'Gráfico de rosca') {
  const r = 58; let acc = 0;
  let s = `<svg viewBox="0 0 160 160" class="dn" role="img" aria-label="${esc(rotulo)}"><circle cx="80" cy="80" r="${r}" class="dtr"/>`;
  items.forEach((it, i) => {
    if (!it.v || !tot) return;
    const f = (it.v / tot) * 100, len = f >= 99.9 ? 100 : Math.max(f - 0.9, 0.4);
    s += `<circle cx="80" cy="80" r="${r}" pathLength="100" class="seg" stroke="${it.c}" stroke-dasharray="${len.toFixed(2)} ${(100 - len).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" transform="rotate(-90 80 80)" filter="url(#glow)" style="animation-delay:${i * 110}ms" ${tipAttr([it.n, brl(it.v), f.toFixed(1).replace('.', ',') + '% dos gastos'])}/>`;
    acc += f;
  });
  return s + '</svg>';
}

/* barra neon (com marcador opcional do limite) */
function nb(p, cls = '', marca = null) {
  const w = Math.max(0, Math.min(100, p));
  return `<div class="nb ${cls}"><i style="width:${w.toFixed(1)}%"></i>${marca != null ? `<u style="left:${Math.max(0, Math.min(100, marca)).toFixed(1)}%"></u>` : ''}</div>`;
}
/* cor da barra pelo uso do orçamento */
const nbUso = (p) => (p > 100 ? 'r' : p >= 85 ? 'y' : 'c');

/* barra segmentada grande: para onde foi o dinheiro */
function segBar(parts) {
  const total = sum(parts, (p) => Math.max(0, p.v));
  if (total <= 0) return '<div class="sgb"><div class="sg lv" style="flex:1"><span>Sem dados no mês</span></div></div>';
  return `<div class="sgb" role="img" aria-label="Divisão da renda">${parts.filter((p) => p.v > 0).map((p, i) => {
    const share = (p.v / total) * 100;
    return `<div class="sg ${p.sg}" tabindex="0" style="flex:${p.v} 1 0;animation-delay:${i * 120}ms" ${tipAttr([p.nome, brl(p.v), pct(share) + ' da renda'])}><span>${pct(share)}</span></div>`;
  }).join('')}</div>`;
}
function fitSegLabels() { $$('.sgb .sg span').forEach((s) => { s.style.visibility = s.parentElement.clientWidth < s.offsetWidth + 14 ? 'hidden' : 'visible'; }); }

/* números que contam até o valor ao abrir */
const reduzMov = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(root) {
  if (reduzMov()) return;
  root.querySelectorAll('[data-cu]').forEach((el) => {
    const to = +el.dataset.cu, f = el.dataset.f, t0 = performance.now() + 150, dur = 1200;
    const fmt = (v) => (f === 'k' ? Rk(v) : f === 'p' ? pct(v) : f === 'n' ? NUM.format(Math.round(v)) : brl(v));
    const st = (t) => { const p = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(st); };
    el.textContent = fmt(0); requestAnimationFrame(st);
  });
}

/* tooltip dos gráficos (mouse e toque) */
let TIP = null;
function tipShow(t, x, y) {
  if (!TIP) { TIP = document.createElement('div'); TIP.id = 'tip'; TIP.setAttribute('role', 'tooltip'); document.body.appendChild(TIP); }
  const p = t.dataset.tip.split('|');
  TIP.innerHTML = '<b>' + esc(p[0]) + '</b>' + p.slice(1).map((v) => '<div>' + esc(v) + '</div>').join('');
  TIP.style.opacity = 1; tipMove(x, y);
}
function tipMove(cx, cy) { if (!TIP) return; const w = TIP.offsetWidth, h = TIP.offsetHeight; let x = cx + 16, y = cy + 16; if (x + w > innerWidth - 8) x = cx - w - 16; if (y + h > innerHeight - 8) y = cy - h - 16; TIP.style.left = Math.max(8, x) + 'px'; TIP.style.top = Math.max(8, y) + 'px'; }
function ttHide() { if (TIP) TIP.style.opacity = 0; }
document.addEventListener('mouseover', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) return ttHide(); tipShow(t, e.clientX, e.clientY); });
document.addEventListener('mousemove', (e) => { if (TIP && TIP.style.opacity === '1') tipMove(e.clientX, e.clientY); });
document.addEventListener('touchstart', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) return ttHide(); const k = e.touches[0]; tipShow(t, k.clientX, k.clientY - 40); }, { passive: true });
document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); tipShow(t, r.left + r.width / 2, r.bottom); } });
window.addEventListener('scroll', ttHide, { passive: true });

/* ============ telas (layout padrão: vidro + neon) ============ */
const NAV = [
  ['Visão geral', [{ id: 'painel', nome: 'Painel', ic: 'home', d: 'Como está o dinheiro de vocês neste mês', mes: true }]],
  ['Dia a dia', [
    { id: 'lancamentos', nome: 'Lançamentos', ic: 'list', d: 'Tudo o que entrou e saiu, dia a dia', mes: true },
    { id: 'cartoes', nome: 'Cartões', ic: 'card', d: 'Faturas e compras parceladas', mes: true },
  ]],
  ['Planejamento', [
    { id: 'metas', nome: 'Metas', ic: 'target', d: 'Reserva de emergência e dinheiro para investir' },
    { id: 'orcamento', nome: 'Orçamento', ic: 'pie', d: 'Quanto vocês podem gastar em cada categoria', mes: true },
  ]],
  ['Sistema', [{ id: 'ajustes', nome: 'Ajustes', ic: 'gear', d: 'Vocês dois, cartões e limites' }]],
];
const VINFO = Object.fromEntries(NAV.flatMap(([g, vs]) => vs.map((v) => [v.id, { ...v, grupo: g }])));
const K = { c: '34,211,238', o: '255,122,26', g: '74,222,128', v: '139,98,242', y: '251,191,36', r: '248,113,113' };

const card = (ic, ti, body, o = {}) => `<div class="card${o.cls ? ' ' + o.cls : ''}"><div class="ch"><span class="ic${o.c ? ' ' + o.c : ''}">${icon(ic)}</span><div class="cht"><h2>${ti}</h2>${o.sub ? `<p>${o.sub}</p>` : ''}</div>${o.r ? `<div class="r">${o.r}</div>` : ''}</div>${body}</div>`;
const chip = (t) => `<span class="chip">${t}</span>`;
const kpi = (x) => `<div class="kpi${x.sm ? ' sm' : ''}" style="--k:${x.k}"><div class="kh"><span class="ki">${icon(x.i)}</span><span class="kl">${x.l}</span></div><b class="kv" data-cu="${x.v}" data-f="${x.f || 'r'}">${x.f === 'n' ? NUM.format(x.v) : brl(x.v)}</b>${x.d ? `<div class="kd">${x.d}</div>` : ''}${x.sm ? '' : spark(x.sp, x.sk)}</div>`;
const leg = (s) => `<div class="lg">${s.map((x) => `<span><i class="sw${x.ln ? ' ln' : ''}" style="background:${x.c}"></i>${x.n}${x.t != null ? `<b>${x.t}</b>` : ''}</span>`).join('')}</div>`;
const mesNome = (ym) => ymLabel(ym).split(' ')[0];

function dl(a, b, upGood) {
  if (!b) return `sem ${ymShort(ymAdd(S.mes, -1))} para comparar`;
  const d = ((a - b) / Math.abs(b)) * 100;
  if (Math.abs(d) < 1) return `igual a ${ymShort(ymAdd(S.mes, -1))}`;
  const bom = upGood ? d > 0 : d < 0;
  return `<span class="${bom ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${pct(Math.abs(d))}</span> vs ${ymShort(ymAdd(S.mes, -1))}`;
}

/* ---------- moldura ---------- */
function renderShell() {
  const me = S.membros.find((m) => m.user_id === S.user.id);
  const nome = (me && me.nome) || S.user.email;
  const ini = nome.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  $('#app').innerHTML = `
    <aside id="sb" aria-label="Menu principal">
      <div class="brand">${LOGO}<div><b><em>Nossas</em> Finanças</b><span>Controle do casal</span></div></div>
      <nav id="nav">${NAV.map(([g, vs]) => `<div class="grp">${g}</div>` + vs.map((v) => `<button data-act="nav" data-v="${v.id}">${icon(v.ic)}<span>${v.nome}</span></button>`).join('')).join('')}</nav>
      <div class="me"><span class="av">${esc(ini)}</span><div class="who"><b>${esc(nome)}</b><span>${S.db.demo ? 'demonstração' : 'conectado'}</span></div><button class="ib" data-act="logout" title="Sair" aria-label="Sair">${icon('logout')}</button></div>
    </aside>
    <div id="pg">
      <header id="top"><div class="tt" id="ttl"></div><div id="hc"></div></header>
      <main id="main"></main>
    </div>
    <nav id="bn">${NAV.flatMap(([, vs]) => vs).map((v) => `<button data-act="nav" data-v="${v.id}">${icon(v.ic)}<span>${v.nome}</span></button>`).join('')}</nav>
    <button class="p fab" data-act="novo-lanc">${icon('plus')}<span>Lançar</span></button>`;
}

let LASTK = '';
function renderView() {
  ttHide();
  const v = VINFO[S.view] || VINFO.painel;
  const k = S.view + '|' + S.mes, anim = k !== LASTK; LASTK = k;
  $('#ttl').innerHTML = `<div class="crumb"><b>Nossas Finanças</b> · ${v.grupo}</div><h1>${v.nome}</h1><p>${v.d}</p>`;
  $('#hc').innerHTML = `${v.mes ? `<div class="mnav"><button data-act="mes" data-d="-1" aria-label="Mês anterior">${icon('left')}</button><span><b>${MES3[+S.mes.slice(5) - 1]}</b> ${S.mes.slice(0, 4)}</span><button data-act="mes" data-d="1" aria-label="Próximo mês">${icon('right')}</button></div>` : ''}${S.db.demo ? `<button class="sync demo" data-act="sair-demo" title="Dados de exemplo, nada é salvo. Clique para sair."><i></i><span>Demonstração<em class="xs"> · dados de exemplo</em></span></button>` : '<span class="sync" title="O que um lança aparece na hora para o outro"><i></i><span>Ao vivo</span></span>'}`;
  $$('[data-act="nav"]').forEach((b) => b.classList.toggle('on', b.dataset.v === S.view));
  const m = $('#main'); const y = scrollY;
  m.className = anim ? 'anim' : '';
  m.innerHTML = (VIEWS[S.view] || VIEWS.painel)();
  if (!anim) scrollTo(0, y);
  fitSegLabels();
  if (anim) countUp(m);
}

const AL_CLS = { critical: 'r', serious: 'r', warning: 'y', good: 'g', info: 'c' };
const AL_IC = { critical: 'alert', serious: 'alert', warning: 'alert', good: 'check', info: 'info' };
const VIEWS = {};

/* ================= PAINEL ================= */
VIEWS.painel = () => {
  const r = resumo(S.mes), ra = resumo(ymAdd(S.mes, -1)), L = S.cfg.limites;
  const meses = Array.from({ length: 6 }, (_, i) => ymAdd(S.mes, i - 5)); const R6 = meses.map(resumo);
  const renda = r.renda, pr = (v) => (renda > 0 ? (v / renda) * 100 : 0);
  const kps = [
    { l: 'Entrou', i: 'trendUp', k: K.c, v: r.renda, d: dl(r.renda, ra.renda, true), sp: R6.map((x) => x.renda), sk: 'c' },
    { l: 'Saiu', i: 'trendDown', k: K.y, v: r.gastos, d: dl(r.gastos, ra.gastos, false), sp: R6.map((x) => x.gastos), sk: 'y' },
    { l: 'Supérfluos', i: 'alert', k: K.o, v: r.porClasse.superfluo, d: renda ? `${pct(pr(r.porClasse.superfluo))} da renda · limite ${L.superfluo}%` : dl(r.porClasse.superfluo, ra.porClasse.superfluo, false), sp: R6.map((x) => x.porClasse.superfluo), sk: 'o' },
    { l: 'Guardado', i: 'piggy', k: K.g, v: r.guardado, d: renda ? `${pct(pr(Math.max(0, r.guardado)))} da renda · meta ${L.guardar}%` : dl(r.guardado, ra.guardado, true), sp: R6.map((x) => Math.max(0, x.guardado)), sk: 'g' },
    { l: 'Sobrou livre', i: 'wallet', k: K.v, v: r.livre, d: 'entrou − saiu − guardado', sp: R6.map((x) => x.livre), sk: 'v' },
  ];

  /* para onde foi o dinheiro */
  const base = Math.max(renda, r.gastos + Math.max(0, r.guardado));
  const livre = Math.max(0, base - r.gastos - Math.max(0, r.guardado));
  const parts = [
    { nome: 'Essencial', v: r.porClasse.essencial, sg: 'ess', c: COR.c },
    { nome: 'Importante', v: r.porClasse.importante, sg: 'imp', c: COR.v },
    { nome: 'Supérfluo', v: r.porClasse.superfluo, sg: 'sup', c: COR.o },
    { nome: 'Guardado', v: Math.max(0, r.guardado), sg: 'gua', c: COR.g },
    { nome: 'Sobrou', v: livre, sg: 'lv', c: 'rgba(255,255,255,.25)' },
  ];
  const cem = (v) => `<b>R$ ${NUM.format(Math.round(pr(v)))}</b>`;
  let frase;
  if (!r.n) frase = 'Ainda não há lançamentos neste mês. Comece pelos salários e pelas contas fixas — o painel se monta sozinho.';
  else if (renda <= 0) frase = 'Faltam as receitas do mês. Lance os salários para ver como a renda foi dividida.';
  else if (r.gastos > renda) frase = `Saiu mais do que entrou: para cada <b>R$ 100</b> que entraram em ${mesNome(S.mes)}, saíram <b>R$ ${NUM.format(Math.round(pr(r.gastos)))}</b>.`;
  else frase = `De cada <b>R$ 100</b> que entraram em ${mesNome(S.mes)}: ${cem(r.porClasse.essencial)} foram para o essencial, ${cem(r.porClasse.importante)} para o importante, ${cem(r.porClasse.superfluo)} para supérfluos, ${cem(Math.max(0, r.guardado))} foram guardados e ${cem(livre)} sobraram.`;
  const lim = (nome, cor, cls, valor, limite, minimo = false) => {
    const p = pr(valor), escala = limite > 0 ? (p / limite) * 66.7 : 0;
    const ok = minimo ? p >= limite : p <= limite;
    const nbc = renda <= 0 ? 'n' : minimo ? (ok ? 'g' : 'y') : ok ? cls : 'r';
    const dif = Math.abs(valor - (renda * limite) / 100);
    const txt = renda <= 0 ? 'sem renda lançada' : minimo ? (ok ? 'meta atingida' : `faltou guardar ${brl0(dif)}`) : ok ? `dentro · ainda cabem ${brl0(dif)}` : `passou ${brl0(dif)} do limite`;
    return `<div class="lim"><span class="ln"><i class="sw" style="background:${cor}"></i>${nome}</span>${nb(escala, nbc, renda > 0 ? 66.7 : null)}<span class="lv"><b>${renda > 0 ? pct(p) : '—'}</b> / ${minimo ? 'mín.' : 'até'} ${limite}%</span><small>${renda > 0 ? `<span class="tag sm ${ok ? 'g' : minimo ? 'y' : 'r'}">${txt}</span>` : txt}</small></div>`;
  };

  /* alertas */
  const A = insights(S.mes);
  const alH = A.map((a) => `<div class="al ${AL_CLS[a.n]}"><span class="ai">${icon(AL_IC[a.n])}</span><div class="at"><b>${esc(a.t)}</b><span>${esc(a.d)}</span>${a.act === 'guardar-sobra' ? `<button class="s" data-act="guardar-sobra" data-v="${r.livre}">${icon('piggy')}Guardar a sobra</button>` : ''}${a.act === 'recebi' ? `<button class="s" data-act="recebi" data-id="${a.id}">${icon('check')}Recebi</button>` : ''}</div>${a.v ? `<span class="an">${esc(a.v)}</span>` : ''}</div>`).join('');

  /* tipos de gasto (rosca) */
  const tipos = CLASSE_KEYS.map((k, i) => ({ n: CLASSES[k].nome, v: r.porClasse[k], c: [COR.c, COR.v, COR.o][i], d: CLASSES[k].desc }));

  /* 6 meses */
  const serie = [
    { n: 'Entrou', k: 'c', d: R6.map((x) => x.renda) },
    { n: 'Saiu', k: 'o', d: R6.map((x) => x.gastos) },
    { n: 'Guardou', k: 'g', d: R6.map((x) => Math.max(0, x.guardado)) },
  ];

  /* categorias */
  const cats = Object.entries(r.porCat).map(([id, v]) => {
    const c = catById(id) || { id: '', nome: 'Sem categoria', icone: '•', classe: 'importante', orcamento: 0 };
    return { c, v, orc: Number(c.orcamento) || 0 };
  }).sort((a, b) => b.v - a.v);
  const catRows = cats.slice(0, 12).map(({ c, v, orc }) => {
    const u = orc ? (v / orc) * 100 : 0, cl = CLASSES[c.classe] || CLASSES.importante;
    return `<tr class="ck" data-act="ver-cat" data-id="${c.id}" tabindex="0"><td><span style="margin-right:8px">${esc(c.icone)}</span><b>${esc(c.nome)}</b></td><td><span class="tag sm ${cl.tag}">${cl.nome}</span></td><td class="n">${brl(v)}</td><td class="n">${orc ? brl(orc) : '<span class="mu">—</span>'}</td><td style="min-width:150px">${orc ? `<div class="nbr">${nb(u, nbUso(u))}<span>${pct(u)}</span></div>` : '<span class="mu">sem orçamento</span>'}</td></tr>`;
  }).join('');

  /* economia e reserva */
  const pot = potencialEconomia(S.mes), res = metaReserva(), cv = custoDeVida(S.mes);
  const alvoRes = res && Number(res.valor_alvo) > 0 ? Number(res.valor_alvo) : cv.valor * S.cfg.meses_reserva;
  const saldoRes = res ? saldoMeta(res.id) : 0, falta = Math.max(0, alvoRes - saldoRes);
  const gMes = Math.max(r.guardado, (rendaMedia(S.mes) * L.guardar) / 100);
  const m1 = gMes > 0 ? Math.ceil(falta / gMes) : Infinity, m2 = gMes + pot.total > 0 ? Math.ceil(falta / (gMes + pot.total)) : Infinity;
  const pRes = alvoRes > 0 ? (saldoRes / alvoRes) * 100 : 0;

  return `
  <div class="kpis">${kps.map(kpi).join('')}</div>
  <div class="bento">
    ${card('pie', 'Para onde foi o dinheiro', `<p class="say">${frase}</p>${segBar(parts)}${leg(parts.filter((p) => p.v > 0).map((p) => ({ n: p.nome, c: p.c, t: brl0(p.v) })))}
      <div style="margin-top:10px">${lim('Essencial', COR.c, 'c', r.porClasse.essencial, L.essencial)}${lim('Importante', COR.v, 'v', r.porClasse.importante, L.importante)}${lim('Supérfluo', COR.o, '', r.porClasse.superfluo, L.superfluo)}${lim('Guardado', COR.g, 'g', Math.max(0, r.guardado), L.guardar, true)}</div>
      <p class="hint">O traço branco em cada barra é o limite combinado. Passou dele, a barra fica vermelha.</p>`, { cls: 's8', sub: `Divisão da renda de ${mesNome(S.mes)}` })}
    ${card('bell', 'Onde estamos errando', alH, { cls: 's4 r2', c: 'r', sub: 'Comparado com os limites e com os meses anteriores' })}
    ${card('bars', 'Entrou, saiu e guardou', leg(serie.map((s) => ({ n: s.n, c: COR[s.k], t: brl0(s.d[5]) }))) + bchart(meses.map(ymShort), serie, { h: 190, sel: 5, tl: meses.map(ymLabel), al: 'Entrou, saiu e guardou nos últimos 6 meses' }), { cls: 's8', c: 'c', sub: 'Últimos 6 meses · valores do mês destacado na legenda' })}
    ${card('pie', 'Gastos por tipo', `<div class="dnw"><div class="dnc">${donut(tipos, r.gastos, 'Gastos por tipo')}<div class="dnt"><b data-cu="${r.gastos}" data-f="k">${Rk(r.gastos)}</b><span>gastos no mês</span></div></div><div class="dnl">${tipos.map((x) => `<div class="dli"><i class="sw" style="background:${x.c}"></i><span class="dn1">${x.n}</span><b>${brl(x.v)}</b><em>${r.gastos ? pct((x.v / r.gastos) * 100) : '0%'} dos gastos · ${x.d.toLowerCase()}</em></div>`).join('')}</div></div>`, { cls: 's4', c: 'v' })}
    ${card('coin', 'Quanto dá para economizar', `<p class="say">Se vocês fizerem os ajustes abaixo, sobra mais dinheiro todo mês:</p>
      <div class="kvr"><span>Cortando metade dos supérfluos</span><b class="good">+ ${brl(pot.corteSup)}</b></div>
      ${pot.excessoOrc > 0 ? `<div class="kvr"><span>Ficando dentro do orçamento</span><b class="good">+ ${brl(pot.excessoOrc)}</b></div>` : ''}
      <div class="kvr tot"><span>Economia possível por mês</span><b>${brl(pot.total)}</b></div>
      <div class="kvr"><span>Em 12 meses, isso vira</span><b class="good">${brl(pot.total * 12)}</b></div>`, { cls: 's4', c: 'g' })}
    ${card('shield', 'Reserva de emergência', `<b class="big" data-cu="${saldoRes}">${brl(saldoRes)}</b>
      <div class="nbr" style="margin-bottom:10px">${nb(pRes, 'g lg')}<span>${pct(pRes)}</span></div>
      <div class="kvr"><span>Meta (${S.cfg.meses_reserva} meses de custo de vida)</span><b>${brl(alvoRes)}</b></div>
      <div class="callout" style="margin-top:8px">${alvoRes <= 0 ? 'Lance os gastos do mês para o sistema calcular o tamanho ideal da reserva.' : falta <= 0 ? '<b>Reserva completa!</b> Agora o que sobrar pode ir para o dinheiro de investir.' : `Faltam <b>${brl(falta)}</b>. Guardando ${brl(gMes)} por mês${isFinite(m1) ? `, a reserva fica completa em <b>${m1} ${m1 === 1 ? 'mês' : 'meses'}</b> (${ymShort(ymAdd(S.mes, m1))})` : ''}.${pot.total > 0 && isFinite(m2) && m2 < m1 ? ` Com os cortes ao lado, em <b>${m2} ${m2 === 1 ? 'mês' : 'meses'}</b>.` : ''}`}</div>`, { cls: 's4', c: 'c', sub: `Custo de vida médio: ${brl(cv.valor)} por mês` })}
    ${card('list', 'Gastos por categoria', cats.length ? `<div class="w"><table><tr><th>Categoria</th><th>Tipo</th><th class="n">Gastou</th><th class="n">Orçamento</th><th>Uso do orçamento</th></tr>${catRows}</table></div><p class="hint">Toque numa categoria para ver os lançamentos dela.${cats.length > 12 ? ` Mostrando as 12 maiores de ${cats.length}.` : ''}</p>` : '<div class="empty"><div class="big">🧾</div>Sem gastos neste mês.</div>', { cls: 's12', r: chip('<b>' + cats.length + '</b> categorias com gasto') })}
  </div>`;
};

/* ================= LANÇAMENTOS ================= */
function lancFiltrados() {
  const f = S.filtros; const q = f.q.trim().toLowerCase();
  return lancDoMes(S.mes).filter((l) => {
    if (f.tipo === 'despesa' && l.tipo !== 'despesa') return false;
    if (f.tipo === 'receita' && l.tipo !== 'receita') return false;
    if (f.classe && (l.tipo !== 'despesa' || l.receber || classeDe(l) !== f.classe)) return false;
    if (f.quem && l.criado_por !== f.quem) return false;
    if (f.cat && l.categoria_id !== f.cat) return false;
    if (q) { const c = catById(l.categoria_id); if (!`${l.descricao} ${c ? c.nome : ''} ${l.obs || ''}`.toLowerCase().includes(q)) return false; }
    return true;
  }).sort((a, b) => (b.data + b.criado_em).localeCompare(a.data + a.criado_em));
}
function rowLanc(l) {
  const c = catById(l.categoria_id) || { nome: 'Sem categoria', icone: '•' };
  const cls = l.tipo === 'despesa' && !l.receber ? classeDe(l) : null;
  const k = l.cartao_id && cartaoById(l.cartao_id);
  const meta = [c.nome, FORMAS[l.forma_pagamento] + (k ? ' ' + k.nome : ''), membroNome(l.criado_por)].filter(Boolean).join(' · ');
  const outraData = l.data.slice(0, 7) !== l.competencia.slice(0, 7);
  return `<div class="li" data-act="edit-lanc" data-id="${l.id}" tabindex="0">
    <span class="em">${esc(c.icone)}${cls ? `<i style="background:${CLASSES[cls].cor};box-shadow:0 0 8px ${CLASSES[cls].cor}"></i>` : ''}</span>
    <div><b class="t"><span style="overflow:hidden;text-overflow:ellipsis">${esc(l.descricao || c.nome)}</span>${l.parcelas > 1 ? `<span class="pill">${l.parcela}/${l.parcelas}</span>` : ''}${l.fixo ? `<span class="pill">${icon('repeat')}fixo</span>` : ''}${l.comprovante ? `<span class="pill" title="Tem comprovante">${icon('clip')}</span>` : ''}${l.receber ? `<span class="pill rcb">${l.recebido_em ? 'devolvido' : 'a receber'}</span>` : ''}</b><small>${esc(meta)}</small></div>
    <div class="vl2"><b class="${l.tipo === 'receita' ? 'rec' : ''}">${l.tipo === 'receita' ? '+ ' : ''}${brl(l.valor)}</b><small style="color:${l.receber ? 'var(--c2)' : cls ? CLASSES[cls].cor : 'var(--dim)'}">${l.receber ? (l.devedor ? 'de ' + esc(l.devedor) : 'a receber') : outraData ? 'compra ' + fmtDate(l.data).slice(0, 5) : cls ? CLASSES[cls].nome : 'receita'}</small></div>
  </div>`;
}
VIEWS.lancamentos = () => {
  const f = S.filtros, ls = lancFiltrados();
  const ent = sum(ls.filter((l) => l.tipo === 'receita'), (l) => l.valor), sai = sum(ls.filter((l) => l.tipo === 'despesa' && !l.receber), (l) => l.valor);
  const byDay = {}; ls.forEach((l) => (byDay[l.data] = byDay[l.data] || []).push(l));
  const dias = Object.keys(byDay).sort().reverse();
  const temFixosAnt = S.lanc.some((l) => l.fixo && l.parcelas <= 1 && ymOf(l.data) === ymAdd(S.mes, -1));
  const tab = (v, t) => `<button class="${f.tipo === v ? 'on' : ''}" data-act="filtro" data-k="tipo" data-v="${v}">${t}</button>`;
  const filtrando = f.tipo !== 'todos' || f.classe || f.q || f.quem || f.cat;
  return `
  <div class="card" style="padding:14px 16px">
    <div class="row" style="margin-bottom:10px"><div class="tabs">${tab('todos', 'Todos')}${tab('despesa', 'Gastos')}${tab('receita', 'Receitas')}</div>
      <div class="srch">${icon('search')}<input placeholder="Buscar descrição ou categoria…" value="${esc(f.q)}" data-input="busca"></div></div>
    <div class="fg" style="margin:0">
      <label>Tipo de gasto<select data-change="filtro" data-k="classe"><option value="">Todos</option>${CLASSE_KEYS.map((k) => `<option value="${k}" ${f.classe === k ? 'selected' : ''}>${CLASSES[k].nome}</option>`).join('')}</select></label>
      <label>Categoria<select data-change="filtro" data-k="cat"><option value="">Todas</option>${S.cats.map((c) => `<option value="${c.id}" ${f.cat === c.id ? 'selected' : ''}>${esc(c.icone + ' ' + c.nome)}</option>`).join('')}</select></label>
      ${S.membros.length > 1 ? `<label>Quem lançou<select data-change="filtro" data-k="quem"><option value="">Os dois</option>${S.membros.map((m) => `<option value="${m.user_id}" ${f.quem === m.user_id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>` : ''}
    </div>
    ${filtrando ? `<button class="lnk" data-act="limpar-filtros" style="margin-top:8px">Limpar filtros</button>` : ''}
  </div>
  <div class="kpis">
    ${kpi({ sm: 1, l: 'Entradas', i: 'trendUp', k: K.c, v: ent })}
    ${kpi({ sm: 1, l: 'Saídas', i: 'trendDown', k: K.y, v: sai })}
    ${kpi({ sm: 1, l: 'Saldo', i: 'wallet', k: ent - sai < 0 ? K.r : K.v, v: ent - sai, d: `${ls.length} lançamento${ls.length === 1 ? '' : 's'}${filtrando ? ' (filtrados)' : ''}` })}
  </div>
  ${card('receipt', 'Lançamentos de ' + mesNome(S.mes), `
    ${ls.some((l) => l.data.slice(0, 7) < S.mes) ? '<p class="hint" style="margin:-6px 0 6px">Compras no cartão aparecem no mês em que a fatura vence. Por isso há compras de meses anteriores aqui.</p>' : ''}
    ${ls.length ? dias.map((d) => `<div class="dayh"><span>${dayLabel(d)}</span><b>${brl(sum(byDay[d].filter((l) => l.tipo === 'despesa' && !l.receber), (l) => l.valor))}</b></div><div class="alist">${byDay[d].map(rowLanc).join('')}</div>`).join('')
      : `<div class="empty"><div class="big">🧾</div>Nenhum lançamento ${filtrando ? 'com esses filtros' : 'neste mês'}.<div style="margin-top:14px"><button class="p" data-act="novo-lanc">${icon('plus')}Lançar agora</button></div></div>`}`,
    { r: `${temFixosAnt ? `<button class="s" data-act="copiar-fixos">${icon('repeat')}Trazer contas fixas de ${ymShort(ymAdd(S.mes, -1))}</button>` : ''}<button class="s" data-act="csv">${icon('download')}Baixar planilha</button>` })}`;
};

/* ================= CARTÕES ================= */
VIEWS.cartoes = () => {
  const ativos = S.cartoes.filter((c) => c.ativo !== false);
  if (!ativos.length) return card('card', 'Cartões de crédito', `<div class="empty"><div class="big">💳</div><p>Cadastre os cartões com o dia em que a fatura <b>fecha</b> e o dia em que <b>vence</b>.<br>Assim, cada compra parcelada cai sozinha na fatura certa.</p><button class="p" data-act="novo-cartao">${icon('plus')}Cadastrar cartão</button></div>`);
  const fut = comprometidoFuturo(ymAdd(S.mes, -1), 12);
  const grupos = {};
  S.lanc.filter((l) => l.forma_pagamento === 'credito' && l.parcelas > 1 && l.grupo).forEach((l) => (grupos[l.grupo] = grupos[l.grupo] || []).push(l));
  const parc = Object.values(grupos).map((g) => {
    g.sort((a, b) => a.parcela - b.parcela);
    return { g, atual: g.find((l) => l.competencia.slice(0, 7) === S.mes), restante: sum(g.filter((l) => l.competencia.slice(0, 7) > S.mes), (l) => l.valor), ult: g[g.length - 1] };
  }).filter((x) => x.atual || x.restante > 0).sort((a, b) => b.restante - a.restante);
  const totalFat = sum(ativos, (c) => sum(S.lanc.filter((l) => l.cartao_id === c.id && l.tipo === 'despesa' && l.competencia.slice(0, 7) === S.mes), (l) => l.valor));
  return `
  <div class="kpis">
    ${kpi({ sm: 1, l: 'Faturas de ' + mesNome(S.mes), i: 'card', k: K.o, v: totalFat, d: ativos.length + (ativos.length === 1 ? ' cartão' : ' cartões') })}
    ${kpi({ sm: 1, l: 'Já comprometido no próximo mês', i: 'cal', k: K.y, v: fut[1] ? fut[1].valor : 0, d: 'parcelas e compras já lançadas' })}
    ${kpi({ sm: 1, l: 'Parcelas a pagar', i: 'list', k: K.v, v: sum(parc, (a) => a.restante), d: `depois de ${ymShort(S.mes)} · ${parc.length} compra${parc.length === 1 ? '' : 's'}` })}
  </div>
  <div class="bento">
    ${ativos.map((c) => {
      const doC = S.lanc.filter((l) => l.cartao_id === c.id && l.tipo === 'despesa');
      const fat = sum(doC.filter((l) => l.competencia.slice(0, 7) === S.mes), (l) => l.valor);
      const prox = sum(doC.filter((l) => l.competencia.slice(0, 7) === ymAdd(S.mes, 1)), (l) => l.valor);
      const usado = sum(doC.filter((l) => l.competencia.slice(0, 7) >= S.mes), (l) => l.valor), u = c.limite ? (usado / c.limite) * 100 : 0;
      return card('card', esc(c.nome), `<div class="kl">Fatura que vence em ${mesNome(S.mes)}</div><b class="big" data-cu="${fat}">${brl(fat)}</b>
        <div class="kvr"><span>Próxima fatura (já lançado)</span><b>${brl(prox)}</b></div>
        ${Number(c.limite) > 0 ? `<div class="kvr"><span>Limite comprometido</span><b>${brl(usado)} de ${brl(c.limite)}</b></div><div class="nbr">${nb(u, nbUso(u))}<span>${pct(u)}</span></div>` : ''}`,
        { cls: 's4', sub: `Fecha dia ${c.dia_fechamento} · vence dia ${c.dia_vencimento}`, r: `<button class="ib" data-act="edit-cartao" data-id="${c.id}" aria-label="Editar cartão">${icon('edit')}</button>` });
    }).join('')}
    ${card('bars', 'Renda futura já comprometida', bchart(fut.map((f) => ymShort(f.ym)), [{ n: 'No cartão', k: 'o', d: fut.map((f) => f.valor) }], { h: 170, sel: 0, valores: 'max', tl: fut.map((f) => ymLabel(f.ym)), al: 'Parcelas e compras no crédito por mês', empty: 'Nada lançado no cartão para os próximos meses' }) + '<p class="hint">Quanto mais alta a barra, menos dinheiro livre naquele mês. Evitem parcelar quando as próximas barras já estão altas.</p>', { cls: 's7', sub: 'Parcelas e compras no crédito, mês a mês' })}
    ${card('list', 'Compras parceladas', parc.length ? `<div class="alist">${parc.map((a) => {
      const l = a.atual || a.g[0], c = catById(l.categoria_id) || { icone: '💳', nome: '' }, pg = a.atual ? (a.atual.parcela / l.parcelas) * 100 : 0;
      return `<div class="li" data-act="edit-lanc" data-id="${l.id}" tabindex="0"><span class="em">${esc(c.icone)}</span><div><b class="t">${esc(l.descricao || c.nome)}</b><small>${a.atual ? `parcela ${a.atual.parcela} de ${l.parcelas}` : 'começa depois'} · termina em ${ymShort(a.ult.competencia.slice(0, 7))}</small><div style="margin-top:7px">${nb(pg, 'v')}</div></div><div class="vl2"><b>${brl(l.valor)}</b><small>faltam ${brl0(a.restante)}</small></div></div>`;
    }).join('')}</div>` : '<div class="empty">Nenhuma compra parcelada em andamento.</div>', { cls: 's5', c: 'v', sub: 'A barrinha mostra quanto já foi pago' })}
  </div>`;
};

/* ================= METAS ================= */
VIEWS.metas = () => {
  const cv = custoDeVida(S.mes), sugRes = Math.round((cv.valor * S.cfg.meses_reserva) / 100) * 100;
  const rm = rendaMedia(S.mes), sim = S._simGuardar != null ? S._simGuardar : Math.round((rm * S.cfg.limites.guardar) / 100 / 10) * 10;
  const metas = S.metas.filter((m) => m.ativo !== false).sort((a, b) => a.ordem - b.ordem);
  const hist = S.movs.slice().sort((a, b) => (b.data + b.criado_em).localeCompare(a.data + a.criado_em)).slice(0, 12);
  const totGuardado = sum(metas, (m) => saldoMeta(m.id));
  return `
  <div class="kpis">
    ${kpi({ sm: 1, l: 'Total guardado', i: 'piggy', k: K.g, v: totGuardado, d: 'somando todas as metas' })}
    ${kpi({ sm: 1, l: 'Guardado em ' + mesNome(ymOf(hoje())), i: 'trendUp', k: K.c, v: resumo(ymOf(hoje())).guardado, d: `meta: ${S.cfg.limites.guardar}% da renda` })}
    ${kpi({ sm: 1, l: 'Custo de vida', i: 'wallet', k: K.v, v: cv.valor, d: 'essencial + importante por mês' })}
  </div>
  <div class="bento">
    ${metas.map((m) => {
      const saldo = saldoMeta(m.id), alvo = Number(m.valor_alvo) || (m.tipo === 'reserva' ? sugRes : 0), falta = Math.max(0, alvo - saldo), p = alvo ? (saldo / alvo) * 100 : 0;
      return card(m.tipo === 'reserva' ? 'shield' : m.tipo === 'investimento' ? 'trendUp' : 'target', esc(m.icone + ' ' + m.nome), `
        <b class="big" data-cu="${saldo}">${brl(saldo)}</b>
        ${alvo ? `<div class="nbr">${nb(p, 'g lg')}<span>${pct(p)}</span></div>` : ''}
        <div class="kvr"><span>${alvo ? 'Meta' + (Number(m.valor_alvo) ? '' : ' sugerida') : 'Sem valor de meta'}</span><b>${alvo ? brl(alvo) : '—'}</b></div>
        ${alvo ? `<div class="kvr"><span>${falta > 0 ? 'Falta' : 'Meta atingida 🎉'}</span><b>${falta > 0 ? brl(falta) : ''}</b></div>` : ''}
        ${m.tipo === 'reserva' && cv.valor > 0 && Math.abs((Number(m.valor_alvo) || 0) - sugRes) > 50 ? `<div class="callout" style="margin-top:8px">Custo de vida médio <b>${brl(cv.valor)}</b> × ${S.cfg.meses_reserva} meses = <b>${brl(sugRes)}</b>.<div style="margin-top:8px"><button class="s" data-act="usar-sug-reserva" data-id="${m.id}" data-v="${sugRes}">Usar ${brl0(sugRes)} como meta</button></div></div>` : ''}
        <div class="act"><button class="p" data-act="mov" data-id="${m.id}" data-s="1">${icon('down')}Guardar</button><button data-act="mov" data-id="${m.id}" data-s="-1">${icon('up')}Retirar</button></div>`,
        { cls: 's6', c: m.tipo === 'reserva' ? 'c' : 'g', sub: m.tipo === 'reserva' ? 'Para imprevistos: desemprego, saúde, conserto urgente' : m.tipo === 'investimento' ? 'Para montar o negócio e aumentar a renda' : 'Objetivo do casal', r: `<button class="ib" data-act="edit-meta" data-id="${m.id}" aria-label="Editar meta">${icon('edit')}</button>` });
    }).join('')}
    ${card('coin', 'Simulador', `<div class="fld"><label>Quanto vocês conseguem guardar por mês?</label><input class="money" inputmode="decimal" value="${moneyInput(sim)}" data-input="sim"></div><div id="sim-out">${simOut(sim)}</div>`, { cls: 's6', c: 'v', sub: `Meta atual: ${S.cfg.limites.guardar}% da renda ≈ ${brl(rm * S.cfg.limites.guardar / 100)} por mês` })}
    ${card('list', 'Últimas movimentações', hist.length ? `<div class="alist">${hist.map((h) => { const m = S.metas.find((x) => x.id === h.meta_id) || { icone: '🎯', nome: '' };
      return `<div class="li" data-act="edit-mov" data-id="${h.id}" tabindex="0"><span class="em">${esc(m.icone)}</span><div><b class="t">${h.valor >= 0 ? 'Guardou' : 'Retirou'} · ${esc(m.nome)}</b><small>${fmtDate(h.data)} · ${esc(membroNome(h.criado_por))}${h.obs ? ' · ' + esc(h.obs) : ''}</small></div><div class="vl2"><b class="${h.valor >= 0 ? 'rec' : 'bad'}">${h.valor >= 0 ? '+' : '−'} ${brl(Math.abs(h.valor))}</b></div></div>`; }).join('')}</div>` : '<div class="empty">Nada guardado ainda. Comecem com qualquer valor: o hábito importa mais que o tamanho.</div>', { cls: 's6', c: 'g' })}
    <div class="s12" style="display:flex;justify-content:flex-end"><button data-act="nova-meta">${icon('plus')}Nova meta</button></div>
  </div>`;
};
function simOut(v) {
  const cv = custoDeVida(S.mes);
  const linhas = S.metas.filter((m) => m.ativo !== false).map((m) => {
    const alvo = Number(m.valor_alvo) || (m.tipo === 'reserva' ? cv.valor * S.cfg.meses_reserva : 0);
    if (!alvo) return '';
    const falta = Math.max(0, alvo - saldoMeta(m.id)), n = v > 0 ? Math.ceil(falta / v) : Infinity;
    return `<div class="kvr"><span>${esc(m.icone)} ${esc(m.nome)}</span><b>${falta <= 0 ? 'já atingida' : isFinite(n) ? `${n} ${n === 1 ? 'mês' : 'meses'} · ${ymShort(ymAdd(ymOf(hoje()), n))}` : '—'}</b></div>`;
  }).join('');
  return `${linhas}<div class="kvr tot"><span>Em 12 meses vocês terão guardado</span><b class="good">${brl(v * 12)}</b></div><div class="kvr"><span>Em 24 meses</span><b class="good">${brl(v * 24)}</b></div><p class="hint">Sem contar rendimento. Numa aplicação com liquidez diária, o valor cresce um pouco mais.</p>`;
}

/* ================= ORÇAMENTO ================= */
VIEWS.orcamento = () => {
  const r = resumo(S.mes), rm = r.renda || rendaMedia(S.mes), L = S.cfg.limites;
  const sec = (k, i) => {
    const cs = S.cats.filter((c) => c.tipo === 'despesa' && c.classe === k && c.ativo !== false).sort((a, b) => a.ordem - b.ordem);
    const lim = (rm * L[k]) / 100, g = r.porClasse[k], u = lim ? (g / lim) * 100 : 0, orcSum = sum(cs, (c) => c.orcamento);
    return card(['shield', 'wallet', 'alert'][i], CLASSES[k].nome, `
      <div class="kl">Gasto no mês</div><b class="big" style="margin-bottom:8px" data-cu="${g}">${brl(g)}</b>
      ${rm > 0 ? `<div class="nbr">${nb(u, u > 100 ? 'r' : CLASSES[k].nb)}<span>${pct(u)}</span></div><p class="hint" style="margin-top:6px">Limite de ${L[k]}% da renda ≈ ${brl0(lim)}</p>` : ''}
      ${orcSum > lim * 1.001 && rm > 0 ? `<p class="hint bad">A soma dos orçamentos (${brl0(orcSum)}) passa o limite de ${L[k]}% da renda.</p>` : ''}
      <div style="margin-top:10px">${cs.map((c) => { const gg = r.porCat[c.id] || 0, o = Number(c.orcamento) || 0, uu = o ? (gg / o) * 100 : 0;
        return `<div class="cl" data-act="edit-cat" data-id="${c.id}" tabindex="0"><span class="em">${esc(c.icone)}</span><div style="min-width:0"><div class="nm"><span style="color:var(--tx);font:600 13.5px var(--body);overflow:hidden;text-overflow:ellipsis">${esc(c.nome)}</span><span>${brl0(gg)}${o ? ' / ' + brl0(o) : ''}</span></div>${o ? nb(uu, nbUso(uu)) : '<p class="hint">sem orçamento · toque para definir</p>'}</div></div>`; }).join('') || '<p class="hint">Nenhuma categoria.</p>'}</div>`,
      { cls: 's4', c: ['c', 'v', ''][i], sub: CLASSES[k].desc });
  };
  const rec = S.cats.filter((c) => c.tipo === 'receita' && c.ativo !== false);
  return `
  <div class="callout o" style="margin-bottom:16px">Cada categoria tem um <b>tipo</b>: Essencial, Importante ou Supérfluo. Toque numa categoria para definir quanto podem gastar nela por mês. A barra fica <b style="color:#fcd34d">amarela</b> perto do limite e <b style="color:#fca5a5">vermelha</b> quando passa.
    <div class="act" style="margin-top:10px"><button class="s" data-act="sugerir-orc">${icon('repeat')}Preencher com a média dos últimos meses</button><button class="s" data-act="nova-cat">${icon('plus')}Nova categoria</button></div></div>
  <div class="bento">${CLASSE_KEYS.map(sec).join('')}
    ${card('trendUp', 'Categorias de receita', `<div>${rec.map((c) => `<div class="cl" data-act="edit-cat" data-id="${c.id}" tabindex="0"><span class="em">${esc(c.icone)}</span><div class="nm" style="margin:0"><span style="color:var(--tx);font:600 13.5px var(--body)">${esc(c.nome)}</span><span>${brl0(sum(lancDoMes(S.mes).filter((l) => l.categoria_id === c.id), (l) => l.valor))}</span></div></div>`).join('')}</div>`, { cls: 's12', c: 'g' })}
  </div>`;
};

/* ================= AJUSTES ================= */
VIEWS.ajustes = () => {
  const L = S.cfg.limites, me = S.membros.find((m) => m.user_id === S.user.id) || {};
  return `<div class="bento">
    ${card('user', 'Vocês', `${S.membros.map((m) => `<div class="kvr"><span>${esc(m.nome)}${m.user_id === S.user.id ? ' <span class="tag sm c">você</span>' : ''}</span><b style="font-weight:500;color:var(--mu)">${esc(m.email || '')}</b></div>`).join('')}
      ${S.membros.length < 2 ? '<div class="callout" style="margin:8px 0">Falta a segunda pessoa: abram o link do sistema no celular dela e toquem em <b>Criar conta</b>.</div>' : ''}
      <div class="fld" style="margin-top:12px"><label>Seu nome</label><div style="display:flex;gap:8px"><input id="meu-nome" value="${esc(me.nome || '')}"><button data-act="salvar-nome">Salvar</button></div></div>`,
      { cls: 's6', c: 'c', sub: 'Só os dois e-mails liberados nas regras do Firebase acessam os dados' })}
    ${card('pie', 'Limites da renda', `<div class="fg">
        <label><span><i class="sw" style="background:${COR.c}"></i>Essencial até %</span><input type="number" min="0" max="100" id="lim-essencial" value="${L.essencial}"></label>
        <label><span><i class="sw" style="background:${COR.v}"></i>Importante até %</span><input type="number" min="0" max="100" id="lim-importante" value="${L.importante}"></label>
        <label><span><i class="sw" style="background:${COR.o}"></i>Supérfluo até %</span><input type="number" min="0" max="100" id="lim-superfluo" value="${L.superfluo}"></label>
        <label><span><i class="sw" style="background:${COR.g}"></i>Guardar no mínimo %</span><input type="number" min="0" max="100" id="lim-guardar" value="${L.guardar}"></label>
        <label class="wf">Reserva de emergência = quantos meses de custo de vida?<input type="number" min="1" max="24" id="meses-reserva" value="${S.cfg.meses_reserva}"></label>
      </div><button class="p" data-act="salvar-limites">Salvar limites</button>`,
      { cls: 's6', sub: 'A regra clássica é 50% necessidades · 30% desejos · 20% guardar' })}
    ${card('card', 'Cartões de crédito', `${S.cartoes.length ? `<div class="alist">${S.cartoes.map((c) => `<div class="li" data-act="edit-cartao" data-id="${c.id}" tabindex="0"><span class="em">💳</span><div><b class="t">${esc(c.nome)}${c.ativo === false ? '<span class="pill">inativo</span>' : ''}</b><small>Fecha dia ${c.dia_fechamento} · vence dia ${c.dia_vencimento}${Number(c.limite) ? ' · limite ' + brl0(c.limite) : ''}</small></div>${icon('edit', 'style="width:16px;height:16px;color:var(--dim)"')}</div>`).join('')}</div>` : '<p class="mu">Nenhum cartão cadastrado.</p>'}`,
      { cls: 's6', c: 'v', sub: 'O fechamento e o vencimento definem em qual fatura cada parcela cai', r: `<button class="s" data-act="novo-cartao">${icon('plus')}Cartão</button>` })}
    ${card('download', 'Dados', `<p class="say" style="font-size:13px">Baixe tudo numa planilha para guardar uma cópia ou abrir no Excel.</p><div class="act" style="margin:0"><button data-act="csv-tudo">${icon('download')}Baixar todos os lançamentos</button></div>
      <p class="say" style="font-size:13px;margin-top:16px">Recebeu um arquivo de importação (lançamentos com comprovantes)? Abra aqui para conferir e lançar tudo de uma vez.</p>
      <div class="act" style="margin:0"><label class="fl">${icon('up')}Importar arquivo<input type="file" accept=".json,application/json" data-change="importar" hidden></label></div>
      <p class="hint">${S.db.demo ? 'Modo demonstração.' : `Banco de dados: Firebase · projeto ${esc((FIN_CFG.fb && FIN_CFG.fb.projectId) || '')}`}</p>
      ${!S.db.demo && FIN_CFG.fonte === 'local' ? '<button class="lnk" data-act="trocar-conexao">Trocar conexão do Firebase</button>' : ''}
      <div class="act"><button class="dg" data-act="logout">${icon('logout')}Sair da conta</button></div>`, { cls: 's6', c: 'g' })}
  </div>`;
};

/* ============ janelas e formulários ============ */
function openModal(html, { wide = false } = {}) {
  closeModal();
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal card ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  bg.addEventListener('pointerdown', (e) => { if (e.target === bg) bg._down = true; });
  bg.addEventListener('click', (e) => { if (e.target === bg && bg._down) closeModal(); bg._down = false; });
  document.body.appendChild(bg); document.body.style.overflow = 'hidden';
  setTimeout(() => { const f = bg.querySelector('[autofocus]'); if (f && innerWidth > 600) f.focus(); }, 60);
  return bg.firstElementChild;
}
function closeModal() { $$('.modal-bg').forEach((m) => m.remove()); document.body.style.overflow = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
const modalHead = (t, ic = 'edit', sub = '') => `<div class="fmh"><span class="ic">${icon(ic)}</span><div><h2>${t}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button class="ib" data-act="fechar" aria-label="Fechar">${icon('x')}</button></div>`;

function confirmar(msg, ok = 'Confirmar', perigo = false) {
  return new Promise((res) => {
    const m = openModal(`${modalHead('Confirmar', 'alert')}<p class="say" style="margin:0">${msg}</p>
      <div class="fmf"><button data-r="0">Cancelar</button><button class="${perigo ? 'dg' : 'p'}" data-r="1">${ok}</button></div>`);
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { closeModal(); res(b.dataset.r === '1'); } else if (e.target.closest('[data-act="fechar"]')) res(false); });
  });
}

async function comBotao(btn, fn) {
  const txt = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin" style="width:16px;height:16px;border-width:2px;margin:0;box-shadow:none"></span>';
  try { await fn(); } catch (e) { console.error(e); toast(traduzErro(e), 'err'); btn.disabled = false; btn.innerHTML = txt; return false; }
  return true;
}

/* ---------------- LANÇAMENTO ---------------- */
let F = null;
function novoLanc(pre = {}) {
  const d = ymOf(hoje()) === S.mes ? hoje() : comp(S.mes);
  F = { tipo: 'despesa', valor: 0, descricao: '', categoria_id: null, classe: null, data: d, forma_pagamento: 'pix', cartao_id: (S.cartoes.find((c) => c.ativo !== false) || {}).id || null, parcelas: 1, fixo: false, receber: false, devedor: '', recebido_em: null, obs: '', file: null, filePreview: null, comprovante: null, ...pre };
  renderLancForm();
}
function editarLanc(id) {
  const l = S.lanc.find((x) => x.id === id); if (!l) return;
  F = { ...l, file: null, filePreview: null, _grupo: l.parcelas > 1 && !!l.grupo, valorEdit: l.parcelas > 1 ? l.valor_total || l.valor * l.parcelas : l.valor };
  renderLancForm();
}
function syncF() {
  const m = $('.modal'); if (!m || !F) return;
  const g = (n) => m.querySelector(`[name="${n}"]`);
  if (g('valor')) F.valor = parseMoney(g('valor').value);
  if (g('descricao')) F.descricao = g('descricao').value.trim();
  if (g('data')) F.data = g('data').value || F.data;
  if (g('forma_pagamento')) F.forma_pagamento = g('forma_pagamento').value;
  if (g('cartao_id')) F.cartao_id = g('cartao_id').value || null;
  if (g('parcelas')) F.parcelas = Math.max(1, Math.min(48, parseInt(g('parcelas').value, 10) || 1));
  if (g('fixo')) F.fixo = g('fixo').checked;
  if (g('obs')) F.obs = g('obs').value.trim();
  if (g('receber')) F.receber = g('receber').checked;
  if (g('devedor')) F.devedor = g('devedor').value.trim();
  if (g('recebido')) F.recebido_em = g('recebido').checked ? (F.recebido_em || hoje()) : null;
}
function renderLancForm() {
  const ed = !!F.id;
  const grupo = ed && !!F._grupo;
  const cats = S.cats.filter((c) => c.tipo === F.tipo && (c.ativo !== false || c.id === F.categoria_id)).sort((a, b) => (CLASSE_KEYS.indexOf(a.classe) - CLASSE_KEYS.indexOf(b.classe)) || a.ordem - b.ordem);
  const valorShow = ed ? (grupo ? F.valorEdit : F.valor) : F.valor;
  const cartoes = S.cartoes.filter((c) => c.ativo !== false || c.id === F.cartao_id);
  const credito = F.tipo === 'despesa' && F.forma_pagamento === 'credito';
  let prev = '';
  if (credito && !grupo) {
    const cartao = cartaoById(F.cartao_id);
    const ps = dividirParcelas(F.valor || 0, F.parcelas || 1);
    const c0 = competenciaCartao(F.data, cartao, 0).slice(0, 7);
    const cN = competenciaCartao(F.data, cartao, (F.parcelas || 1) - 1).slice(0, 7);
    prev = `<div class="callout">${F.parcelas > 1 ? `<b>${F.parcelas}x de ${brl(ps[ps.length - 1])}</b>${ps[0] !== ps[ps.length - 1] ? ` (1ª de ${brl(ps[0])})` : ''} · ` : ''}${cartao ? `1ª parcela na fatura de <b>${ymLabel(c0)}</b>${F.parcelas > 1 ? `, última em <b>${ymLabel(cN)}</b>` : ''}.` : 'Cadastre o cartão (Ajustes) para o sistema saber em qual fatura cai.'}
      <div class="hint">No orçamento, a compra no cartão conta no mês em que a fatura vence.</div></div>`;
  }
  const html = `${modalHead(ed ? 'Editar lançamento' : 'Novo lançamento', 'receipt', ed ? '' : 'Gasto ou receita do casal')}
    <div class="tabs full" style="margin-bottom:14px">${['despesa', 'receita'].map((t) => `<button type="button" class="${F.tipo === t ? 'on' : ''}" data-act="f-tipo" data-v="${t}" ${grupo ? 'disabled' : ''}>${t === 'despesa' ? '💸 Gasto' : '💰 Receita'}</button>`).join('')}</div>
    <div class="fld"><label>${grupo ? 'Valor total da compra' : 'Valor'}</label><input class="money" name="valor" inputmode="decimal" placeholder="0,00" value="${moneyInput(valorShow)}" ${grupo ? 'disabled' : ''} autofocus></div>
    ${grupo ? `<div class="hint" style="margin:-6px 0 12px">Compra parcelada (${F.parcela}/${F.parcelas}). Para mudar valor, data ou parcelas, exclua e lance de novo.</div>` : ''}
    <div class="fld"><label>Descrição</label><input name="descricao" placeholder="${F.tipo === 'despesa' ? 'Ex.: Mercado do mês, iFood, conta de luz' : 'Ex.: Salário Anderson'}" value="${esc(F.descricao)}" maxlength="120"></div>
    <div class="fld"><label>Categoria</label><div class="catg">${cats.map((c) => `<button type="button" class="catb ${F.categoria_id === c.id ? 'on' : ''}" data-act="f-cat" data-id="${c.id}">${c.classe ? `<i style="background:${CLASSES[c.classe].cor}"></i>` : ''}<span class="e">${esc(c.icone)}</span>${esc(c.nome)}</button>`).join('')}</div></div>
    ${F.tipo === 'despesa' && !F.receber ? `<div class="fld"><label>Esse gasto foi…</label><div class="tabs full">${CLASSE_KEYS.map((k) => `<button type="button" class="${(F.classe || (catById(F.categoria_id) || {}).classe) === k ? 'on' : ''}" data-act="f-classe" data-v="${k}"><i class="sw" style="background:${CLASSES[k].cor}"></i>${CLASSES[k].nome}</button>`).join('')}</div>
      <div class="hint">Vem da categoria, mas dá para mudar só neste gasto.</div></div>` : ''}
    <div class="fg" style="grid-template-columns:1fr 1fr">
      <div class="fld"><label>${F.tipo === 'despesa' ? 'Data da compra' : 'Data'}</label><input type="date" name="data" value="${F.data}" ${grupo ? 'disabled' : ''}></div>
      <div class="fld"><label>Pagamento</label><select name="forma_pagamento" data-change="f-forma" ${grupo ? 'disabled' : ''}>${Object.entries(FORMAS).filter(([k]) => F.tipo === 'despesa' || k !== 'credito').map(([k, v]) => `<option value="${k}" ${F.forma_pagamento === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    </div>
    ${credito ? `<div class="fg" style="grid-template-columns:1fr 1fr">
      <div class="fld"><label>Cartão</label><select name="cartao_id" data-change="f-forma" ${grupo ? 'disabled' : ''}><option value="">— sem cartão —</option>${cartoes.map((c) => `<option value="${c.id}" ${F.cartao_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
      <div class="fld"><label>Parcelas</label><select name="parcelas" data-change="f-forma" ${grupo ? 'disabled' : ''}>${Array.from({ length: 24 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${F.parcelas === n ? 'selected' : ''}>${n === 1 ? 'À vista' : n + 'x'}</option>`).join('')}</select></div>
    </div>${prev}` : ''}
    ${!grupo ? `<label class="ckl"><input type="checkbox" name="fixo" ${F.fixo ? 'checked' : ''}> ${icon('repeat', 'style="width:16px;height:16px"')} Repete todo mês (conta fixa / salário)</label>` : ''}
    ${F.tipo === 'despesa' ? `<label class="ckl"><input type="checkbox" name="receber" data-change="f-forma" ${F.receber ? 'checked' : ''}> 🤝 Vão devolver esse valor (dinheiro emprestado)</label>
      ${F.receber ? `<div class="fg" style="grid-template-columns:1fr auto;align-items:end"><div class="fld"><label>Quem vai devolver</label><input name="devedor" value="${esc(F.devedor || '')}" placeholder="Ex.: Helano" maxlength="60"></div><label class="ckl" style="margin-bottom:14px"><input type="checkbox" name="recebido" ${F.recebido_em ? 'checked' : ''}> Já devolveu</label></div>
      <div class="hint" style="margin:-6px 0 12px">Fica em "A receber" no painel e não entra nos gastos do mês.</div>` : ''}` : ''}
    <div class="fld" style="margin-top:8px"><label>Comprovante</label>
      <div class="rcp">
        ${F.filePreview ? `<img src="${F.filePreview}" alt="Prévia do comprovante">` : F.file ? `<div class="ph">📄</div>` : F.comprovante ? `<div class="ph">📎</div>` : `<div class="ph">🧾</div>`}
        <div>
          <b>${F.file ? esc(F.file.name) : F.comprovante ? 'Comprovante anexado' : 'Foto ou PDF do comprovante'}</b>
          <div class="act" style="margin-top:6px" style="margin-top:6px">
            <label class="fl">${icon('camera')}${F.file || F.comprovante ? 'Trocar' : 'Anexar'}<input type="file" accept="image/*,application/pdf" data-change="f-file" hidden></label>
            ${F.comprovante && !F.file ? `<button type="button" class="s" data-act="ver-comp" data-p="${esc(F.comprovante)}">Ver</button>` : ''}
            ${F.file || F.comprovante ? `<button type="button" class="s dg" data-act="f-rm-file">Remover</button>` : ''}
          </div>
        </div>
      </div></div>
    <div class="fld"><label>Observação (opcional)</label><input name="obs" value="${esc(F.obs || '')}" maxlength="300"></div>
    ${ed && F.criado_por ? `<div class="hint">Lançado por ${esc(membroNome(F.criado_por))}${F.criado_em ? ' em ' + new Date(F.criado_em).toLocaleDateString('pt-BR') : ''}</div>` : ''}
    <div class="fmf">
      ${ed ? `<button class="dg" data-act="del-lanc">${icon('trash')} Excluir</button>` : '<span></span>'}
      <button class="p" data-act="salvar-lanc">${ed ? 'Salvar' : 'Lançar'}</button>
    </div>`;
  const m = $('.modal');
  if (m && $('.modal-bg')) { const st = m.scrollTop; m.innerHTML = html; m.scrollTop = st; } else openModal(html);
}

async function salvarLanc(btn) {
  syncF();
  const ed = !!F.id; const grupo = ed && !!F._grupo;
  if (!grupo && !(F.valor > 0)) return toast('Informe o valor.');
  if (!F.categoria_id) return toast('Escolha uma categoria.');
  const cat = catById(F.categoria_id);
  const classe = F.tipo === 'despesa' ? (F.classe || cat.classe || 'importante') : null;
  const ok = await comBotao(btn, async () => {
    let path = F.comprovante || null;
    if (F.file) { path = await S.db.upload(F.file); }
    if (F._oldFile && F._oldFile !== path) await limparArquivo(F._oldFile, F.id);
    const rec = F.tipo === 'despesa' && !!F.receber;
    const comum = { descricao: F.descricao, categoria_id: F.categoria_id, classe, obs: F.obs || null, comprovante: path, receber: rec, devedor: rec ? F.devedor || null : null, recebido_em: rec ? F.recebido_em || null : null };
    if (grupo) {
      const rows = await S.db.updateWhere('lancamentos', 'grupo', F.grupo, comum);
      putLocal('lanc', rows);
      toast('Alterado em todas as parcelas.');
      return;
    }
    const credito = F.tipo === 'despesa' && F.forma_pagamento === 'credito';
    const cartao = credito ? cartaoById(F.cartao_id) : null;
    const n = credito ? F.parcelas || 1 : 1;
    const base = { ...comum, tipo: F.tipo, data: F.data, forma_pagamento: F.forma_pagamento, cartao_id: credito ? F.cartao_id : null, fixo: n === 1 ? !!F.fixo : false };
    let rows;
    if (n > 1) {
      const g = uid(); const vals = dividirParcelas(F.valor, n);
      rows = vals.map((v, k) => ({ ...base, valor: v, parcela: k + 1, parcelas: n, valor_total: F.valor, grupo: g, competencia: competenciaCartao(F.data, cartao, k) }));
    } else {
      rows = [{ ...base, valor: F.valor, parcela: 1, parcelas: 1, valor_total: null, grupo: null, competencia: credito ? competenciaCartao(F.data, cartao, 0) : comp(ymOf(F.data)) }];
    }
    if (ed) {
      if (n > 1) {   // virou parcelado: troca por N lançamentos
        await S.db.remove('lancamentos', [F.id]); dropLocal('lanc', (x) => x.id === F.id);
        putLocal('lanc', await S.db.insert('lancamentos', rows));
      } else {
        const [r] = await S.db.update('lancamentos', F.id, rows[0]);
        putLocal('lanc', [{ ...(r || rows[0]), id: F.id }]);
      }
      toast('Lançamento atualizado.');
    } else {
      putLocal('lanc', await S.db.insert('lancamentos', rows));
      const cm = rows[0].competencia.slice(0, 7);
      toast(credito && cm !== ymOf(F.data) ? `Lançado! Entra na fatura de ${ymLabel(cm)}.` : 'Lançado!');
    }
  });
  if (ok) { closeModal(); F = null; renderView(); }
}
async function limparArquivo(path, exceptId) {
  if (!path) return;
  const usado = S.lanc.some((l) => l.comprovante === path && l.id !== exceptId && (!F || !F.grupo || l.grupo !== F.grupo));
  if (!usado) { try { await S.db.removeFiles([path]); } catch (e) { console.warn(e); } }
}
async function excluirLanc() {
  const l = F; const n = l.parcelas > 1 && l.grupo ? S.lanc.filter((x) => x.grupo === l.grupo).length : 1;
  if (!(await confirmar(n > 1 ? `Excluir esta compra e <b>todas as ${n} parcelas</b>?` : 'Excluir este lançamento?', 'Excluir', true))) { renderLancForm(); return; }
  try {
    if (n > 1) { await S.db.removeWhere('lancamentos', 'grupo', l.grupo); dropLocal('lanc', (x) => x.grupo === l.grupo); }
    else { await S.db.remove('lancamentos', [l.id]); dropLocal('lanc', (x) => x.id === l.id); }
    if (l.comprovante && !S.lanc.some((x) => x.comprovante === l.comprovante)) await S.db.removeFiles([l.comprovante]).catch(() => {});
    toast('Excluído.'); F = null; renderView();
  } catch (e) { toast(traduzErro(e), 'err'); }
}
async function verComprovante(path) {
  try {
    const url = await S.db.fileUrl(path);
    const pdf = /\.pdf$/i.test(path);
    const back = F ? () => renderLancForm() : null;
    const m = openModal(`${modalHead('Comprovante', 'clip')}${pdf ? `<p><a class="btnl" href="${url}" target="_blank" rel="noopener">${icon('clip')}Abrir PDF</a></p>` : `<img class="receipt-full" src="${url}" alt="Comprovante">`}
      <div class="fmf"><a class="btnl" href="${url}" target="_blank" rel="noopener">${icon('download')}Abrir em nova aba</a>${back ? '<button data-r="back">Voltar</button>' : '<span></span>'}</div>`, { wide: true });
    m.addEventListener('click', (e) => { if (e.target.closest('[data-r="back"]') && back) { closeModal(); back(); } });
  } catch (e) { toast(traduzErro(e), 'err'); }
}

/* ---------------- CARTÃO ---------------- */
function formCartao(id) {
  const c = id ? cartaoById(id) : { nome: '', dia_fechamento: 1, dia_vencimento: 10, limite: 0, ativo: true };
  const m = openModal(`${modalHead(id ? 'Editar cartão' : 'Novo cartão', 'card')}
    <div class="fld"><label>Nome do cartão</label><input id="c-nome" value="${esc(c.nome)}" placeholder="Ex.: Nubank Anderson" autofocus></div>
    <div class="fg" style="grid-template-columns:1fr 1fr">
      <div class="fld"><label>Dia que a fatura fecha</label><input type="number" min="1" max="31" id="c-fech" value="${c.dia_fechamento}"></div>
      <div class="fld"><label>Dia que a fatura vence</label><input type="number" min="1" max="31" id="c-venc" value="${c.dia_vencimento}"></div>
    </div>
    <div class="hint" style="margin:-6px 0 12px">Compras feitas no dia do fechamento ou depois caem na fatura seguinte.</div>
    <div class="fld"><label>Limite (opcional)</label><input inputmode="decimal" id="c-lim" value="${moneyInput(c.limite)}" placeholder="0,00"></div>
    ${id ? `<label class="ckl"><input type="checkbox" id="c-ativo" ${c.ativo !== false ? 'checked' : ''}> Cartão em uso</label>` : ''}
    <div class="fmf">${id ? `<button class="dg" data-act="del-cartao" data-id="${id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button class="p" data-act="salvar-cartao" data-id="${id || ''}">Salvar</button></div>`);
  return m;
}
async function salvarCartao(btn, id) {
  const row = { nome: $('#c-nome').value.trim(), dia_fechamento: +$('#c-fech').value, dia_vencimento: +$('#c-venc').value, limite: parseMoney($('#c-lim').value), ativo: $('#c-ativo') ? $('#c-ativo').checked : true };
  if (!row.nome) return toast('Dê um nome ao cartão.');
  if (!(row.dia_fechamento >= 1 && row.dia_fechamento <= 31 && row.dia_vencimento >= 1 && row.dia_vencimento <= 31)) return toast('Os dias precisam estar entre 1 e 31.');
  const ok = await comBotao(btn, async () => {
    if (id) { await S.db.update('cartoes', id, row); Object.assign(cartaoById(id), row); }
    else putLocal('cartoes', await S.db.insert('cartoes', row));
  });
  if (ok) { closeModal(); toast('Cartão salvo.'); renderView(); }
}

/* ---------------- METAS ---------------- */
function formMeta(id) {
  const m0 = id ? S.metas.find((m) => m.id === id) : { nome: '', tipo: 'objetivo', valor_alvo: 0, icone: '🎯', ativo: true };
  openModal(`${modalHead(id ? 'Editar meta' : 'Nova meta', 'target')}
    <div class="fg" style="grid-template-columns:1fr 1fr" style="grid-template-columns:80px 1fr"><div class="fld"><label>Ícone</label><input id="m-ic" value="${esc(m0.icone)}" maxlength="4" style="text-align:center;font-size:20px"></div>
    <div class="fld"><label>Nome</label><input id="m-nome" value="${esc(m0.nome)}" placeholder="Ex.: Abrir nosso negócio" autofocus></div></div>
    <div class="fld"><label>Tipo</label><select id="m-tipo">${[['reserva', 'Reserva de emergência'], ['investimento', 'Dinheiro para investir'], ['objetivo', 'Outro objetivo']].map(([k, v]) => `<option value="${k}" ${m0.tipo === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="fld"><label>Valor da meta</label><input inputmode="decimal" id="m-alvo" value="${moneyInput(m0.valor_alvo)}" placeholder="0,00"><div class="hint">Na reserva, deixe 0 para o sistema sugerir pelo custo de vida.</div></div>
    <div class="fmf">${id ? `<button class="dg" data-act="del-meta" data-id="${id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button class="p" data-act="salvar-meta" data-id="${id || ''}">Salvar</button></div>`);
}
async function salvarMeta(btn, id) {
  const row = { nome: $('#m-nome').value.trim(), icone: $('#m-ic').value.trim() || '🎯', tipo: $('#m-tipo').value, valor_alvo: parseMoney($('#m-alvo').value) };
  if (!row.nome) return toast('Dê um nome à meta.');
  const ok = await comBotao(btn, async () => {
    if (id) { await S.db.update('metas', id, row); Object.assign(S.metas.find((m) => m.id === id), row); }
    else putLocal('metas', await S.db.insert('metas', { ...row, ativo: true, ordem: S.metas.length + 1 }));
  });
  if (ok) { closeModal(); renderView(); }
}
function formMov(metaId, sinal = 1, valor = 0, movId = null) {
  const mv = movId ? S.movs.find((x) => x.id === movId) : null;
  if (mv) { metaId = mv.meta_id; sinal = mv.valor >= 0 ? 1 : -1; valor = Math.abs(mv.valor); }
  const metas = S.metas.filter((m) => m.ativo !== false);
  openModal(`${modalHead(mv ? 'Editar movimentação' : sinal > 0 ? 'Guardar dinheiro' : 'Retirar dinheiro', 'piggy')}
    <div class="tabs full" style="margin-bottom:14px"><button type="button" class="${sinal > 0 ? 'on' : ''}" data-act="mv-sinal" data-v="1">${icon('down')} Guardar</button><button type="button" class="${sinal < 0 ? 'on' : ''}" data-act="mv-sinal" data-v="-1">${icon('up')} Retirar</button></div>
    <input type="hidden" id="mv-sinal" value="${sinal}">
    <div class="fld"><label>Valor</label><input class="money" inputmode="decimal" id="mv-valor" value="${moneyInput(valor)}" placeholder="0,00" autofocus></div>
    <div class="fld"><label>Meta</label><select id="mv-meta">${metas.map((m) => `<option value="${m.id}" ${m.id === metaId ? 'selected' : ''}>${esc(m.icone + ' ' + m.nome)} — ${brl(saldoMeta(m.id))}</option>`).join('')}</select></div>
    <div class="fg" style="grid-template-columns:1fr 1fr"><div class="fld"><label>Data</label><input type="date" id="mv-data" value="${mv ? mv.data : ymOf(hoje()) === S.mes ? hoje() : comp(S.mes)}"></div>
    <div class="fld"><label>Observação</label><input id="mv-obs" value="${esc(mv ? mv.obs || '' : '')}" placeholder="Ex.: CDB, poupança…"></div></div>
    <div class="hint">Registre aqui quando transferirem dinheiro para a poupança/aplicação. Ele sai da “sobra livre” do mês.</div>
    <div class="fmf">${mv ? `<button class="dg" data-act="del-mov" data-id="${mv.id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button class="p" data-act="salvar-mov" data-id="${mv ? mv.id : ''}">Salvar</button></div>`);
}
async function salvarMov(btn, id) {
  const v = parseMoney($('#mv-valor').value); const s = +$('#mv-sinal').value;
  if (!(v > 0)) return toast('Informe o valor.');
  const row = { meta_id: $('#mv-meta').value, valor: v * s, data: $('#mv-data').value || hoje(), obs: $('#mv-obs').value.trim() || null };
  if (!row.meta_id) return toast('Crie uma meta primeiro.');
  const ok = await comBotao(btn, async () => {
    if (id) { await S.db.update('movimentos', id, row); Object.assign(S.movs.find((m) => m.id === id), row); }
    else putLocal('movs', await S.db.insert('movimentos', row));
  });
  if (ok) { closeModal(); toast(s > 0 ? 'Guardado! 💪' : 'Retirada registrada.'); renderView(); }
}

/* ---------------- CATEGORIA ---------------- */
function formCat(id) {
  const c = id ? catById(id) : { nome: '', tipo: 'despesa', classe: 'superfluo', icone: '•', orcamento: 0, ativo: true };
  openModal(`${modalHead(id ? 'Editar categoria' : 'Nova categoria', 'pie')}
    <div class="fg" style="grid-template-columns:1fr 1fr" style="grid-template-columns:80px 1fr"><div class="fld"><label>Ícone</label><input id="k-ic" value="${esc(c.icone)}" maxlength="4" style="text-align:center;font-size:20px"></div>
    <div class="fld"><label>Nome</label><input id="k-nome" value="${esc(c.nome)}" autofocus></div></div>
    <div class="fld"><label>É gasto ou receita?</label><select id="k-tipo" ${id ? 'disabled' : ''}><option value="despesa" ${c.tipo === 'despesa' ? 'selected' : ''}>Gasto</option><option value="receita" ${c.tipo === 'receita' ? 'selected' : ''}>Receita</option></select></div>
    <div class="fld" id="k-classe-wrap"><label>Tipo de gasto</label><div class="tabs full">${CLASSE_KEYS.map((k) => `<button type="button" class="${c.classe === k ? 'on' : ''}" data-act="k-classe" data-v="${k}"><i class="sw" style="background:${CLASSES[k].cor}"></i>${CLASSES[k].nome}</button>`).join('')}</div><input type="hidden" id="k-classe" value="${c.classe || 'superfluo'}">
      <div class="hint" style="margin-top:6px"><b>Essencial</b>: sem isso a casa para. <b>Importante</b>: necessário mas controlável. <b>Supérfluo</b>: dá para cortar.</div></div>
    <div class="fld"><label>Orçamento por mês</label><input inputmode="decimal" id="k-orc" value="${moneyInput(c.orcamento)}" placeholder="0,00 = sem limite"></div>
    ${id ? `<label class="ckl"><input type="checkbox" id="k-ativo" ${c.ativo !== false ? 'checked' : ''}> Categoria em uso (desmarque para esconder)</label>` : ''}
    <div class="fmf">${id ? `<button class="dg" data-act="del-cat" data-id="${id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button class="p" data-act="salvar-cat" data-id="${id || ''}">Salvar</button></div>`);
  const t = $('#k-tipo'); const w = $('#k-classe-wrap');
  const upd = () => w.classList.toggle('hidden', t.value === 'receita'); t.addEventListener('change', upd); upd();
}
async function salvarCat(btn, id) {
  const tipo = $('#k-tipo').value;
  const row = { nome: $('#k-nome').value.trim(), icone: $('#k-ic').value.trim() || '•', classe: tipo === 'receita' ? null : $('#k-classe').value, orcamento: parseMoney($('#k-orc').value), ativo: $('#k-ativo') ? $('#k-ativo').checked : true };
  if (!row.nome) return toast('Dê um nome à categoria.');
  const ok = await comBotao(btn, async () => {
    if (id) { await S.db.update('categorias', id, row); Object.assign(catById(id), row); }
    else putLocal('cats', await S.db.insert('categorias', { ...row, tipo, ordem: 50 + S.cats.length }));
  });
  if (ok) { closeModal(); renderView(); }
}

/* ---------------- IMPORTAR (arquivo com lançamentos e comprovantes) ---------------- */
let IMP = null;
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
async function abrirImportacao(file) {
  let pk = null;
  try { pk = JSON.parse(await file.text()); } catch (e) { pk = null; }
  if (!pk || pk.app !== 'nossas-financas' || !Array.isArray(pk.itens) || !pk.itens.length) return toast('Esse arquivo não é uma importação do Nossas Finanças.', 'err');
  const minYm = pk.itens.map((i) => String(i.data).slice(0, 7)).sort()[0];
  await garantirPeriodo(minYm);
  const ja = new Set(S.lanc.map((l) => l.imp).filter(Boolean));
  const q = semAcento(pk.quem);
  const quem = (q && S.membros.find((m) => semAcento(m.nome).includes(q) || semAcento(m.email).includes(q))) || S.membros.find((m) => m.user_id === S.user.id);
  const acha = (h) => { const x = semAcento(h); return x ? S.membros.find((m) => semAcento(m.nome).includes(x) || semAcento(m.email).includes(x)) : null; };
  IMP = { pk, itens: pk.itens.map((i) => { const m = acha(i.quem); return { ...i, dup: !!i.imp && ja.has(i.imp), quemId: m ? m.user_id : null }; }), quem: quem ? quem.user_id : S.user.id };
  renderImportacao();
}
function renderImportacao() {
  const { pk, itens } = IMP, novos = itens.filter((i) => !i.dup);
  const gastos = sum(novos.filter((i) => i.tipo !== 'receita' && !i.receber), (i) => i.valor);
  const receb = sum(novos.filter((i) => i.receber), (i) => i.valor), entr = sum(novos.filter((i) => i.tipo === 'receita'), (i) => i.valor);
  const fotos = novos.filter((i) => i.comprovante).length;
  const linha = (i) => {
    const cl = i.tipo !== 'receita' && !i.receber ? CLASSES[i.classe || (i.cat || {}).classe] || CLASSES.importante : null;
    return `<div class="li${i.dup ? ' dup' : ''}"><span class="em">${esc((i.cat && i.cat.icone) || '•')}${cl ? `<i style="background:${cl.cor};box-shadow:0 0 8px ${cl.cor}"></i>` : ''}</span>
      <div><b class="t"><span style="overflow:hidden;text-overflow:ellipsis">${esc(i.descricao)}</span>${i.fixo ? `<span class="pill">${icon('repeat')}fixo</span>` : ''}${i.comprovante ? `<span class="pill" title="Com comprovante">${icon('clip')}</span>` : ''}${i.receber ? '<span class="pill rcb">a receber</span>' : ''}${i.dup ? '<span class="pill">já importado</span>' : ''}</b>
      <small>${esc([fmtDate(i.data), i.cat ? i.cat.nome : '', FORMAS[i.forma_pagamento] || '', i.quemId ? 'pago por ' + membroNome(i.quemId) : ''].filter(Boolean).join(' · '))}</small></div>
      <div class="vl2"><b class="${i.tipo === 'receita' ? 'rec' : ''}">${i.tipo === 'receita' ? '+ ' : ''}${brl(i.valor)}</b><small style="color:${i.receber ? 'var(--c2)' : cl ? cl.cor : 'var(--dim)'}">${i.receber ? (i.devedor ? 'de ' + esc(i.devedor) : 'a receber') : cl ? cl.nome : 'receita'}</small></div></div>`;
  };
  openModal(`${modalHead('Importar lançamentos', 'up', esc(pk.titulo || 'Confira antes de lançar'))}
    <div class="kvr"><span>Gastos</span><b>${brl(gastos)}</b></div>
    ${entr ? `<div class="kvr"><span>Receitas</span><b class="good">${brl(entr)}</b></div>` : ''}
    ${receb ? `<div class="kvr"><span>A receber (não conta como gasto)</span><b>${brl(receb)}</b></div>` : ''}
    <div class="kvr"><span>Com comprovante anexado</span><b>${fotos} de ${novos.length}</b></div>
    ${S.membros.length > 1 ? `<div class="fld" style="margin-top:12px"><label>Lançar em nome de${IMP.itens.some((i) => i.quemId) ? ' (os marcados com “pago por” ficam com quem pagou)' : ''}</label><select id="imp-quem">${S.membros.map((m) => `<option value="${m.user_id}" ${m.user_id === IMP.quem ? 'selected' : ''}>${esc(m.nome || m.email)}</option>`).join('')}</select></div>` : ''}
    ${itens.some((i) => i.dup) ? `<div class="callout" style="margin-top:10px">${itens.filter((i) => i.dup).length} desses já foram importados antes e serão pulados.</div>` : ''}
    <div class="alist imp-l">${itens.map(linha).join('')}</div>
    <div class="fmf"><button data-act="fechar">Cancelar</button><button class="p" data-act="importar-ok" ${novos.length ? '' : 'disabled'}>${novos.length ? `Importar ${novos.length} lançamento${novos.length === 1 ? '' : 's'}` : 'Nada novo para importar'}</button></div>`, { wide: true });
}
async function dataURLParaFile(d, nome) { const b = await (await fetch(d)).blob(); return new File([b], nome, { type: b.type || 'image/jpeg' }); }
async function confirmarImportacao(btn) {
  if (!IMP) return;
  const sel = $('#imp-quem'), quem = sel ? sel.value : IMP.quem;
  const novos = IMP.itens.filter((i) => !i.dup);
  let feitos = 0;
  const ok = await comBotao(btn, async () => {
    const catId = {};
    for (const i of novos) {
      const c = i.cat || {}, tipoC = c.tipo || (i.tipo === 'receita' ? 'receita' : 'despesa'), key = tipoC + '|' + semAcento(c.nome);
      if (catId[key]) continue;
      let cat = S.cats.find((x) => x.tipo === tipoC && semAcento(x.nome) === semAcento(c.nome));
      if (!cat) { [cat] = await S.db.insert('categorias', { nome: c.nome || 'Outros', icone: c.icone || '•', tipo: tipoC, classe: tipoC === 'receita' ? null : c.classe || 'importante', orcamento: 0, ativo: true, ordem: 50 + S.cats.length }); putLocal('cats', [cat]); }
      catId[key] = cat.id;
    }
    for (const i of novos) {
      btn.innerHTML = `<span class="spin" style="width:16px;height:16px;border-width:2px;margin:0 8px 0 0;box-shadow:none"></span>${feitos + 1} de ${novos.length}`;
      const c = i.cat || {}, tipo = i.tipo === 'receita' ? 'receita' : 'despesa', tipoC = c.tipo || tipo;
      const comprovante = i.comprovante ? await S.db.upload(await dataURLParaFile(i.comprovante, (i.imp || 'comprovante') + '.jpg')) : null;
      const row = { tipo, valor: Number(i.valor), descricao: i.descricao || '', categoria_id: catId[tipoC + '|' + semAcento(c.nome)], classe: tipo === 'despesa' ? i.classe || c.classe || 'importante' : null,
        data: i.data, competencia: comp(ymOf(i.data)), forma_pagamento: FORMAS[i.forma_pagamento] ? i.forma_pagamento : 'pix', cartao_id: null, parcela: 1, parcelas: 1, valor_total: null, grupo: null,
        fixo: !!i.fixo, obs: i.obs || null, comprovante, receber: tipo === 'despesa' && !!i.receber, devedor: i.receber ? i.devedor || null : null, recebido_em: null, imp: i.imp || null, criado_por: i.quemId || quem };
      putLocal('lanc', await S.db.insert('lancamentos', row));
      feitos++;
    }
  });
  if (ok) {
    const ym = novos.map((i) => String(i.data).slice(0, 7)).sort().pop();
    closeModal(); IMP = null; toast(`${feitos} lançamentos importados.`);
    S.mes = ym; S.view = 'lancamentos'; S.filtros = { tipo: 'todos', classe: '', quem: '', q: '', cat: '' }; renderView(); scrollTo(0, 0);
  } else if (feitos) toast(`${feitos} foram lançados antes do erro. Abra o arquivo de novo para terminar: os já lançados são pulados.`, 'err');
}

/* ============ ações, login e inicialização ============ */
window.FIN_CFG = (() => {
  const ok = (c) => c && c.apiKey && c.projectId && !/COLE_AQUI/i.test(JSON.stringify(c));
  if (ok(window.FIN_FIREBASE)) return { fb: window.FIN_FIREBASE, fonte: 'arquivo' };
  try { const c = JSON.parse(store.get('fin_firebase') || 'null'); if (ok(c)) return { fb: c, fonte: 'local' }; } catch (e) {}
  return { fonte: null };
})();


/* ---------- ações (cliques) ---------- */
const ACT = {
  nav: (d) => { S.view = d.v; renderView(); scrollTo(0, 0); },
  mes: async (d) => { S.mes = ymAdd(S.mes, +d.d); await garantirPeriodo(S.mes); renderView(); },
  fechar: () => { closeModal(); F = null; },
  logout: async () => { if (await confirmar('Sair da conta neste aparelho?', 'Sair')) { await S.db.signOut(); location.reload(); } },
  'sair-demo': () => { if (window.FIN_FORCE_DEMO) return toast('Esta é só a prévia. O sistema de verdade abre pelo link do GitHub.'); location.href = location.pathname; },
  'novo-lanc': () => novoLanc(),
  'edit-lanc': (d) => editarLanc(d.id),
  'f-tipo': (d) => { syncF(); if (F.tipo !== d.v) { F.tipo = d.v; F.categoria_id = null; F.classe = null; if (d.v === 'receita' && F.forma_pagamento === 'credito') F.forma_pagamento = 'pix'; } renderLancForm(); },
  'f-cat': (d) => { syncF(); F.categoria_id = d.id; F.classe = null; renderLancForm(); },
  'f-classe': (d) => { syncF(); F.classe = d.v; renderLancForm(); },
  'f-rm-file': () => { syncF(); if (F.comprovante) F._oldFile = F.comprovante; F.comprovante = null; F.file = null; F.filePreview = null; renderLancForm(); },
  'ver-comp': (d) => { syncF(); verComprovante(d.p); },
  'salvar-lanc': (d, b) => salvarLanc(b),
  'del-lanc': () => { syncF(); excluirLanc(); },
  filtro: (d) => { S.filtros[d.k] = d.v; renderView(); },
  'limpar-filtros': () => { S.filtros = { tipo: 'todos', classe: '', quem: '', q: '', cat: '' }; renderView(); },
  'ver-cat': (d) => { if (!d.id) return; S.filtros = { tipo: 'despesa', classe: '', quem: '', q: '', cat: d.id }; S.view = 'lancamentos'; renderView(); scrollTo(0, 0); },
  'novo-cartao': () => formCartao(),
  'edit-cartao': (d) => formCartao(d.id),
  'salvar-cartao': (d, b) => salvarCartao(b, d.id),
  'del-cartao': async (d) => {
    const n = S.lanc.filter((l) => l.cartao_id === d.id).length;
    if (!(await confirmar(`Excluir este cartão?${n ? ` Os ${n} lançamentos dele continuam, mas ficam sem cartão. Se só parou de usar, prefira desmarcar "Cartão em uso".` : ''}`, 'Excluir', true))) return;
    try { await S.db.updateWhere('lancamentos', 'cartao_id', d.id, { cartao_id: null }); await S.db.remove('cartoes', [d.id]); dropLocal('cartoes', (c) => c.id === d.id); S.lanc.forEach((l) => { if (l.cartao_id === d.id) l.cartao_id = null; }); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'nova-meta': () => formMeta(),
  'edit-meta': (d) => formMeta(d.id),
  'salvar-meta': (d, b) => salvarMeta(b, d.id),
  'del-meta': async (d) => {
    const m = S.metas.find((x) => x.id === d.id);
    if (!(await confirmar(`Excluir a meta <b>${esc(m.nome)}</b> e todo o histórico dela (${brl(saldoMeta(m.id))} registrados)?`, 'Excluir', true))) return;
    try { await S.db.removeWhere('movimentos', 'meta_id', d.id); await S.db.remove('metas', [d.id]); dropLocal('metas', (x) => x.id === d.id); dropLocal('movs', (x) => x.meta_id === d.id); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  mov: (d) => formMov(d.id, +d.s),
  'edit-mov': (d) => formMov(null, 1, 0, d.id),
  'mv-sinal': (d, b) => { $('#mv-sinal').value = d.v; $$('[data-act="mv-sinal"]').forEach((x) => x.classList.toggle('on', x === b)); },
  'salvar-mov': (d, b) => salvarMov(b, d.id),
  'del-mov': async (d) => {
    if (!(await confirmar('Excluir esta movimentação?', 'Excluir', true))) return;
    try { await S.db.remove('movimentos', [d.id]); dropLocal('movs', (x) => x.id === d.id); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'guardar-sobra': (d) => {
    const res = metaReserva(); const inv = metaInvest();
    let alvo = res;
    if (res && Number(res.valor_alvo) > 0 && saldoMeta(res.id) >= Number(res.valor_alvo) && inv) alvo = inv;
    formMov((alvo || S.metas[0] || {}).id, 1, Math.floor(+d.v));
  },
  'usar-sug-reserva': async (d) => {
    try { await S.db.update('metas', d.id, { valor_alvo: +d.v }); S.metas.find((m) => m.id === d.id).valor_alvo = +d.v; toast('Meta da reserva atualizada.'); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'nova-cat': () => formCat(),
  'edit-cat': (d) => formCat(d.id),
  'k-classe': (d, b) => { $('#k-classe').value = d.v; $$('[data-act="k-classe"]').forEach((x) => x.classList.toggle('on', x === b)); },
  'salvar-cat': (d, b) => salvarCat(b, d.id),
  'del-cat': async (d) => {
    const n = S.lanc.filter((l) => l.categoria_id === d.id).length;
    if (!(await confirmar(`Excluir esta categoria?${n ? ` ${n} lançamentos vão ficar sem categoria. Melhor desmarcar "Categoria em uso".` : ''}`, 'Excluir', true))) return;
    try { await S.db.updateWhere('lancamentos', 'categoria_id', d.id, { categoria_id: null }); await S.db.remove('categorias', [d.id]); dropLocal('cats', (c) => c.id === d.id); S.lanc.forEach((l) => { if (l.categoria_id === d.id) l.categoria_id = null; }); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'sugerir-orc': async () => {
    let ms = mesesAnteriores(S.mes, 3); if (!ms.length) ms = [S.mes];
    const rs = ms.map(resumo);
    const sug = S.cats.filter((c) => c.tipo === 'despesa' && c.ativo !== false).map((c) => {
      const media = sum(rs, (r) => r.porCat[c.id] || 0) / rs.length;
      const v = Math.ceil((c.classe === 'superfluo' ? media * 0.7 : media) / 10) * 10;
      return { c, v };
    }).filter((x) => x.v > 0);
    if (!sug.length) return toast('Ainda não há gastos suficientes para calcular.');
    if (!(await confirmar(`Preencher o orçamento de ${sug.length} categorias com a média de ${ms.length === 1 ? '1 mês' : ms.length + ' meses'}? Supérfluos já vêm com <b>30% de corte</b>.`, 'Preencher'))) return;
    try { for (const { c, v } of sug) { await S.db.update('categorias', c.id, { orcamento: v }); c.orcamento = v; } toast('Orçamento preenchido.'); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'copiar-fixos': async () => {
    // usa o mês da compra (não o da fatura), para contas fixas no cartão também caírem certo
    const ant = S.lanc.filter((l) => l.fixo && l.parcelas <= 1 && ymOf(l.data) === ymAdd(S.mes, -1));
    const atual = S.lanc.filter((l) => ymOf(l.data) === S.mes);
    const novos = ant.filter((l) => !atual.some((a) => a.fixo && a.descricao === l.descricao && a.categoria_id === l.categoria_id));
    if (!novos.length) return toast('As contas fixas já estão neste mês.');
    if (!(await confirmar(`Trazer ${novos.length} contas fixas para ${ymLabel(S.mes)}?<br><span class="hint">Total: ${brl(sum(novos, (l) => l.valor))}. Depois ajuste os valores que mudaram (ex.: conta de luz).</span>`, 'Trazer'))) return;
    const rows = novos.map((l) => {
      const dia = Math.min(+l.data.slice(8, 10), daysIn(S.mes));
      const data = `${S.mes}-${pad(dia)}`;
      const cartao = l.forma_pagamento === 'credito' ? cartaoById(l.cartao_id) : null;
      return { tipo: l.tipo, descricao: l.descricao, valor: l.valor, data, competencia: cartao ? competenciaCartao(data, cartao, 0) : comp(S.mes), categoria_id: l.categoria_id, classe: l.classe, forma_pagamento: l.forma_pagamento, cartao_id: l.cartao_id, parcela: 1, parcelas: 1, fixo: true, obs: l.obs };
    });
    try { putLocal('lanc', await S.db.insert('lancamentos', rows)); toast(`${rows.length} contas fixas lançadas.`); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  csv: () => baixarCSV(lancFiltrados(), `lancamentos-${S.mes}.csv`),
  'csv-tudo': async () => { await garantirPeriodo('2000-01'); baixarCSV(S.lanc.slice().sort((a, b) => a.data.localeCompare(b.data)), 'lancamentos-todos.csv'); },
  'salvar-nome': async () => {
    const nome = $('#meu-nome').value.trim(); if (!nome) return;
    try { await S.db.updateMembro(S.user.id, { nome }); S.membros.find((m) => m.user_id === S.user.id).nome = nome; toast('Nome salvo.'); renderShell(); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'salvar-limites': async () => {
    const L = {}; for (const k of ['essencial', 'importante', 'superfluo', 'guardar']) L[k] = Math.max(0, Math.min(100, +$('#lim-' + k).value || 0));
    const mr = Math.max(1, Math.min(24, +$('#meses-reserva').value || 6));
    const tot = L.essencial + L.importante + L.superfluo + L.guardar;
    if (tot > 100 && !(await confirmar(`Os limites somam ${tot}% (mais que 100% da renda). Salvar mesmo assim?`, 'Salvar'))) return;
    try { await S.db.upsert('config', [{ chave: 'limites', valor: L }, { chave: 'meses_reserva', valor: mr }], 'chave'); S.cfg.limites = L; S.cfg.meses_reserva = mr; toast('Limites salvos.'); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  recebi: async (d) => {
    const l = S.lanc.find((x) => x.id === d.id); if (!l) return;
    if (!(await confirmar(`Marcar ${brl(l.valor)}${l.devedor ? ' de <b>' + esc(l.devedor) + '</b>' : ''} como devolvido?`, 'Recebi'))) return;
    try { await S.db.update('lancamentos', l.id, { recebido_em: hoje() }); l.recebido_em = hoje(); toast('Marcado como devolvido.'); renderView(); } catch (e) { toast(traduzErro(e), 'err'); }
  },
  'importar-ok': (d, b) => confirmarImportacao(b),
  'trocar-conexao': async () => { if (await confirmar('Apagar a conexão salva neste aparelho e configurar de novo?', 'Trocar')) { store.del('fin_firebase'); location.reload(); } },
};

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const fn = ACT[a.dataset.act]; if (!fn) return;
  if (a.tagName === 'BUTTON' || a.tagName === 'A') e.preventDefault();
  fn(a.dataset, a, e);
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.row[data-act], .cat-line[data-act]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('change', async (e) => {
  const t = e.target; const k = t.dataset.change; if (!k) return;
  if (k === 'filtro') { S.filtros[t.dataset.k] = t.value; renderView(); }
  if (k === 'f-forma') { syncF(); renderLancForm(); }
  if (k === 'importar') { const f = t.files && t.files[0]; if (f) await abrirImportacao(f); t.value = ''; }
  if (k === 'f-file') {
    const file = t.files && t.files[0]; if (!file) return;
    if (file.size > 15 * 1024 * 1024) return toast('Arquivo muito grande.');
    syncF(); if (F.comprovante) F._oldFile = F.comprovante; F.comprovante = null; F.file = file;
    F.filePreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    renderLancForm();
  }
});
let _buscaT;
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.input === 'busca') { clearTimeout(_buscaT); _buscaT = setTimeout(() => { S.filtros.q = t.value; const pos = t.selectionStart; renderView(); const n = $('[data-input="busca"]'); n.focus(); n.setSelectionRange(pos, pos); }, 250); }
  if (t.dataset.input === 'sim') { S._simGuardar = parseMoney(t.value); $('#sim-out').innerHTML = simOut(S._simGuardar); }
});

function baixarCSV(ls, nome) {
  const cols = ['Data', 'Mês do orçamento', 'Tipo', 'Descrição', 'Categoria', 'Classe', 'Valor', 'Pagamento', 'Cartão', 'Parcela', 'Lançado por', 'Observação'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = ls.map((l) => { const c = catById(l.categoria_id); const k = cartaoById(l.cartao_id);
    return [fmtDate(l.data), l.competencia.slice(0, 7), l.tipo === 'receita' ? 'Receita' : 'Gasto', l.descricao, c ? c.nome : '', l.tipo === 'despesa' ? CLASSES[classeDe(l)].nome : '', String(l.valor).replace('.', ','), FORMAS[l.forma_pagamento], k ? k.nome : '', l.parcelas > 1 ? `${l.parcela}/${l.parcelas}` : '', membroNome(l.criado_por), l.obs || ''].map(q).join(';'); });
  const blob = new Blob(['﻿' + [cols.map(q).join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- carregar dados ---------- */
const MESES_AO_VIVO = 6; // meses anteriores mantidos em tempo real (o resto carrega sob demanda)
const num = (r, ks) => { ks.forEach((k) => { if (r[k] != null) r[k] = Number(r[k]); }); return r; };
const NORMALIZA = {
  membros: (rs) => rs.map((m) => ({ ...m, user_id: m.user_id || m.id, id: m.id || m.user_id })),
  categorias: (rs) => rs.map((c) => num(c, ['orcamento', 'ordem'])).sort((a, b) => (a.ordem || 0) - (b.ordem || 0)),
  cartoes: (rs) => rs.map((c) => num(c, ['limite', 'dia_fechamento', 'dia_vencimento'])),
  metas: (rs) => rs.map((m) => num(m, ['valor_alvo', 'ordem'])),
  movimentos: (rs) => rs.map((m) => num(m, ['valor'])),
  lancamentos: (rs) => rs.map((l) => num(l, ['valor', 'valor_total', 'parcela', 'parcelas'])),
};
const CHAVE = { membros: 'membros', categorias: 'cats', cartoes: 'cartoes', metas: 'metas', movimentos: 'movs', lancamentos: 'lanc' };
function aplicarConfig(config) {
  for (const c of config) {
    if (c.chave === 'limites') S.cfg.limites = { ...S.cfg.limites, ...c.valor };
    if (c.chave === 'meses_reserva') S.cfg.meses_reserva = Number(c.valor) || 6;
  }
}
function aplicarLanc(rows) {
  const vivos = new Set(rows.map((l) => l.id));
  S.lanc = [...S._lancOld.filter((l) => !vivos.has(l.id)), ...NORMALIZA.lancamentos(rows)];
}

/* modo demonstração: carrega tudo de uma vez */
async function carregarTudo() {
  const from = ymAdd(S.mes, -12);
  const tabelas = ['membros', 'categorias', 'cartoes', 'metas', 'movimentos'];
  const res = await Promise.all([...tabelas.map((t) => S.db.all(t)), S.db.all('config'), S.db.all('lancamentos', { gte: { competencia: comp(from) }, order: 'competencia' })]);
  tabelas.forEach((t, i) => { S[CHAVE[t]] = NORMALIZA[t](res[i]); });
  aplicarConfig(res[5]); S._lancOld = []; aplicarLanc(res[6]);
  S.loadedFrom = from;
}

/* Firebase: tudo em tempo real — o que um lança aparece na hora no celular do outro */
let _renderT = null, _renderPendente = false;
function agendarRender() {
  clearTimeout(_renderT);
  _renderT = setTimeout(() => {
    if (!$('#main')) return;
    const a = document.activeElement;
    if (a && $('#main').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { _renderPendente = true; return; }
    renderView();
  }, 150);
}
document.addEventListener('focusout', () => { if (_renderPendente) { _renderPendente = false; setTimeout(agendarRender, 50); } });

function ligarTempoReal() {
  const from = ymAdd(ymOf(hoje()), -MESES_AO_VIVO);
  S.loadedFrom = from; S._lancOld = [];
  const fontes = [
    ['membros', {}], ['categorias', {}], ['cartoes', {}], ['metas', {}], ['movimentos', {}], ['config', {}],
    ['lancamentos', { gte: { competencia: comp(from) }, order: 'competencia' }],
  ];
  return new Promise((resolve, reject) => {
    let faltam = fontes.length; let pronto = false;
    for (const [t, opts] of fontes) {
      let primeira = true;
      S.db.listen(t, opts, (rows) => {
        if (t === 'config') aplicarConfig(rows);
        else if (t === 'lancamentos') aplicarLanc(rows);
        else S[CHAVE[t]] = NORMALIZA[t](rows);
        if (primeira) { primeira = false; if (--faltam === 0) { pronto = true; resolve(); } }
        else if (pronto) agendarRender();
      }, (err) => { if (!pronto) reject(err); else toast(traduzErro(err), 'err'); });
    }
  });
}

async function garantirPeriodo(ym) {
  const need = ymAdd(ym, -6);
  if (!S.loadedFrom || need >= S.loadedFrom) return;
  try {
    const mais = NORMALIZA.lancamentos(await S.db.all('lancamentos', { gte: { competencia: comp(need) }, order: 'competencia' }));
    const ids = new Set(S.lanc.map((l) => l.id));
    const novos = mais.filter((l) => !ids.has(l.id));
    S._lancOld.push(...novos); S.lanc.push(...novos);
    S.loadedFrom = need;
  } catch (e) { toast(traduzErro(e), 'err'); }
}

/* ---------- telas de entrada ---------- */
const telaCentral = (inner) => { $('#app').innerHTML = `<div class="lgn"><div class="card lgc">${inner}</div></div>`; };
const topoLogin = (titulo, sub) => `<div class="lgo">${LOGOS(60)}</div><div class="crumb" style="text-align:center"><b>Nossas</b> · Finanças do casal</div><h1 class="lgt">${titulo}</h1><p class="lgs">${sub}</p>`;
const renderLoading = (msg = 'Carregando…') => { $('#app').innerHTML = `<div class="loading"><div><div class="spin"></div>${msg}</div></div>`; };
function renderErro(msg) {
  telaCentral(`${topoLogin('Algo deu <span>errado</span>', '')}<p class="err" style="margin-top:-10px">${esc(msg)}</p><button class="p blk" style="margin-top:16px" onclick="location.reload()">Tentar de novo</button>`);
}

function renderLogin(modo = 'entrar', msg = '') {
  const criar = modo === 'criar';
  telaCentral(`
    ${topoLogin(criar ? 'Criar <span>conta</span>' : 'Acesso ao <span>sistema</span>', criar ? 'Use o e-mail que foi liberado nas regras do Firebase' : 'Controle financeiro do casal')}
    <form id="f-login">
      ${criar ? `<div class="fi">${icon('user')}<input name="nome" placeholder="Seu nome" autocomplete="given-name" required></div>` : ''}
      <div class="fi">${icon('mail')}<input type="email" name="email" placeholder="E-mail" autocomplete="email" required></div>
      <div class="fi">${icon('lock')}<input type="password" name="senha" placeholder="Senha (mínimo 6 caracteres)" minlength="6" autocomplete="${criar ? 'new-password' : 'current-password'}" required></div>
      <button class="p blk" type="submit" style="padding:13px;margin-top:4px">${criar ? 'Criar conta' : 'Entrar'} ${icon('arrow')}</button>
      ${msg ? `<p class="${msg.startsWith('✓') ? 'ok-msg' : 'err'}">${esc(msg.replace(/^✓\s*/, ''))}</p>` : ''}
    </form>
    <div class="lgl">
      <button class="lnk" id="l-toggle">${criar ? 'Já tenho conta — entrar' : 'Primeira vez? Criar conta'}</button>
      ${!criar ? '<button class="lnk" id="l-esqueci">Esqueci a senha</button>' : ''}
    </div>`);
  $('#l-toggle').onclick = () => renderLogin(criar ? 'entrar' : 'criar');
  if ($('#l-esqueci')) $('#l-esqueci').onclick = async () => {
    const email = $('#f-login').email.value.trim(); if (!email) return renderLogin('entrar', 'Digite seu e-mail acima e toque em "Esqueci a senha" de novo.');
    try { await S.db.resetSenha(email); renderLogin('entrar', '✓ Enviamos um link para ' + email + ' para criar uma nova senha (olhe também o spam).'); } catch (e) { renderLogin('entrar', traduzErro(e)); }
  };
  $('#f-login').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; const btn = f.querySelector('button[type=submit]');
    const email = f.email.value.trim().toLowerCase(), senha = f.senha.value;
    btn.disabled = true; btn.textContent = 'Aguarde…';
    try {
      if (criar) { const r = await S.db.signUp(email, senha, f.nome.value.trim()); await entrar(r.user); }
      else await entrar(await S.db.signIn(email, senha));
    } catch (err) { renderLogin(modo, traduzErro(err)); }
  };
}

function renderNaoMembro() {
  telaCentral(`${topoLogin('Acesso <span>bloqueado</span>', `O e-mail <b>${esc(S.user.email)}</b> entrou, mas não está liberado para ver os dados do casal.`)}
    <div class="callout">No Firebase, abra <b>Firestore Database → Regras</b> e confira se os dois e-mails estão escritos certinho (tudo minúsculo) e se você clicou em <b>Publicar</b>.</div>
    <button class="blk" style="margin-top:14px" id="nm-sair">Sair</button>`);
  $('#nm-sair').onclick = async () => { await S.db.signOut(); location.reload(); };
}

/* lê o bloco "const firebaseConfig = {...}" que o Firebase mostra */
function lerFirebaseConfig(txt) {
  const out = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = String(txt).match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[k] = m[1];
  }
  return out;
}
function renderSetup(msg = '') {
  telaCentral(`
    ${topoLogin('Ligar ao <span>Firebase</span>', 'Falta só conectar o banco de dados')}
    <div class="callout" style="margin-bottom:14px">No Firebase: <b>Configurações do projeto → Seus apps → Web</b>. Copie o bloco <b>const firebaseConfig = { … }</b> e cole abaixo.<br><span class="mu">O melhor é colar no arquivo <b>config.js</b> antes de publicar, assim vale para os dois celulares. Aqui fica salvo só neste aparelho.</span></div>
    <form id="f-setup">
      <textarea name="cfg" rows="7" placeholder='const firebaseConfig = {&#10;  apiKey: "...",&#10;  authDomain: "...",&#10;  projectId: "...",&#10;  ...&#10;};' required></textarea>
      ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      <button class="p blk" style="padding:13px;margin-top:12px">Conectar ${icon('arrow')}</button>
    </form>
    <div class="lgl"><button class="lnk" id="s-demo">Ver demonstração com dados de exemplo</button></div>`);
  $('#s-demo').onclick = () => { location.href = location.pathname + '?demo=1'; };
  $('#f-setup').onsubmit = (e) => {
    e.preventDefault();
    const c = lerFirebaseConfig(e.target.cfg.value);
    if (!c.apiKey || !c.projectId) return renderSetup('Não achei apiKey e projectId no texto colado. Copie o bloco inteiro.');
    store.set('fin_firebase', JSON.stringify(c)); location.reload();
  };
}

async function entrar(user) {
  S.user = user; renderLoading();
  try { await S.db.garantirMembro(user); }
  catch (e) { if (/permission/i.test(String(e.code || e.message))) return renderNaoMembro(); console.error(e); return renderErro(traduzErro(e)); }
  try {
    if (S.db.listen) { await criarDadosIniciais(); await ligarTempoReal(); }
    else await carregarTudo();
  } catch (e) { console.error(e); return /permission/i.test(String(e.code || e.message)) ? renderNaoMembro() : renderErro(traduzErro(e)); }
  renderShell(); renderView();
}

async function boot() {
  document.body.insertAdjacentHTML('afterbegin', GRAD_DEFS);
  const params = new URLSearchParams(location.search);
  if (params.has('demo') || window.FIN_FORCE_DEMO) { S.db = new DemoDB(gerarDemo()); return entrar(await S.db.user()); }
  if (!FIN_CFG.fonte) return renderSetup();
  if (!window.firebase) return renderErro('O arquivo firebase.js não carregou. Confira se ele está na pasta publicada.');
  try { S.db = new FireDB(FIN_CFG.fb); } catch (e) { return renderErro(traduzErro(e)); }
  renderLoading();
  const user = await S.db.user();
  if (!user) return renderLogin();
  await entrar(user);
}
document.addEventListener('DOMContentLoaded', boot);

/* ============ dados de exemplo (modo demonstração) ============ */
function gerarDemo() {
  let seed = 20261122;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const between = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const now = new Date().toISOString();
  const eu = { id: 'u-anderson', email: 'anderson@exemplo.com' };
  const ela = { id: 'u-esposa', email: 'esposa@exemplo.com' };
  const catDefs = [
    ['Moradia (aluguel/prestação)', 'essencial', '🏠', 0], ['Energia, água e gás', 'essencial', '💡', 380], ['Internet e celular', 'essencial', '📶', 0],
    ['Mercado', 'essencial', '🛒', 1100], ['Transporte e combustível', 'essencial', '⛽', 400], ['Saúde e farmácia', 'essencial', '💊', 0],
    ['Educação', 'essencial', '📚', 0], ['Dívidas e empréstimos', 'essencial', '🧾', 0],
    ['Roupas e calçados', 'importante', '👕', 200], ['Manutenção (casa/veículo)', 'importante', '🔧', 0], ['Cuidados pessoais', 'importante', '💇', 120],
    ['Família e presentes', 'importante', '🎁', 0], ['Pets', 'importante', '🐾', 0],
    ['Delivery e lanches', 'superfluo', '🍔', 250], ['Restaurantes e bares', 'superfluo', '🍽️', 200], ['Lazer e passeios', 'superfluo', '🎉', 200],
    ['Assinaturas e streaming', 'superfluo', '📺', 0], ['Compras por impulso', 'superfluo', '🛍️', 150], ['Outros supérfluos', 'superfluo', '✨', 0],
  ];
  const categorias = catDefs.map(([nome, classe, icone, orcamento], i) => ({ id: 'c' + i, nome, tipo: 'despesa', classe, icone, orcamento, ordem: i, ativo: true, criado_em: now }));
  categorias.push({ id: 'r1', nome: 'Salário', tipo: 'receita', classe: null, icone: '💼', orcamento: 0, ordem: 30, ativo: true, criado_em: now },
    { id: 'r2', nome: 'Renda extra', tipo: 'receita', classe: null, icone: '💰', orcamento: 0, ordem: 31, ativo: true, criado_em: now },
    { id: 'r3', nome: 'Outras entradas', tipo: 'receita', classe: null, icone: '➕', orcamento: 0, ordem: 32, ativo: true, criado_em: now });
  const C = Object.fromEntries(categorias.map((c) => [c.nome.split(/[\s,(]/)[0], c.id]));
  const nub = { id: 'k1', nome: 'Nubank', dia_fechamento: 3, dia_vencimento: 10, limite: 9000, ativo: true, criado_em: now };
  const inter = { id: 'k2', nome: 'Inter', dia_fechamento: 25, dia_vencimento: 5, limite: 5000, ativo: true, criado_em: now };
  const lanc = [];
  const hj = hoje(); const M = ymOf(hj);
  const add = (o) => {
    if (o.data > hj) return;
    const cartao = o.cartao_id === 'k1' ? nub : o.cartao_id === 'k2' ? inter : null;
    const n = o.parcelas || 1;
    const quem = o.quem || (rnd() < 0.5 ? eu.id : ela.id);
    if (n > 1) {
      const g = uid(); const vals = dividirParcelas(o.valor, n);
      vals.forEach((v, k) => lanc.push({ id: uid(), tipo: 'despesa', descricao: o.d, valor: v, data: o.data, competencia: competenciaCartao(o.data, cartao, k), categoria_id: o.c, classe: o.classe || null, forma_pagamento: 'credito', cartao_id: o.cartao_id, parcela: k + 1, parcelas: n, valor_total: o.valor, grupo: g, fixo: false, comprovante: k === 0 ? 'demo/x' : 'demo/x', obs: null, criado_por: quem, criado_em: now }));
      return;
    }
    const credito = o.forma === 'credito';
    lanc.push({ id: uid(), tipo: o.tipo || 'despesa', descricao: o.d, valor: o.valor, data: o.data, competencia: credito ? competenciaCartao(o.data, cartao, 0) : comp(ymOf(o.data)), categoria_id: o.c, classe: o.classe || null, forma_pagamento: o.forma || 'pix', cartao_id: credito ? o.cartao_id : null, parcela: 1, parcelas: 1, valor_total: null, grupo: null, fixo: !!o.fixo, comprovante: rnd() < 0.55 ? 'demo/x' : null, obs: null, criado_por: quem, criado_em: now });
  };
  for (let i = -5; i <= 0; i++) {
    const ym = ymAdd(M, i); const d = (n) => `${ym}-${pad(Math.min(n, daysIn(ym)))}`;
    const piora = i >= -1 ? 1.35 : 1; // últimos meses com mais supérfluos (para o painel ter o que apontar)
    add({ tipo: 'receita', d: 'Salário Anderson', valor: 3900, data: d(5), c: 'r1', forma: 'transferencia', fixo: true, quem: eu.id });
    add({ tipo: 'receita', d: 'Salário Esposa', valor: 3100, data: d(5), c: 'r1', forma: 'transferencia', fixo: true, quem: ela.id });
    if (rnd() < 0.5) add({ tipo: 'receita', d: 'Freela fim de semana', valor: between(150, 400), data: d(18), c: 'r2', forma: 'pix', quem: eu.id });
    add({ d: 'Aluguel', valor: 1250, data: d(10), c: C.Moradia, forma: 'pix', fixo: true });
    add({ d: 'Conta de luz', valor: between(210, 300), data: d(15), c: C.Energia, forma: 'boleto', fixo: true });
    add({ d: 'Conta de água', valor: between(70, 95), data: d(15), c: C.Energia, forma: 'boleto', fixo: true });
    add({ d: 'Internet + 2 celulares', valor: 219.8, data: d(12), c: C.Internet, forma: 'debito', fixo: true });
    add({ d: 'Empréstimo consignado', valor: 340, data: d(20), c: C['Dívidas'], forma: 'boleto', fixo: true });
    add({ d: 'Mercado do mês', valor: between(380, 470), data: d(6), c: C.Mercado, forma: 'credito', cartao_id: 'k1' });
    add({ d: 'Mercado', valor: between(260, 360), data: d(16), c: C.Mercado, forma: 'debito' });
    add({ d: 'Feira e açougue', valor: between(120, 190), data: d(24), c: C.Mercado, forma: 'pix' });
    for (const dd of [3, 13, 23]) add({ d: 'Combustível', valor: between(110, 150), data: d(dd), c: C.Transporte, forma: 'credito', cartao_id: 'k1' });
    add({ d: 'Farmácia', valor: between(35, 110), data: d(9), c: C['Saúde'], forma: 'pix' });
    if (rnd() < 0.6) add({ d: pick(['Roupa trabalho', 'Tênis', 'Camisetas']), valor: between(120, 290), data: d(14), c: C.Roupas, forma: 'credito', cartao_id: 'k2' });
    add({ d: pick(['Salão', 'Barbeiro', 'Cosméticos']), valor: between(45, 130), data: d(11), c: C.Cuidados, forma: 'pix' });
    if (rnd() < 0.4) add({ d: 'Presente aniversário', valor: between(80, 160), data: d(21), c: C['Família'], forma: 'pix' });
    const nDel = Math.round((7 + rnd() * 4) * piora);
    for (let k = 0; k < nDel; k++) add({ d: pick(['iFood', 'Lanche', 'Açaí', 'Pizza', 'Café da padaria', 'Sorvete', 'Hambúrguer']), valor: between(14, 62), data: d(1 + Math.floor(rnd() * 28)), c: C.Delivery, forma: pick(['pix', 'credito', 'debito']), cartao_id: 'k1' });
    add({ d: 'Jantar fora', valor: between(95, 170) * piora, data: d(8), c: C.Restaurantes, forma: 'credito', cartao_id: 'k1' });
    if (rnd() < 0.6) add({ d: 'Barzinho', valor: between(60, 130), data: d(22), c: C.Restaurantes, forma: 'pix' });
    add({ d: pick(['Cinema', 'Praia', 'Passeio']), valor: between(70, 180), data: d(19), c: C.Lazer, forma: 'pix' });
    add({ d: 'Netflix', valor: 44.9, data: d(7), c: C.Assinaturas, forma: 'credito', cartao_id: 'k1', fixo: true });
    add({ d: 'Spotify', valor: 21.9, data: d(7), c: C.Assinaturas, forma: 'credito', cartao_id: 'k1', fixo: true });
    add({ d: 'Amazon Prime', valor: 19.9, data: d(7), c: C.Assinaturas, forma: 'credito', cartao_id: 'k1', fixo: true });
    const nImp = i >= -1 ? 3 : 1;
    for (let k = 0; k < nImp; k++) add({ d: pick(['Shopee', 'Mercado Livre', 'Loja do shopping']), valor: between(45, 210), data: d(2 + Math.floor(rnd() * 26)), c: C.Compras, forma: 'credito', cartao_id: 'k1' });
  }
  add({ d: 'Smart TV 55"', valor: 2499, data: `${ymAdd(M, -3)}-12`, c: C.Compras, forma: 'credito', cartao_id: 'k1', parcelas: 10 });
  add({ d: 'Geladeira nova', valor: 3290, data: `${ymAdd(M, -1)}-18`, c: C['Manutenção'], forma: 'credito', cartao_id: 'k2', parcelas: 10 });
  add({ d: 'Celular', valor: 1899, data: `${M}-02`, c: C.Compras, forma: 'credito', cartao_id: 'k1', parcelas: 12 });

  const metas = [
    { id: 'm1', nome: 'Reserva de emergência', tipo: 'reserva', valor_alvo: 0, icone: '🛟', ordem: 1, ativo: true, criado_em: now },
    { id: 'm2', nome: 'Dinheiro para investir', tipo: 'investimento', valor_alvo: 20000, icone: '🚀', ordem: 2, ativo: true, criado_em: now },
  ];
  const mv = (meta, valor, ym, dia, obs) => ({ id: uid(), meta_id: meta, valor, data: `${ym}-${pad(dia)}`, obs, criado_por: eu.id, criado_em: now });
  const movimentos = [
    mv('m1', 1500, ymAdd(M, -5), 6, 'Saldo que já tínhamos'), mv('m1', 300, ymAdd(M, -4), 6, 'Poupança'), mv('m1', 250, ymAdd(M, -3), 6, 'Poupança'),
    mv('m1', 400, ymAdd(M, -1), 6, 'CDB liquidez diária'), mv('m2', 200, ymAdd(M, -1), 25, 'Tesouro Selic'), mv('m1', 150, M, 6, 'CDB'),
  ].filter((m) => m.data <= hj);
  return {
    user: eu,
    tables: {
      membros: [{ id: eu.id, user_id: eu.id, nome: 'Anderson', email: eu.email, criado_em: now }, { id: ela.id, user_id: ela.id, nome: 'Esposa', email: ela.email, criado_em: now }],
      categorias, cartoes: [nub, inter], lancamentos: lanc, metas, movimentos,
      config: [{ id: 'limites', chave: 'limites', valor: { essencial: 50, importante: 15, superfluo: 15, guardar: 20 } }, { id: 'meses_reserva', chave: 'meses_reserva', valor: 6 }],
    },
  };
}
