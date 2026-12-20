#!/usr/bin/env node
const { spawn } = require('child_process');
const path = require('path');

const BIN_PATH = path.join(
    __dirname,
    'chrome-devtools',
    'node_modules',
    'chrome-devtools-mcp',
    'out',
    'Default',
    'gen',
    'src',
    'bin',
    'chrome-devtools-mcp.js'
);

const chromeExecutable = process.env.CHROME_PATH || '/opt/google/chrome/chrome';

const defaultArgs = [
    BIN_PATH,
    '--headless',
    `--executable-path=${chromeExecutable}`,
    '--chrome-arg=--no-sandbox',
    '--chrome-arg=--disable-setuid-sandbox',
    '--chrome-arg=--disable-gpu',
    '--chrome-arg=--disable-dev-shm-usage',
    '--no-usage-statistics'
];

// Combine with any extra process.argv arguments (excluding node & script path)
const extraArgs = process.argv.slice(2);
const finalArgs = defaultArgs.concat(extraArgs);

const child = spawn(process.execPath, finalArgs, {
    stdio: 'inherit',
    env: {
        ...process.env,
        CHROME_PATH: chromeExecutable
    }
});

child.on('exit', (code, signal) => {
    if (signal) {
        process.kill(process.pid, signal);
    } else {
        process.exit(code || 0);
    }
});

process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
