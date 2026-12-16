// Zero-dependency Node server: static site + contact API + password-protected admin.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Minimal .env loader (handles Windows line endings, a BOM, spaces and quotes)
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (!m || m[1] in process.env) return;
    let v = m[2];
    if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
    process.env[m[1]] = v;
  });
} catch {}

const PORT = process.env.PORT || 3000;
const ADMIN_USER = (process.env.ADMIN_USER || 'admin');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const PUBLIC = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data', 'enquiries.json');
const NOTICES_FILE = path.join(__dirname, 'data', 'notices.json');
const FILES_DIR = path.join(__dirname, 'data', 'uploads');
const MAX_PDF = 15 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const readData = () => { try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; } };
const writeData = d => {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DATA_FILE);
};

const readNotices = () => {
  try { return JSON.parse(fs.readFileSync(NOTICES_FILE, 'utf8')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); } catch { return []; }
};
const writeNotices = d => {
  fs.mkdirSync(path.dirname(NOTICES_FILE), { recursive: true });
  const tmp = NOTICES_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, NOTICES_FILE);
};
const INDUSTRIES = ['Media', 'Consulting', 'Government Advisory', 'BFSI', 'ITeS', 'Urban Infrastructure', 'EdTech', 'Vocational Education', 'Conferences & Events', 'Other'];
const FUNCTIONS = ['HR & Recruitment', 'Finance & Accounts', 'Sales & Business Development', 'Marketing & Communications', 'Operations', 'Technology', 'Administration', 'Legal & Compliance', 'Training & Development', 'Other'];
const JOB_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const sameOrigin = req => { try { return !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };
const cleanName = n => {
  let x = String(n || '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').trim().slice(0, 120) || 'document';
  return /\.pdf$/i.test(x) ? x : x + '.pdf';
};


// ---- Careers, applications and site links ----
const JOBS_FILE = path.join(__dirname, 'data', 'jobs.json');
const APPS_FILE = path.join(__dirname, 'data', 'applications.json');
const SITE_FILE = path.join(__dirname, 'data', 'site.json');
const RESUME_DIR = path.join(__dirname, 'data', 'resumes');
const MAX_RESUME = 5 * 1024 * 1024;
const MIME = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
// Optional starting values from .env: WHATSAPP, LINKEDIN_URL, X_URL, INSTAGRAM_URL (admin Settings override them)
const DEFAULT_SITE = { email: process.env.CONTACT_EMAIL || 'shreyas@talentprogress.in', whatsapp: String(process.env.WHATSAPP || '').replace(/\D/g, ''), linkedin: process.env.LINKEDIN_URL || '', x: process.env.X_URL || '', instagram: process.env.INSTAGRAM_URL || '' };
const socialUrl = (v, re) => { v = clean(v, 200); if (!v) return ''; try { const u = new URL(v); if (u.protocol !== 'https:' || !re.test(u.hostname)) throw 0; return u.href; } catch { return null; } };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); };
const getSite = () => ({ ...DEFAULT_SITE, ...readJson(SITE_FILE, {}) });
const byNew = a => a.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
const longText = (v, n) => String(v || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, n);
const resumeType = (name, buf) => {
  const m = String(name || '').match(/\.(pdf|docx|doc)$/i);
  if (!m) return null;
  const e = m[1].toLowerCase();
  if (e === 'pdf' && buf.slice(0, 5).toString() === '%PDF-') return 'pdf';
  if (e === 'docx' && buf.slice(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return 'docx';
  if (e === 'doc' && buf.slice(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return 'doc';
  return null;
};

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

// Simple per-IP rate limit: 5 submissions / 10 min
const hits = new Map();
const limited = (ip, k = 'c') => {
  const now = Date.now(), win = 10 * 60 * 1000;
  const arr = (hits.get(k + ip) || []).filter(t => now - t < win);
  arr.push(now); hits.set(k + ip, arr);
  return arr.length > 5;
};

const safeEq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const clientIp = req => {
  const d = req.socket.remoteAddress || 'unknown';
  // Behind nginx on the same machine, use the real visitor IP it forwards
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(d) ? String(req.headers['x-real-ip'] || d).trim() : d;
};

// Admin login: saved (hashed) credentials in data/admin.json win over the .env values
const CRED_FILE = path.join(__dirname, 'data', 'admin.json');
const loadCreds = () => { try { return JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')); } catch { return null; } };
let creds = loadCreds();
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64);
const adminEnabled = () => !!creds || !!ADMIN_PASSWORD;
const currentUser = () => creds ? creds.user : ADMIN_USER;
const checkLogin = (u, p) => {
  if (creds) {
    const want = Buffer.from(creds.hash, 'hex');
    const got = hashPw(p, Buffer.from(creds.salt, 'hex'));
    return safeEq(u, creds.user) && want.length === got.length && crypto.timingSafeEqual(want, got);
  }
  return ADMIN_PASSWORD !== '' && safeEq(u, ADMIN_USER) && safeEq(p, ADMIN_PASSWORD);
};
const saveCreds = (user, password) => {
  const salt = crypto.randomBytes(16);
  const c = { user, salt: salt.toString('hex'), hash: hashPw(password, salt).toString('hex') };
  fs.mkdirSync(path.dirname(CRED_FILE), { recursive: true });
  const tmp = CRED_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(c), { mode: 0o600 });
  fs.renameSync(tmp, CRED_FILE);
  creds = c;
};

// Lock an IP out for 10 minutes after 20 failed logins
const fails = new Map();
const recent = ip => (fails.get(ip) || []).filter(t => Date.now() - t < 10 * 60 * 1000);
const lockedOut = ip => recent(ip).length >= 20;
const noteFail = ip => { const a = recent(ip); a.push(Date.now()); fails.set(ip, a); };

// Session login (cookie). Stateless signed token, so it keeps working on serverless hosts
// (Vercel etc.) where each request can run on a different instance with no shared memory.
const SESSION_MS = 12 * 60 * 60 * 1000;
const sessionSecret = () => crypto.createHash('sha256')
  .update(String(process.env.SESSION_SECRET || '') + '|' + (creds ? creds.hash : ADMIN_USER + ':' + ADMIN_PASSWORD)).digest();
const signSession = exp => exp + '.' + crypto.createHmac('sha256', sessionSecret()).update(String(exp)).digest('hex');
const makeSession = () => signSession(Date.now() + SESSION_MS);
const validSession = tok => {
  const i = String(tok || '').indexOf('.');
  if (i < 1) return false;
  const exp = Number(tok.slice(0, i));
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const want = Buffer.from(signSession(exp)), got = Buffer.from(tok);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
};
const getCookie = (req, name) => {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
};
const isAdmin = req => adminEnabled() && validSession(getCookie(req, 'tp_admin'));
const cookieFlags = req => 'Path=/; HttpOnly; SameSite=Strict' + ((req.socket && req.socket.encrypted) || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');
const needAuth = res => {
  res.writeHead(401, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: adminEnabled() ? 'Please log in.' : 'Admin is disabled. Set ADMIN_PASSWORD in .env and restart.' }));
};

const readRaw = (req, max) => new Promise((resolve, reject) => {
  let size = 0, over = false; const chunks = [];
  req.on('data', c => { size += c.length; if (size > max) over = true; else if (!over) chunks.push(c); });
  req.on('end', () => over ? reject(new Error('too large')) : resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
const readBody = (req, max = 10000) => readRaw(req, max).then(b => b.toString());

const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (p === '/api/admin/login' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    const ip = clientIp(req);
    if (lockedOut(ip)) return send(res, 429, { error: 'Too many failed attempts. Try again in 10 minutes.' });
    if (!adminEnabled()) return send(res, 503, { error: 'Admin is disabled. Set ADMIN_PASSWORD in .env and restart the server.' });
    let b;
    try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
    if (!checkLogin(String(b.user || ''), String(b.password || ''))) {
      noteFail(ip);
      return send(res, 401, { error: 'Incorrect user ID or password.' });
    }
    const tok = makeSession();
    res.setHeader('Set-Cookie', `tp_admin=${tok}; Max-Age=${SESSION_MS / 1000}; ${cookieFlags(req)}`);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/logout' && req.method === 'POST') {
    res.setHeader('Set-Cookie', `tp_admin=; Max-Age=0; ${cookieFlags(req)}`);
    return send(res, 200, { ok: true });
  }

  if (req.method === 'POST' && p === '/api/contact') {
    const ip = clientIp(req);
    if (limited(ip)) return send(res, 429, { error: 'Too many requests. Please try again later.' });
    let b;
    try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
    if (b.website) return send(res, 200, { ok: true }); // honeypot: silently drop bots
    const entry = { name: clean(b.name, 100), email: clean(b.email, 150), phone: clean(b.phone, 30), message: clean(b.message, 2000) };
    if (!entry.name || !EMAIL.test(entry.email) || entry.message.length < 5)
      return send(res, 400, { error: 'Please provide a valid name, email and message.' });
    const all = readData();
    all.push({ id: crypto.randomUUID(), ...entry, createdAt: new Date().toISOString() });
    writeData(all);
    return send(res, 201, { ok: true });
  }

  if (p === '/api/admin/enquiries') {
    if (!isAdmin(req)) return needAuth(res);
    if (req.method === 'GET') return send(res, 200, readData().reverse());
    if (req.method === 'DELETE') {
      if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
      const id = url.searchParams.get('id');
      writeData(readData().filter(e => e.id !== id));
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/notices' && req.method === 'GET') {
    return send(res, 200, readNotices().map(n => ({ id: n.id, title: n.title, message: n.message, createdAt: n.createdAt, pdf: n.pdf ? { id: n.pdf.id, name: n.pdf.name, size: n.pdf.size } : null })));
  }

  const fm = p.match(/^\/files\/([0-9a-f-]{36})$/);
  if (fm && req.method === 'GET') {
    const n = readNotices().find(x => x.pdf && x.pdf.id === fm[1]);
    const f = path.join(FILES_DIR, fm[1] + '.pdf');
    if (!n || !fs.existsSync(f)) return send(res, 404, 'Not found', 'text/plain');
    const ascii = n.pdf.name.replace(/[^\x20-\x7e]/g, '_');
    res.writeHead(200, {
      'Content-Type': 'application/pdf', 'Content-Length': fs.statSync(f).size,
      'Content-Disposition': `${url.searchParams.get('view') === '1' ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(n.pdf.name)}`,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300'
    });
    return fs.createReadStream(f).pipe(res);
  }

  if (p === '/api/admin/upload' && req.method === 'POST') {
    if (!isAdmin(req)) return needAuth(res);
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    let buf;
    try { buf = await readRaw(req, MAX_PDF); } catch { return send(res, 413, { error: 'File is too large. Maximum size is 15 MB.' }); }
    if (buf.length < 8 || buf.slice(0, 5).toString() !== '%PDF-') return send(res, 400, { error: 'Only PDF files are allowed.' });
    const id = crypto.randomUUID();
    fs.mkdirSync(FILES_DIR, { recursive: true });
    fs.writeFileSync(path.join(FILES_DIR, id + '.pdf'), buf);
    return send(res, 201, { id, name: cleanName(url.searchParams.get('name')), size: buf.length });
  }

  if (p === '/api/admin/settings') {
    if (!isAdmin(req)) return needAuth(res);
    if (req.method === 'GET') return send(res, 200, { user: currentUser() });
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
      let b;
      try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
      if (!checkLogin(currentUser(), String(b.currentPassword || ''))) return send(res, 403, { error: 'Current password is incorrect.' });
      const user = String(b.newUser || '').trim();
      const pw = String(b.newPassword || '');
      if (!/^[A-Za-z0-9._@-]{3,40}$/.test(user)) return send(res, 400, { error: 'User ID must be 3 to 40 characters: letters, numbers and . _ @ -' });
      if (pw.length < 8 || pw.length > 128) return send(res, 400, { error: 'Password must be 8 to 128 characters.' });
      saveCreds(user, pw);
      return send(res, 200, { ok: true, user });
    }
  }

  if (p === '/api/admin/notices') {
    if (!isAdmin(req)) return needAuth(res);
    if (req.method === 'GET') return send(res, 200, readNotices());
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    if (req.method === 'POST') {
      let b;
      try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
      const title = clean(b.title, 120);
      const message = String(b.message || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, 2000);
      if (!title) return send(res, 400, { error: 'Please enter a title.' });
      let pdf = null;
      if (b.pdf) {
        const f = UUID.test(String(b.pdf.id)) && path.join(FILES_DIR, b.pdf.id + '.pdf');
        if (!f || !fs.existsSync(f)) return send(res, 400, { error: 'Uploaded PDF was not found. Upload it again.' });
        pdf = { id: b.pdf.id, name: cleanName(b.pdf.name), size: fs.statSync(f).size };
      }
      const all = readNotices();
      const notice = { id: crypto.randomUUID(), title, message, pdf, createdAt: new Date().toISOString() };
      all.push(notice); writeNotices(all);
      return send(res, 201, notice);
    }
    if (req.method === 'DELETE') {
      const id = url.searchParams.get('id');
      const all = readNotices(), n = all.find(x => x.id === id);
      if (!n) return send(res, 404, { error: 'Not found' });
      if (n.pdf && UUID.test(n.pdf.id)) fs.rmSync(path.join(FILES_DIR, n.pdf.id + '.pdf'), { force: true });
      writeNotices(all.filter(x => x.id !== id));
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/site' && req.method === 'GET') return send(res, 200, getSite());
  if (p === '/api/job-meta' && req.method === 'GET') return send(res, 200, { industries: INDUSTRIES, functions: FUNCTIONS, types: JOB_TYPES });
  if (p === '/api/jobs' && req.method === 'GET') return send(res, 200, byNew(readJson(JOBS_FILE, [])));

  if (p === '/api/apply' && req.method === 'POST') {
    if (limited(clientIp(req), 'a')) return send(res, 429, { error: 'Too many requests. Please try again later.' });
    let b;
    try { b = JSON.parse(await readBody(req, 8 * 1024 * 1024)); } catch { return send(res, 400, { error: 'Invalid request, or the file is too large (maximum 5 MB).' }); }
    if (b.website) return send(res, 200, { ok: true });
    const a = { name: clean(b.name, 100), email: clean(b.email, 150), phone: clean(b.phone, 30), note: longText(b.note, 1000) };
    if (!a.name || !EMAIL.test(a.email)) return send(res, 400, { error: 'Please enter your name and a valid email.' });
    const r = b.resume || {};
    const buf = Buffer.from(String(r.data || ''), 'base64');
    if (!buf.length) return send(res, 400, { error: 'Please attach your resume.' });
    if (buf.length > MAX_RESUME) return send(res, 413, { error: 'Resume is too large. Maximum size is 5 MB.' });
    const type = resumeType(r.name, buf);
    if (!type) return send(res, 400, { error: 'Resume must be a PDF, DOC or DOCX file.' });
    const job = readJson(JOBS_FILE, []).find(j => j.id === b.jobId);
    const id = crypto.randomUUID();
    fs.mkdirSync(RESUME_DIR, { recursive: true });
    fs.writeFileSync(path.join(RESUME_DIR, id + '.' + type), buf);
    const apps = readJson(APPS_FILE, []);
    apps.push({ id, ...a, jobId: job ? job.id : null, jobTitle: job ? job.title : null, jobType: job ? job.type : null,
      jobIndustry: job ? (job.industry || null) : null, jobFunction: job ? (job.function || null) : null, jobLocation: job ? (job.location || null) : null,
      resume: { type, name: clean(r.name, 120).replace(/[\\/:*?"<>|]/g, '_'), size: buf.length }, createdAt: new Date().toISOString() });
    writeJson(APPS_FILE, apps);
    return send(res, 201, { ok: true });
  }

  if (p === '/api/admin/jobs') {
    if (!isAdmin(req)) return needAuth(res);
    if (req.method === 'GET') return send(res, 200, byNew(readJson(JOBS_FILE, [])));
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    if (req.method === 'POST') {
      let b;
      try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
      const title = clean(b.title, 120);
      if (!title) return send(res, 400, { error: 'Please enter a job title.' });
      const type = JOB_TYPES.includes(b.type) ? b.type : 'Full-time';
      const industry = INDUSTRIES.includes(b.industry) ? b.industry : 'Other';
      const fn = FUNCTIONS.includes(b.function) ? b.function : 'Other';
      const job = { id: crypto.randomUUID(), title, type, industry, function: fn, popular: b.popular === true, location: clean(b.location, 80), description: longText(b.description, 2000), createdAt: new Date().toISOString() };
      const all = readJson(JOBS_FILE, []); all.push(job); writeJson(JOBS_FILE, all);
      return send(res, 201, job);
    }
    if (req.method === 'DELETE') {
      const id = url.searchParams.get('id');
      writeJson(JOBS_FILE, readJson(JOBS_FILE, []).filter(j => j.id !== id));
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/admin/applications') {
    if (!isAdmin(req)) return needAuth(res);
    if (req.method === 'GET') {
      const jobs = readJson(JOBS_FILE, []);
      return send(res, 200, byNew(readJson(APPS_FILE, [])).map(a => {
        const j = jobs.find(x => x.id === a.jobId);
        return { ...a, jobType: a.jobType || (j && j.type) || null, jobIndustry: a.jobIndustry || (j && j.industry) || null, jobFunction: a.jobFunction || (j && j.function) || null, jobLocation: a.jobLocation || (j && j.location) || null };
      }));
    }
    if (req.method === 'DELETE') {
      if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
      const id = url.searchParams.get('id');
      const all = readJson(APPS_FILE, []), a = all.find(x => x.id === id);
      if (!a) return send(res, 404, { error: 'Not found' });
      fs.rmSync(path.join(RESUME_DIR, a.id + '.' + a.resume.type), { force: true });
      writeJson(APPS_FILE, all.filter(x => x.id !== id));
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/admin/resume' && req.method === 'GET') {
    if (!isAdmin(req)) return needAuth(res);
    const a = readJson(APPS_FILE, []).find(x => x.id === url.searchParams.get('id'));
    const f = a && path.join(RESUME_DIR, a.id + '.' + a.resume.type);
    if (!f || !fs.existsSync(f)) return send(res, 404, 'Not found', 'text/plain');
    const name = a.resume.name.replace(/[^\x20-\x7e]/g, '_');
    res.writeHead(200, { 'Content-Type': MIME[a.resume.type], 'Content-Length': fs.statSync(f).size,
      'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(a.resume.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    return fs.createReadStream(f).pipe(res);
  }

  if (p === '/api/admin/site' && req.method === 'POST') {
    if (!isAdmin(req)) return needAuth(res);
    if (!sameOrigin(req)) return send(res, 403, { error: 'Forbidden' });
    let b;
    try { b = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid request.' }); }
    const email = clean(b.email, 150);
    if (!EMAIL.test(email)) return send(res, 400, { error: 'Enter a valid contact email.' });
    const whatsapp = String(b.whatsapp || '').replace(/[\s+()-]/g, '');
    if (whatsapp && !/^\d{8,15}$/.test(whatsapp)) return send(res, 400, { error: 'WhatsApp number must be 8 to 15 digits including the country code.' });
    const linkedin = socialUrl(b.linkedin, /(^|\.)linkedin\.com$/i);
    if (linkedin === null) return send(res, 400, { error: 'LinkedIn link must start with https:// and be on linkedin.com.' });
    const x = socialUrl(b.x, /(^|\.)(x|twitter)\.com$/i);
    if (x === null) return send(res, 400, { error: 'X link must start with https:// and be on x.com or twitter.com.' });
    const instagram = socialUrl(b.instagram, /(^|\.)instagram\.com$/i);
    if (instagram === null) return send(res, 400, { error: 'Instagram link must start with https:// and be on instagram.com.' });
    writeJson(SITE_FILE, { email, whatsapp, linkedin, x, instagram });
    return send(res, 200, { ok: true });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });

  if (p === '/admin') {
    const page = isAdmin(req) ? 'admin.html' : 'login.html';
    return send(res, 200, fs.readFileSync(path.join(PUBLIC, page)), TYPES['.html']);
  }

  // Static files (with path traversal protection)
  let rel = decodeURIComponent(p === '/' ? '/index.html' : p);
  if (rel.length > 1 && rel.endsWith('/')) rel = rel.slice(0, -1);
  if (!path.extname(rel)) rel += '.html'; // clean URLs: /services -> services.html
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep) || ['admin.html', 'login.html'].includes(path.basename(file)))
    return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, buf, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

http.createServer((req, res) => {
  handle(req, res).catch(e => { console.error(e); send(res, 500, { error: 'Server error' }); });
}).listen(PORT, () => console.log(`Site running at http://localhost:${PORT}\n` + (creds ? `Admin: http://localhost:${PORT}/admin  (login saved in data/admin.json, user ID: ${creds.user})` : ADMIN_PASSWORD ? `Admin: http://localhost:${PORT}/admin  (user ID: ${ADMIN_USER}, password: ${ADMIN_PASSWORD.length} characters loaded from .env)` : 'Admin is DISABLED. Create a .env file next to server.js and set ADMIN_PASSWORD, then restart.')));
