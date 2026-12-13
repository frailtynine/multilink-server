import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script, runInNewContext } from 'node:vm';

test('live Postman collection covers each service and scenario with matching environment variables', () => {
    const collection = JSON.parse(readFileSync('postman/Multilink.live.postman_collection.json', 'utf8'));
    const environment = JSON.parse(readFileSync('postman/Multilink.live.postman_environment.json', 'utf8'));
    const keys = new Set(environment.values.map((value: { key: string }) => value.key));
    for (const entry of environment.values) {
        if (/_((expected|forbidden)_links_json)$/.test(entry.key) && entry.value) {
            const links = JSON.parse(entry.value);
            assert.ok(links && typeof links === 'object' && !Array.isArray(links), `${entry.key} must be a JSON object`);
            for (const [field, url] of Object.entries(links)) {
                assert.ok(['spotifyUrl', 'bandcampUrl', 'appleMusicUrl', 'deezerUrl', 'tidalUrl'].includes(field));
                assert.equal(typeof url, 'string');
                assert.ok((url as string).startsWith('https://'));
            }
        }
        if (entry.key.endsWith('_expected_missing_fields_json') && entry.value) {
            const fields = JSON.parse(entry.value);
            assert.ok(Array.isArray(fields), `${entry.key} must be a JSON array`);
            for (const field of fields) {
                assert.ok(['spotifyUrl', 'bandcampUrl', 'appleMusicUrl', 'deezerUrl', 'tidalUrl'].includes(field));
            }
        }
    }
    const preRequest = collection.event.find((event: { listen: string }) => event.listen === 'prerequest').script.exec.join('\n');
    const testScript = collection.event.find((event: { listen: string }) => event.listen === 'test').script.exec.join('\n');
    new Script(preRequest);
    new Script(testScript);

    assert.equal(collection.item.length, 5);
    for (const folder of collection.item) {
        assert.equal(folder.item.length, 4);
        for (const request of folder.item) {
            const input = 'https://example.com/album/1?i=2&name=ЗЛА НЕТ';
            let usedKey = '';
            let encoded = '';
            const pm = {
                info: { requestName: request.name },
                environment: { get(key: string) {
                    if (key === 'base_url' || key === 'api_token') return 'configured';
                    usedKey = key;
                    return input;
                } },
                variables: { set(key: string, value: string) { assert.equal(key, 'encoded_input_url'); encoded = value; } },
            };
            runInNewContext(preRequest, { pm, encodeURIComponent });
            assert.ok(keys.has(usedKey), `Missing environment variable ${usedKey}`);
            assert.equal(decodeURIComponent(encoded), input);
            assert.equal(request.request.method, 'GET');
        }
    }
});

test('live Postman collection rejects unconfigured links before sending requests', () => {
    const collection = JSON.parse(readFileSync('postman/Multilink.live.postman_collection.json', 'utf8'));
    const script = collection.event.find((event: { listen: string }) => event.listen === 'prerequest').script.exec.join('\n');
    let skipped = false;
    let failure = '';
    const pm = {
        info: { requestName: 'Spotify | Album' },
        environment: { get: () => '' },
        test(_name: string, callback: () => void) { try { callback(); } catch (error) { failure = (error as Error).message; } },
        execution: { skipRequest() { skipped = true; } },
    };
    runInNewContext(script, { pm });
    assert.match(failure, /spotify_album_url/);
    assert.equal(skipped, true);
});

test('local runner injects the dotenv token and forces localhost without changing the saved environment', () => {
    const { prepareEnvironment } = require(process.cwd() + '/postman/run-live.cjs');
    const original = { values: [
        { key: 'base_url', value: 'https://example.com', enabled: true },
        { key: 'api_token', value: '', enabled: true },
        { key: 'spotify_album_url', value: 'https://open.spotify.com/album/1', enabled: true },
    ] };
    const result = prepareEnvironment(original, 'secret-token');
    assert.equal(result.values.find((entry: { key: string }) => entry.key === 'base_url').value, 'http://localhost:3000');
    assert.equal(result.values.find((entry: { key: string }) => entry.key === 'api_token').value, 'secret-token');
    assert.equal(result.values.find((entry: { key: string }) => entry.key === 'api_token').type, 'secret');
    assert.equal(original.values[1].value, '');
    assert.throws(() => prepareEnvironment(original, ''), /API_TOKEN is missing/);
});
