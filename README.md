# oidc-demoapp-node

OpenID Connect (OIDC) demo app (Relying Party) built with Node.js and Express.
It logs in to any OIDC Identity Provider (IdP) with the Authorization Code flow, and then shows the ID token claims, the tokens and the userinfo response.

It is meant for demos and tests, not for production: it displays the tokens on the page and keeps sessions in memory.

## What it does

- **Login**: reads the IdP's discovery document and redirects the browser to the authorization endpoint, with `scope`, `acr_values`, `state` and PKCE (`S256`).
- **Callback**: validates the `state`, exchanges the code for tokens, validates the ID token (including its signature) and calls the userinfo endpoint.
- **Welcome page**: shows the ID token claims (table and JSON), the full token response (access, refresh and ID tokens) and the userinfo claims.
- **Logout**: ends the app's session and, if `idp_logout=true`, also redirects to the IdP's `end_session_endpoint` with `client_id`, `id_token_hint` and `post_logout_redirect_uri`. If the IdP doesn't publish one, only the app's session is closed.

| Route           | Description |
|-----------------|-------------|
| `/`             | Home page with the login link; redirects to `/welcome` if already logged in |
| `/login`        | Starts the login |
| `/oidc-signin`  | Redirect URI: receives the authorization response |
| `/welcome`      | Claims, tokens and userinfo; redirects to `/` if not logged in |
| `/logout`       | Starts the logout |
| `/oidc-signout` | Post-logout redirect URI |

## Register the client in the IdP

| Setting                  | Value |
|--------------------------|-------|
| Client type              | Confidential (client ID and secret, sent with HTTP Basic) |
| Flow                     | Authorization Code (`response_type=code`), with PKCE `S256` |
| Redirect URI             | `{app_uri}/oidc-signin` |
| Post-logout redirect URI | `{app_uri}/oidc-signout` |

## Configure

Settings are read from the [`.env`](source/.env) file. Environment variables with the same name take precedence over it.

| Variable        | Default | Description |
|-----------------|---------|-------------|
| `server_port`   | (required) | Port the app listens on; `3000` in the sample file |
| `client_id`     | (required) | Client ID registered in the IdP |
| `client_secret` | (required) | Client secret |
| `app_uri`       | (required) | URL the browser uses to reach the app, with no trailing slash |
| `issuer_uri`    | (required) | IdP's issuer URL, without `/.well-known/openid-configuration`. For Keycloak, `https://<host>/realms/<realm>`. The app must be able to reach it, over `https` or `http` |
| `scope`         | `openid profile refresh_token` | Scopes to request; `openid profile email` in the sample file |
| `acr_values`    | `auth_ldap_server` | Authentication context to request. It is always sent: if empty, the default is used |
| `idp_logout`    | `false` | `true` to also log out from the IdP |
| `timeout`       | `5000` | Timeout for requests to the IdP, in milliseconds |
| `session_secret` | random on each start | Secret that signs the session cookie |
| `NODE_TLS_REJECT_UNAUTHORIZED` | `1` (Node.js) | `0` **disables TLS certificate validation** for requests to the IdP. Only for test IdPs with an untrusted certificate |

## Run

### Node.js

Requires Node.js 22.23.5 or later.

```sh
cd source
npm ci
# edit .env
npm start
```

Then browse to the `app_uri`.

### Docker

See [docker/](docker/) to build and run the app as a container.

## Notes

- The app serves everything its pages load, so it works without internet access.
- Sessions are lost when the app restarts, and aren't shared between instances.
- The app logs to stdout, always at `debug` level.

## Test

```sh
cd source
npm ci
npm test
```

The tests run the app against a mock IdP. They also run on GitHub for each pull request, along with a build of the Docker image.
