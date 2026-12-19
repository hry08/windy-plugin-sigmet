import { mkdir, copyFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const distDirectory = path.join(projectRoot, 'dist');
const require = createRequire(import.meta.url);
const rollupCli = require.resolve('rollup/dist/bin/rollup');

function runRollup() {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [rollupCli, '-c'], {
            cwd: projectRoot,
            env: { ...process.env, SERVE: 'false' },
            stdio: 'inherit',
        });

        child.once('error', reject);
        child.once('exit', (code, signal) => {
            if (code === 0) {
                resolve();
            } else {
                reject(new Error(`Rollup exited with ${signal ?? `code ${code}`}`));
            }
        });
    });
}

async function build() {
    await rm(distDirectory, { recursive: true, force: true });
    await mkdir(distDirectory, { recursive: true });
    await runRollup();
    await copyFile(path.join(projectRoot, 'package.json'), path.join(distDirectory, 'package.json'));
}

try {
    await build();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
}
