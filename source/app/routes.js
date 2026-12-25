"use strict";

const path = require('node:path');
const express = require('express');
const auth_controller = require('./controllers/authController');

const router = module.exports = express.Router();
const public_dir = path.join(__dirname, '..', 'public');

// middleware function to check for logged-in users
const sessionChecker = (req, res, next) => {
  if (req.session.logged) {
    res.redirect('/welcome');
  } else {
    next();
  }
};

// route for Home-Page
router.get('/', sessionChecker, (req, res) => {
  res.redirect('/home.html');
});

// route for user logged
router.get('/welcome', (req, res) => {
  if (req.session.logged) {
    res.render('welcome', {
      token: req.session.token,
      claims: req.session.claims,
      userinfo: req.session.userinfo,
    });
  } else {
    res.redirect('/');
  }
});

// route for user logout
router.get('/logout', auth_controller.logout);

// route for user Login
router.get('/login', sessionChecker, auth_controller.login);

// route for callback from authentication OpenID
router.get('/oidc-signin', sessionChecker, auth_controller.callback);

// route for callback from logout OpenID
router.get('/oidc-signout', sessionChecker, (req, res) => {
  res.redirect('/logout.html');
});

// Static files. Bootstrap is served from its npm package, so the pages work without internet access
router.use('/vendor/bootstrap', express.static(path.dirname(require.resolve('bootstrap/dist/css/bootstrap.min.css'))));
router.use('/resources', express.static(public_dir));
router.use(express.static(public_dir));

// route for handling 404 requests(unavailable routes)
router.use((req, res) => {
  res.redirect('/error.html?errorMessage=' + encodeURIComponent('Page not found'));
});
