'use strict';

const serverless = require('serverless-http');
const { createApp } = require('./app');

// Created once per container, reused across warm invocations.
exports.handler = serverless(createApp());
