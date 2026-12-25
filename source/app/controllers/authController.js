"use strict";

const { inspect } = require('node:util');
const oidc = require('openid-client');
const logger = require('../logger');

const callback_signin = process.env.app_uri + '/oidc-signin';
const callback_signout = process.env.app_uri + '/oidc-signout';
const timeout = parseInt(process.env.timeout) || 5000;
const scope = process.env.scope || 'openid profile refresh_token';
const acr_values = process.env.acr_values || 'auth_ldap_server';
const idp_logout = process.env.idp_logout === 'true';

logger.info('Redirect URI  → ' + callback_signin);
logger.info('Redirect URI Logout  → ' + callback_signout);
logger.info('Scopes values set  → ' + scope);
logger.info('Acr values set  → ' + acr_values);
logger.info('IDP logout value set  → ' + idp_logout);
logger.info('IDP timeout value set  → ' + timeout);

// Read the IdP's discovery document and configure the client
const getConfig = async () => {
    logger.debug('Discovering the IdP');
    const issuer = new URL(process.env.issuer_uri);
    // Validate the signature of the ID token, not only its claims
    const execute = [oidc.enableNonRepudiationChecks];
    if (issuer.protocol === 'http:') {
        // openid-client only accepts https by default
        execute.push(oidc.allowInsecureRequests);
    }
    const config = await oidc.discovery(
        issuer,
        process.env.client_id,
        undefined,
        oidc.ClientSecretBasic(process.env.client_secret),
        { execute, timeout: timeout / 1000 },
    );
    logger.debug('Discover done');
    return config;
};

// Log the error and show it in the error page
const fail = (res, step, err) => {
    logger.error(step + ' failed: ' + inspect(err));
    let message = err.error_description || err.error || err.message;
    if (err.cause instanceof Error) {
        // For example, why a request to the IdP failed (connection refused, untrusted certificate...)
        message += ': ' + (err.cause.message || err.cause.code);
    }
    res.redirect('/error.html?errorMessage=' + encodeURIComponent(message));
};

// Send the authorization request to the IdP
exports.login = async (req, res) => {
    try {
        const config = await getConfig();
        const state = oidc.randomState();
        const code_verifier = oidc.randomPKCECodeVerifier();
        req.session.checks = { state, code_verifier };

        logger.debug('Send authorization request to the IdP');
        const url = oidc.buildAuthorizationUrl(config, {
            redirect_uri: callback_signin,
            scope,
            acr_values,
            state,
            code_challenge: await oidc.calculatePKCECodeChallenge(code_verifier),
            code_challenge_method: 'S256',
        });
        res.redirect(url.href);
    } catch (err) {
        fail(res, 'Login', err);
    }
};

// Receive the authorization response from the IdP
exports.callback = async (req, res) => {
    try {
        const checks = req.session.checks;
        delete req.session.checks;
        if (!checks) {
            throw new Error('There is no login in progress in this session');
        }

        const config = await getConfig();
        const current_url = new URL(callback_signin);
        current_url.search = new URL(req.originalUrl, callback_signin).search;

        logger.debug('Validate the authorization response and request the tokens');
        const token = await oidc.authorizationCodeGrant(config, current_url, {
            expectedState: checks.state,
            pkceCodeVerifier: checks.code_verifier,
            idTokenExpected: true,
        });
        const claims = token.claims();

        logger.debug('Request the userinfo');
        const userinfo = await oidc.fetchUserInfo(config, token.access_token, claims.sub);

        Object.assign(req.session, { logged: true, token, claims, userinfo });
        res.redirect('/welcome');
    } catch (err) {
        fail(res, 'Callback', err);
    }
};

// End the app's session and, if configured, the IdP's
exports.logout = async (req, res) => {
    try {
        const id_token = req.session.token?.id_token;
        await new Promise((resolve, reject) => {
            req.session.destroy((err) => err ? reject(err) : resolve());
        });

        if (!idp_logout) {
            logger.debug('Session closed only in the app');
            return res.redirect('/logout.html');
        }
        const config = await getConfig();
        if (!config.serverMetadata().end_session_endpoint) {
            logger.debug('The IdP has no end_session_endpoint: session closed only in the app');
            return res.redirect('/logout.html');
        }

        logger.debug('Send logout request to the IdP');
        // openid-client adds the client_id
        const params = { post_logout_redirect_uri: callback_signout };
        if (id_token) {
            params.id_token_hint = id_token;
        }
        res.redirect(oidc.buildEndSessionUrl(config, params).href);
    } catch (err) {
        fail(res, 'Logout', err);
    }
};
