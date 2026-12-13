const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '..');
const environmentPath = path.join(__dirname, 'Multilink.live.postman_environment.json');
const collectionPath = path.join(__dirname, 'Multilink.live.postman_collection.json');

function prepareEnvironment(environment, token) {
    if (!token || !token.trim()) throw new Error('API_TOKEN is missing from .env');
    const values = environment.values.filter((entry) => entry.key !== 'api_token' && entry.key !== 'base_url');
    values.push({ key: 'base_url', value: 'http://localhost:3000', enabled: true });
    values.push({ key: 'api_token', value: token, type: 'secret', enabled: true });
    return { ...environment, values };
}

function run() {
    const envPath = path.join(root, '.env');
    if (!fs.existsSync(envPath)) throw new Error('Create .env with API_TOKEN before running live tests');
    const token = dotenv.parse(fs.readFileSync(envPath)).API_TOKEN;
    const environment = prepareEnvironment(JSON.parse(fs.readFileSync(environmentPath, 'utf8')), token);
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'multilink-postman-'));
    try {
        const tempEnvironment = path.join(tempDir, 'environment.json');
        fs.writeFileSync(tempEnvironment, JSON.stringify(environment), { mode: 0o600 });
        const result = spawnSync('postman', ['collection', 'run', collectionPath, '--environment', tempEnvironment, '--no-report-events', ...process.argv.slice(2)], { stdio: 'inherit' });
        if (result.error) {
            if (result.error.code === 'ENOENT') throw new Error('Postman CLI not found; install it and make sure postman is on your PATH');
            throw result.error;
        }
        return result.status ?? 1;
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

if (require.main === module) {
    try {
        process.exitCode = run();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { prepareEnvironment };
