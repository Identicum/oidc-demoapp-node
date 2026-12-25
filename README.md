# oidc-demoapp-node

OpenID Connect (OIDC) demo app (Relying Party) built with Node.js and Express.
It logs in to any OIDC Identity Provider (IdP) with the Authorization Code flow, and then shows the ID token claims, the tokens and the userinfo response.

It is meant for demos and tests, not for production: it displays the tokens on the page and keeps sessions in memory.

> **Known issue:** the app on `master` doesn't start. `openid-client` was upgraded to 5.x, but the code still uses the 2.x API, so it fails on startup in `authController.js` (`Issuer.defaultHttpOptions` is undefined). The Docker image is affected too, because its build clones `master`. Until this is fixed, run commit `49d759a` with Node.js.

## What it does

- **Login**: reads the IdP's discovery document and sends the browser to the authorization endpoint with a self-submitting form (HTTP POST), including `scope`, `acr_values` and `state`. It doesn't use PKCE or `nonce`.
- **Callback**: validates the `state`, exchanges the code for tokens, validates the ID token and calls the userinfo endpoint.
- **Welcome page**: shows the ID token claims (table and JSON), the full token response (access, refresh and ID tokens) and the userinfo claims.
- **Logout**: ends the app's session and, if `idp_logout=true`, also redirects to the IdP's `end_session_endpoint`. If the IdP doesn't publish one, only the app's session is closed.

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
| Flow                     | Authorization Code (`response_type=code`) |
| Redirect URI             | `{app_uri}/oidc-signin` |
| Post-logout redirect URI | `{app_uri}/oidc-signout` |

The logout request only includes `post_logout_redirect_uri`. IdPs that also require `id_token_hint` or `client_id`, such as Keycloak 18 and later, reject it; use `idp_logout=false` with them.

## Configure

Settings are read from the [`.env`](source/.env) file. Environment variables with the same name take precedence over it.

| Variable        | Default | Description |
|-----------------|---------|-------------|
| `server_port`   | (required) | Port the app listens on; `3000` in the sample file |
| `client_id`     | (required) | Client ID registered in the IdP |
| `client_secret` | (required) | Client secret |
| `app_uri`       | (required) | URL the browser uses to reach the app, with no trailing slash |
| `issuer_uri`    | (required) | IdP's issuer URL, without `/.well-known/openid-configuration`. For Keycloak, `https://<host>/realms/<realm>`. The app must be able to reach it |
| `scope`         | `openid profile refresh_token` | Scopes to request; `openid profile email` in the sample file |
| `acr_values`    | `auth_ldap_server` | Authentication context to request. It is always sent: if empty, the default is used |
| `idp_logout`    | `false` | `true` to also log out from the IdP |
| `timeout`       | `5000` | Timeout for requests to the IdP, in milliseconds |
| `NODE_TLS_REJECT_UNAUTHORIZED` | `1` (Node.js) | The sample file sets it to `0`, which **disables TLS certificate validation** for requests to the IdP. Remove it if the IdP's certificate is trusted |

## Run

### Node.js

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

- The pages load jQuery and Bootstrap from public CDNs, so they are displayed without styles on a workstation with no internet access.
- Sessions are lost when the app restarts, and aren't shared between instances.
- The app logs to stdout, always at `debug` level.
