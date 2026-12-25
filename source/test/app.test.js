"use strict";

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { describe, it } = require('node:test');
const { startIdp } = require('./mock-idp');

// Only used in the redirect URIs: the tests call the app on the port the system assigns to it
const APP_URI = 'https://demoapp.example.com';

// Run the real app (node app.js) against a mock IdP, both stopped when the test ends
const start = async (t, { idp: idpOptions, env } = {}) => {
  const idp = await startIdp(idpOptions);
  t.after(idp.stop);
  const child = spawn(process.execPath, ['app.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      server_port: 0, app_uri: APP_URI, issuer_uri: idp.url, client_id: 'demo', client_secret: 's3cret',
      scope: 'openid email', acr_values: 'level1', idp_logout: 'true', timeout: '5000', ...env,
    },
  });
  t.after(() => child.kill());

  let output = '';
  const port = await new Promise((resolve, reject) => {
    const read = (data) => {
      output += data;
      const running = output.match(/Demo app is running → PORT (\d+)\n/);
      if (running) resolve(running[1]);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', () => reject(new Error('The app stopped:\n' + output)));
  });

  const url = 'http://127.0.0.1:' + port;

  // A browser that keeps the session cookie and doesn't follow redirects
  let cookie = '';
  const get = async (route) => {
    const res = await fetch(url + route, { redirect: 'manual', headers: { cookie } });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, location: res.headers.get('location'), body: await res.text() };
  };
  const login = async () => {
    const request = new URL((await get('/login')).location);
    idp.challenge = request.searchParams.get('code_challenge');
    return request;
  };
  const callback = (request) => get('/oidc-signin?code=abc&state=' + request.searchParams.get('state'));
  return { idp, get, login, callback };
};

const errorMessage = ({ location }) => {
  assert.match(location ?? '', /^\/error\.html\?/);
  return new URL(location, 'http://app').searchParams.get('errorMessage');
};

describe('demo app', { concurrency: true }, () => {
  it('logs in and shows the claims, tokens and userinfo', async (t) => {
    const app = await start(t);
    const request = await app.login();
    assert.equal(request.origin + request.pathname, app.idp.url + '/auth');
    const params = Object.fromEntries(request.searchParams);
    assert.equal(params.client_id, 'demo');
    assert.equal(params.response_type, 'code');
    assert.equal(params.redirect_uri, APP_URI + '/oidc-signin');
    assert.equal(params.scope, 'openid email');
    assert.equal(params.acr_values, 'level1');
    assert.equal(params.code_challenge_method, 'S256');
    assert.ok(params.state);

    assert.equal((await app.callback(request)).location, '/welcome');
    const [{ authorization, params: sent }] = app.idp.tokenRequests;
    assert.equal(authorization, 'Basic ' + Buffer.from('demo:s3cret').toString('base64'));
    assert.equal(sent.redirect_uri, APP_URI + '/oidc-signin');

    const welcome = await app.get('/welcome');
    assert.equal(welcome.status, 200);
    for (const text of ['u1@example.com', '&quot;access_token&quot;:&quot;AT&quot;', '&quot;refresh_token&quot;:&quot;RT&quot;']) {
      assert.ok(welcome.body.includes(text), text);
    }
    assert.ok(welcome.body.includes('&lt;b&gt;User One'), 'claims are escaped');
    assert.equal((await app.get('/')).location, '/welcome');
  });

  it('logs out from the app and the IdP', async (t) => {
    const app = await start(t);
    await app.callback(await app.login());
    const logout = new URL((await app.get('/logout')).location);
    assert.equal(logout.origin + logout.pathname, app.idp.url + '/logout');
    assert.equal(logout.searchParams.get('post_logout_redirect_uri'), APP_URI + '/oidc-signout');
    assert.equal(logout.searchParams.get('client_id'), 'demo');
    assert.equal(logout.searchParams.get('id_token_hint').split('.').length, 3);
    assert.equal((await app.get('/welcome')).location, '/');
    assert.equal((await app.get('/oidc-signout')).location, '/logout.html');
  });

  it('logs out only from the app with idp_logout=false', async (t) => {
    const app = await start(t, { env: { idp_logout: 'false' } });
    await app.callback(await app.login());
    assert.equal((await app.get('/logout')).location, '/logout.html');
    assert.equal((await app.get('/welcome')).location, '/');
  });

  it('logs out only from the app if the IdP has no end_session_endpoint', async (t) => {
    const app = await start(t, { idp: { endSession: false } });
    await app.callback(await app.login());
    assert.equal((await app.get('/logout')).location, '/logout.html');
    assert.equal((await app.get('/welcome')).location, '/');
  });

  it('rejects a wrong state, a callback without a login and an error from the IdP', async (t) => {
    const app = await start(t);
    errorMessage(await app.get('/oidc-signin?code=abc&state=x'));
    await app.login();
    errorMessage(await app.get('/oidc-signin?code=abc&state=wrong'));
    const state = (await app.login()).searchParams.get('state');
    const denied = await app.get('/oidc-signin?error=access_denied&error_description=Not+today&state=' + state);
    assert.equal(errorMessage(denied), 'Not today');
    assert.equal(app.idp.tokenRequests.length, 0);
    assert.equal((await app.get('/welcome')).location, '/');
  });

  it('rejects an ID token with an invalid signature', async (t) => {
    const app = await start(t, { idp: { badSignature: true } });
    errorMessage(await app.callback(await app.login()));
    assert.equal((await app.get('/welcome')).location, '/');
  });

  it('shows an error and keeps running if the userinfo request fails', async (t) => {
    const app = await start(t, { idp: { userinfoStatus: 500 } });
    errorMessage(await app.callback(await app.login()));
    assert.equal((await app.get('/home.html')).status, 200);
  });

  it('shows an error and keeps running if the IdP is down', async (t) => {
    const app = await start(t);
    app.idp.stop();
    assert.match(errorMessage(await app.get('/login')), /ECONNREFUSED/);
    assert.equal((await app.get('/home.html')).status, 200);
  });

  it('serves everything the pages load, with nothing from other hosts', async (t) => {
    const app = await start(t);
    await app.callback(await app.login());
    for (const page of ['/home.html', '/logout.html', '/error.html', '/welcome']) {
      const { status, body } = await app.get(page);
      assert.equal(status, 200, page);
      const loaded = [...body.matchAll(/<(?:link|script|img)\b[^>]*?\b(?:href|src)="([^"]*)"/g)].map((match) => match[1]);
      assert.ok(loaded.length >= 3, page);
      for (const file of loaded) {
        assert.doesNotMatch(file, /^(\w+:|\/\/)/, page);
        assert.equal((await app.get('/' + file)).status, 200, file);
      }
    }
    assert.equal(errorMessage(await app.get('/nope')), 'Page not found');
  });
});
