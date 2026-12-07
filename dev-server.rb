#!/usr/bin/env ruby
# Local dev server for 《百万雄兵》: serves static files + /api/auth/* & /api/sync
# Mirrors netlify/functions/auth-sync.mjs so multi-account login & sync work identically locally!

require 'webrick'
require 'json'
require 'openssl'
require 'securerandom'
require 'base64'

PORT = (ENV['PORT'] || 8765).to_i
ROOT = File.expand_path(__dir__)
DB_FILE = File.join(ROOT, '.local-accounts.json')
SECRET = 'baiwan-local-dev-secret-v1'
MUTEX = Mutex.new

def load_db
  return {} unless File.exist?(DB_FILE)
  JSON.parse(File.read(DB_FILE))
rescue
  {}
end

def save_db(db)
  File.write(DB_FILE, JSON.pretty_generate(db))
end

def hash_pw(password, salt)
  OpenSSL::PKCS5.pbkdf2_hmac_sha1(password, salt, 20_000, 32).unpack1('H*')
end

def sign_token(key)
  payload = Base64.urlsafe_encode64({ u: key, exp: (Time.now.to_f * 1000).to_i + 30 * 86_400_000 }.to_json, padding: false)
  sig = Base64.urlsafe_encode64(OpenSSL::HMAC.digest('SHA256', SECRET, payload), padding: false)
  "#{payload}.#{sig}"
end

def verify_token(token)
  return nil unless token && token.include?('.')
  payload, sig = token.split('.', 2)
  expected = Base64.urlsafe_encode64(OpenSSL::HMAC.digest('SHA256', SECRET, payload), padding: false)
  return nil unless sig == expected
  data = JSON.parse(Base64.urlsafe_decode64(payload))
  return nil if !data['u'] || (Time.now.to_f * 1000).to_i > data['exp'].to_i
  data['u']
rescue
  nil
end

def send_json(res, status, obj)
  res.status = status
  res['Content-Type'] = 'application/json; charset=utf-8'
  res['Cache-Control'] = 'no-store'
  res.body = obj.to_json
end

server = WEBrick::HTTPServer.new(
  Port: PORT,
  DocumentRoot: ROOT,
  RequestCallback: proc { |_req, res| res['Cache-Control'] = 'no-cache, must-revalidate' }
)

server.mount_proc('/api/auth/register') do |req, res|
  next send_json(res, 405, { error: 'Method Not Allowed' }) unless req.request_method == 'POST'
  body = JSON.parse(req.body || '{}') rescue {}
  display = body['username'].to_s.strip
  key = display.downcase
  pw = body['password'].to_s

  if display.length < 2 || display.length > 20
    next send_json(res, 400, { error: '账号名需为 2-20 位字符' })
  end
  if pw.length < 4 || pw.length > 64
    next send_json(res, 400, { error: '密码长度需在 4-64 位之间' })
  end

  MUTEX.synchronize do
    db = load_db
    if db.key?(key)
      next send_json(res, 409, { error: '该账号名已被注册，请直接登录或更换账号名' })
    end
    salt = SecureRandom.hex(16)
    now = (Time.now.to_f * 1000).to_i
    db[key] = {
      'username' => display,
      'salt' => salt,
      'passwordHash' => hash_pw(pw, salt),
      'state' => body['state'],
      'createdAt' => now,
      'updatedAt' => now
    }
    save_db(db)
    send_json(res, 200, { ok: true, token: sign_token(key), user: { username: display }, updatedAt: now })
  end
end

server.mount_proc('/api/auth/login') do |req, res|
  next send_json(res, 405, { error: 'Method Not Allowed' }) unless req.request_method == 'POST'
  body = JSON.parse(req.body || '{}') rescue {}
  key = body['username'].to_s.strip.downcase
  pw = body['password'].to_s
  next send_json(res, 400, { error: '请输入账号和密码' }) if key.empty? || pw.empty?

  MUTEX.synchronize do
    db = load_db
    rec = db[key]
    if !rec || hash_pw(pw, rec['salt']) != rec['passwordHash']
      next send_json(res, 401, { error: '账号不存在或密码错误' })
    end
    send_json(res, 200, {
      ok: true,
      token: sign_token(key),
      user: { username: rec['username'] || key },
      state: rec['state'],
      updatedAt: rec['updatedAt'] || 0
    })
  end
end

server.mount_proc('/api/sync') do |req, res|
  auth = req['Authorization'].to_s
  token = auth.start_with?('Bearer ') ? auth[7..].strip : ''
  key = verify_token(token)
  next send_json(res, 401, { error: '登录已过期，请重新登录' }) unless key

  MUTEX.synchronize do
    db = load_db
    rec = db[key]
    next send_json(res, 404, { error: '账号不存在' }) unless rec

    if req.request_method == 'GET'
      send_json(res, 200, {
        ok: true,
        user: { username: rec['username'] || key },
        state: rec['state'],
        updatedAt: rec['updatedAt'] || 0
      })
    elsif req.request_method == 'POST'
      body = JSON.parse(req.body || '{}') rescue {}
      next send_json(res, 400, { error: '缺少有效的游戏进度数据' }) unless body['state'].is_a?(Hash)
      now = (Time.now.to_f * 1000).to_i
      rec['state'] = body['state']
      rec['updatedAt'] = now
      db[key] = rec
      save_db(db)
      send_json(res, 200, { ok: true, updatedAt: now })
    else
      send_json(res, 405, { error: 'Method Not Allowed' })
    end
  end
end

trap('INT') { server.shutdown }
trap('TERM') { server.shutdown }
server.start
