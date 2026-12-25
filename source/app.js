"use strict";

require('dotenv').config({ quiet: true });

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const { engine } = require('express-handlebars');
const session = require('express-session');
const logger = require('./app/logger');
const routes = require('./app/routes');

const app = express();

// Behind a reverse proxy, trust its X-Forwarded-* headers
app.enable('trust proxy');

// Sessions are kept in memory, so a random secret per start loses nothing
app.use(session({
  secret: process.env.session_secret || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
}));

app.engine('.hbs', engine({
  defaultLayout: 'basic',
  extname: '.hbs',
  helpers: {
    json: (context) => JSON.stringify(context),
  },
}));
app.set('view engine', '.hbs');
app.set('views', path.join(__dirname, 'views'));

app.use(routes);

const server = app.listen(process.env.server_port, (err) => {
  if (err) {
    throw err;
  }
  logger.debug('Demo app is running → PORT ' + server.address().port);
});
