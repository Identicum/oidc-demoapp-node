"use strict";

// Minimal OIDC IdP for the tests. It checks what the app sends to the token endpoint.
const crypto = require('node:crypto');
const http = require('node:http');

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const newKey = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

exports.startIdp = async ({ endSession = true, userinfoStatus = 200, badSignature = false } = {}) => {
  const { publicKey, privateKey } = newKey();
  const signingKey = badSignature ? newKey().privateKey : privateKey;
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
  const idp = { challenge: undefined, tokenRequests: [] };

  const idToken = () => {
    const now = Math.floor(Date.now() / 1000);
    const unsigned = b64({ alg: 'RS256', kid: 'k1' }) + '.' +
      b64({ iss: idp.url, sub: 'u1', aud: 'demo', iat: now, exp: now + 300, email: 'u1@example.com' });
    return unsigned + '.' + crypto.sign('sha256', Buffer.from(unsigned), signingKey).toString('base64url');
  };

  const server = http.createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    let body = '';
    for await (const chunk of req) body += chunk;

    switch (new URL(req.url, idp.url).pathname) {
      case '/.well-known/openid-configuration':
        return reply(200, {
          issuer: idp.url,
          authorization_endpoint: idp.url + '/auth',
          token_endpoint: idp.url + '/token',
          userinfo_endpoint: idp.url + '/userinfo',
          jwks_uri: idp.url + '/jwks',
          ...(endSession && { end_session_endpoint: idp.url + '/logout' }),
        });
      case '/jwks':
        return reply(200, { keys: [jwk] });
      case '/token': {
        const params = Object.fromEntries(new URLSearchParams(body));
        idp.tokenRequests.push({ authorization: req.headers.authorization, params });
        const challenge = crypto.createHash('sha256').update(params.code_verifier ?? '').digest('base64url');
        if (challenge !== idp.challenge) return reply(400, { error: 'invalid_grant', error_description: 'PKCE failed' });
        return reply(200, {
          access_token: 'AT', refresh_token: 'RT', token_type: 'Bearer', expires_in: 300, id_token: idToken(),
        });
      }
      case '/userinfo':
        return userinfoStatus === 200
          ? reply(200, { sub: 'u1', name: '<b>User One</b>' })
          : reply(userinfoStatus, { error: 'server_error' });
      default:
        return reply(404, {});
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  idp.url = 'http://127.0.0.1:' + server.address().port;
  idp.stop = () => { server.closeAllConnections(); server.close(); };
  return idp;
};
