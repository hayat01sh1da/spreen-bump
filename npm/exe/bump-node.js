#!/usr/bin/env node
import { CLI } from '../dist/index.js';

process.exitCode = await CLI.start();
