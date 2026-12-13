import assert from 'node:assert/strict';
import test from 'node:test';
import { getDeezerInputDetails, parseDeezerUrl } from '../../src/features/DeezerInput';
import { getTidalInputDetails, parseTidalUrl } from '../../src/features/TidalInput';
import { detectInputSource, resolveInputFromUrl } from '../../src/features/InputResolver';

test('detects Deezer and Tidal albums and tracks, including locales and query parameters', () => {
    assert.deepEqual(detectInputSource('https://www.deezer.com/en/album/123?utm_source=x'), { source: 'deezer', itemType: 'album' });
    assert.deepEqual(detectInputSource('https://deezer.com/track/456'), { source: 'deezer', itemType: 'track' });
    assert.deepEqual(detectInputSource('https://tidal.com/browse/album/123'), { source: 'tidal', itemType: 'album' });
    assert.deepEqual(detectInputSource('https://listen.tidal.com/track/456?u'), { source: 'tidal', itemType: 'track' });
});

test('parses the supplied Tidal slug and shared URL formats', () => {
    const cases: Array<[string, 'album' | 'track', string]> = [
        ['https://tidal.com/album/%D0%BE%D1%82%D0%BA%D0%B0%D0%B7/577286512', 'album', '577286512'],
        ['https://tidal.com/track/577286514/u', 'track', '577286514'],
        ['https://tidal.com/album/378695864/u', 'album', '378695864'],
        ['https://tidal.com/album/brat/367578589', 'album', '367578589'],
        ['https://tidal.com/album/romance-deluxe-edition/426541275', 'album', '426541275'],
        ['https://www.tidal.com/browse/album/brat/367578589?share=1', 'album', '367578589'],
    ];
    for (const [url, itemType, id] of cases) {
        assert.deepEqual(parseTidalUrl(url), { itemType, id });
        assert.deepEqual(detectInputSource(url), { source: 'tidal', itemType });
    }
});

test('rejects unsupported hosts, IDs, protocols, resources and shortened links', () => {
    for (const url of ['https://deezer.com.evil.test/album/1', 'http://deezer.com/album/1', 'https://deezer.com/album/abc', 'https://deezer.com/artist/1', 'https://link.deezer.com/s/x']) {
        assert.throws(() => parseDeezerUrl(url));
    }
    for (const url of ['https://tidal.com.evil.test/browse/track/1', 'http://tidal.com/track/1', 'https://tidal.com/track/abc', 'https://tidal.com/artist/1', 'https://tidal.com/browse/album/1/extra', 'https://tidal.com/album/123/456', 'https://tidal.com/track/123/extra', 'https://tidal.com/album/title/abc', 'https://tidal.com/track/123/u/extra']) {
        assert.throws(() => parseTidalUrl(url));
    }
});

test('resolves Deezer album and track input metadata and canonical URLs', async () => {
    const originalFetch = globalThis.fetch;
    try {
        globalThis.fetch = async (input) => {
            const url = String(input);
            if (url.endsWith('/album/123')) return Response.json({ title: 'Record', artist: { name: 'Artist' }, cover_xl: 'https://example.com/cover.jpg', release_date: '2024-01-01' });
            assert.equal(url, 'https://api.deezer.com/track/456');
            return Response.json({ title: 'Song', artist: { name: 'Artist' }, album: { cover_big: 'https://example.com/track.jpg' } });
        };
        const album = await resolveInputFromUrl('https://www.deezer.com/en/album/123');
        assert.equal(album.deezerUrl, 'https://www.deezer.com/album/123');
        assert.deepEqual(album.itemDetails, { albumName: 'Record', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: 'https://example.com/cover.jpg', releaseDate: '2024-01-01', itemType: 'album' });
        const track = await resolveInputFromUrl('https://www.deezer.com/track/456');
        assert.equal(track.itemDetails.albumName, 'Song');
        assert.equal(track.itemDetails.imageUrl, 'https://example.com/track.jpg');
        assert.equal(track.itemDetails.releaseDate, undefined);
        assert.equal(track.deezerUrl, 'https://www.deezer.com/track/456');
    } finally { globalThis.fetch = originalFetch; }
});

test('Deezer reports API errors and missing required metadata', async () => {
    const originalFetch = globalThis.fetch;
    try {
        globalThis.fetch = async () => Response.json({ error: { message: 'not found' } });
        await assert.rejects(getDeezerInputDetails('https://deezer.com/album/123'), /not found/);
        globalThis.fetch = async () => Response.json({ title: 'Record' });
        await assert.rejects(getDeezerInputDetails('https://deezer.com/album/123'), /missing title or artist/);
        globalThis.fetch = async () => new Response('', { status: 503 });
        await assert.rejects(getDeezerInputDetails('https://deezer.com/track/1'), /503/);
    } finally { globalThis.fetch = originalFetch; }
});

