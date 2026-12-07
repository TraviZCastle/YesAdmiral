// Cloud Account Auth & Multi-Device Progress Sync Client for 《百万雄兵》

const SESSION_KEY = 'baiwan_cloud_session_v1';

export function getCloudSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCloudSession(session) {
  try {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

async function apiRequest(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

export async function registerAccount(username, password, state) {
  const data = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { username, password, state },
  });
  const session = {
    token: data.token,
    username: data.user.username,
    lastSyncAt: data.updatedAt || Date.now(),
  };
  setCloudSession(session);
  return session;
}

export async function loginAccount(username, password) {
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  const session = {
    token: data.token,
    username: data.user.username,
    lastSyncAt: data.updatedAt || Date.now(),
  };
  setCloudSession(session);
  return { session, state: data.state || null, updatedAt: data.updatedAt || 0 };
}

export async function pushCloudSave(state) {
  const session = getCloudSession();
  if (!session?.token) return null;
  const data = await apiRequest('/api/sync', {
    method: 'POST',
    token: session.token,
    body: { state },
  });
  session.lastSyncAt = data.updatedAt || Date.now();
  setCloudSession(session);
  return session;
}

export async function pullCloudSave() {
  const session = getCloudSession();
  if (!session?.token) return null;
  const data = await apiRequest('/api/sync', {
    method: 'GET',
    token: session.token,
  });
  session.lastSyncAt = data.updatedAt || Date.now();
  setCloudSession(session);
  return { session, state: data.state || null, updatedAt: data.updatedAt || 0 };
}

export function logoutAccount() {
  setCloudSession(null);
}

let syncTimer = null;
export function scheduleAutoSync(getStateFn, onSynced, onAuthExpired) {
  const session = getCloudSession();
  if (!session?.token) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      const updated = await pushCloudSave(getStateFn());
      if (updated && onSynced) onSynced(updated);
    } catch (err) {
      if (/401|过期/.test(String(err.message))) {
        logoutAccount();
        if (onAuthExpired) onAuthExpired();
      }
    }
  }, 1600);
}
