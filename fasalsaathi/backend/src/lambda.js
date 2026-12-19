import serverless from 'serverless-http';
import { createApp } from './app.js';

// Created once per container, reused across warm invocations.
export const handler = serverless(createApp());