test('resolves Tidal albums and tracks from related artists, album and artwork', async () => {
    const originalFetch = globalThis.fetch;
    const originalId = process.env.TIDAL_CLIENT_ID;
    const originalSecret = process.env.TIDAL_CLIENT_SECRET;
    process.env.TIDAL_CLIENT_ID = 'id';
    process.env.TIDAL_CLIENT_SECRET = 'secret';
    const artist = { id: 'a', type: 'artists', attributes: { name: 'Artist' } };
    const artwork = { id: 'art', type: 'artworks', attributes: { files: [{ href: 'https://example.com/cover.jpg' }] } };
    const album = { id: '123', type: 'albums', attributes: { title: 'Record', releaseDate: '2024-01-01' }, relationships: { artists: { data: [{ id: 'a', type: 'artists' }] }, coverArt: { data: [{ id: 'art', type: 'artworks' }] } } };
    const track = { id: '456', type: 'tracks', attributes: { title: 'Song' }, relationships: { artists: { data: [{ id: 'a', type: 'artists' }] }, albums: { data: [{ id: '123', type: 'albums' }] } } };
    try {
        globalThis.fetch = async (input, init) => {
            if (String(input) === 'https://auth.tidal.com/v1/oauth2/token') return Response.json({ access_token: 'token' });
            const url = new URL(String(input));
            assert.equal(url.searchParams.get('countryCode'), 'US');
            assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer token');
            if (url.pathname === '/v2/albums/123') {
                assert.equal(url.searchParams.get('include'), 'artists,coverArt');
                return Response.json({ data: album, included: [artist, artwork] });
            }
            assert.equal(url.pathname, '/v2/tracks/456');
            assert.equal(url.searchParams.get('include'), 'artists,albums,albums.coverArt');
            return Response.json({ data: track, included: [artist, artwork, album] });
        };
        const albumResult = await resolveInputFromUrl('https://tidal.com/browse/album/123');
        assert.equal(albumResult.tidalUrl, 'https://tidal.com/browse/album/123');
        assert.deepEqual(albumResult.itemDetails, { albumName: 'Record', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: 'https://example.com/cover.jpg', releaseDate: '2024-01-01', itemType: 'album' });
        const trackResult = await resolveInputFromUrl('https://listen.tidal.com/track/456');
        assert.equal(trackResult.tidalUrl, 'https://tidal.com/browse/track/456');
        assert.deepEqual(trackResult.itemDetails, { albumName: 'Song', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: 'https://example.com/cover.jpg', releaseDate: '2024-01-01', itemType: 'track' });
    } finally {
        globalThis.fetch = originalFetch;
        if (originalId === undefined) delete process.env.TIDAL_CLIENT_ID; else process.env.TIDAL_CLIENT_ID = originalId;
        if (originalSecret === undefined) delete process.env.TIDAL_CLIENT_SECRET; else process.env.TIDAL_CLIENT_SECRET = originalSecret;
    }
});

test('Tidal input rejects API errors and missing resources', async () => {
    const originalFetch = globalThis.fetch;
    const originalId = process.env.TIDAL_CLIENT_ID;
    const originalSecret = process.env.TIDAL_CLIENT_SECRET;
    process.env.TIDAL_CLIENT_ID = 'id';
    process.env.TIDAL_CLIENT_SECRET = 'secret';
    try {
        globalThis.fetch = async (input) => String(input).includes('oauth2/token') ? Response.json({ access_token: 'token' }) : new Response('', { status: 404 });
        await assert.rejects(getTidalInputDetails('https://tidal.com/album/1'), /404/);
        globalThis.fetch = async (input) => String(input).includes('oauth2/token') ? Response.json({ access_token: 'token' }) : Response.json({ data: null });
        await assert.rejects(getTidalInputDetails('https://tidal.com/album/1'), /no matching resource/);
        globalThis.fetch = async (input) => String(input).includes('oauth2/token') ? Response.json({ access_token: 'token' }) : Response.json({ data: { id: '1', type: 'albums', attributes: { title: 'Record' } } });
        await assert.rejects(getTidalInputDetails('https://tidal.com/album/1'), /missing title or artist/);
        globalThis.fetch = async (input) => String(input).includes('oauth2/token') ? Response.json({ access_token: 'token' }) : Response.json({
            data: { id: '1', type: 'albums', attributes: { title: 'Record' }, relationships: { artists: { data: [{ id: 'a', type: 'artists' }] } } },
            included: [{ id: 'a', type: 'artists', attributes: { name: 'Artist' } }],
        });
        const result = await getTidalInputDetails('https://tidal.com/album/1');
        assert.equal(result.itemDetails.imageUrl, '');
        assert.equal(result.itemDetails.releaseDate, undefined);
    } finally {
        globalThis.fetch = originalFetch;
        if (originalId === undefined) delete process.env.TIDAL_CLIENT_ID; else process.env.TIDAL_CLIENT_ID = originalId;
        if (originalSecret === undefined) delete process.env.TIDAL_CLIENT_SECRET; else process.env.TIDAL_CLIENT_SECRET = originalSecret;
    }
});
