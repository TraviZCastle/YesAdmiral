// Netlify Function (v2) + @netlify/blobs: Multi-Device Account Auth & Cloud Save Sync for 《百万雄兵》
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const STORE_NAME = 'baiwan-accounts';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function normalizeUsername(raw) {
  return String(raw || '').trim().toLowerCase();
}

function validateCreds(username, password) {
  if (!/^[a-z0-9_\u4e00-\u9fa5-]{2,20}$/i.test(username)) {
    return '账号名需为 2-20 位字母、数字、中文或下划线';
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 64) {
    return '密码长度需在 4-64 位之间';
  }
  return null;
}

function getSecret(context) {
  return (
    (typeof Netlify !== 'undefined' && Netlify.env?.get('AUTH_SECRET')) ||
    process.env.AUTH_SECRET ||
    `bwxb-${context?.site?.id || 'local-site'}-v1`
  );
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function verifyPassword(password, salt, expectedHex) {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signToken(username, secret) {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.u || !data?.exp || Date.now() > data.exp) return null;
    return data.u;
  } catch {
    return null;
  }
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const secret = getSecret(context);
  const store = getStore(STORE_NAME);

  // POST /api/auth/register
  if (path === '/api/auth/register' && method === 'POST') {
    let body;
    try {
      body = await req.json();
    } catch {
      return jsonRes({ error: '无效的请求数据' }, 400);
    }
    const displayName = String(body.username || '').trim();
    const key = normalizeUsername(displayName);
    const password = String(body.password || '');
    const err = validateCreds(displayName, password);
    if (err) return jsonRes({ error: err }, 400);

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const now = Date.now();
    const record = {
      username: displayName,
      key,
      salt,
      passwordHash,
      state: body.state || null,
      createdAt: now,
      updatedAt: now,
    };

    const write = await store.setJSON(`user:${key}`, record, { onlyIfNew: true });
    if (!write?.modified) {
      return jsonRes({ error: '该账号名已被注册，请直接登录或更换账号名' }, 409);
    }

    const token = signToken(key, secret);
    return jsonRes({
      ok: true,
      token,
      user: { username: displayName },
      updatedAt: now,
    });
  }

  // POST /api/auth/login
  if (path === '/api/auth/login' && method === 'POST') {
    let body;
    try {
      body = await req.json();
    } catch {
      return jsonRes({ error: '无效的请求数据' }, 400);
    }
    const key = normalizeUsername(body.username);
    const password = String(body.password || '');
    if (!key || !password) return jsonRes({ error: '请输入账号和密码' }, 400);

    const record = await store.get(`user:${key}`, { type: 'json' });
    if (!record || !verifyPassword(password, record.salt, record.passwordHash)) {
      return jsonRes({ error: '账号不存在或密码错误' }, 401);
    }

    const token = signToken(key, secret);
    return jsonRes({
      ok: true,
      token,
      user: { username: record.username || key },
      state: record.state || null,
      updatedAt: record.updatedAt || Date.now(),
    });
  }

  // Authenticated /api/sync (GET = pull, POST = push)
  if (path === '/api/sync') {
    const auth = req.headers.get('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const key = verifyToken(token, secret);
    if (!key) return jsonRes({ error: '登录已过期，请重新登录' }, 401);

    const record = await store.get(`user:${key}`, { type: 'json' });
    if (!record) return jsonRes({ error: '账号不存在' }, 404);

    if (method === 'GET') {
      return jsonRes({
        ok: true,
        user: { username: record.username || key },
        state: record.state || null,
        updatedAt: record.updatedAt || 0,
      });
    }

    if (method === 'POST') {
      let body;
      try {
        body = await req.json();
      } catch {
        return jsonRes({ error: '存档数据格式无效' }, 400);
      }
      if (!body || !body.state || typeof body.state.level !== 'number') {
        return jsonRes({ error: '缺少有效的游戏进度数据' }, 400);
      }
      const now = Date.now();
      record.state = body.state;
      record.updatedAt = now;
      await store.setJSON(`user:${key}`, record);
      return jsonRes({ ok: true, updatedAt: now });
    }
  }

  return jsonRes({ error: 'Not Found' }, 404);
};

export const config = {
  path: ['/api/auth/*', '/api/sync'],
};
