import assert from 'node:assert/strict';
import test from 'node:test';
import { findLinks } from '../../src/features/LinkFinder';
import { ResolvedInput } from '../../src/features/InputResolver';

test('findLinks retains source links and searches the other services', async () => {
    for (const source of ['deezer', 'tidal'] as const) {
        const calls: string[] = [];
        const input: ResolvedInput = {
            source, itemType: 'album',
            itemDetails: { albumName: 'Record', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: '', releaseDate: '2024-01-01', itemType: 'album' },
            ...(source === 'deezer' ? { deezerUrl: 'original-deezer' } : { tidalUrl: 'original-tidal' }),
        };
        const finders = {
            async spotifyAlbum(name: string, artist: string, date?: string) { calls.push(`spotify:${name}:${artist}:${date}`); return 'spotify'; },
            async spotifyTrack() { throw new Error('unexpected'); },
            bandcamp() { calls.push('bandcamp'); return 'bandcamp'; },
            async appleMusic() { calls.push('apple'); return 'apple'; },
            async deezer() { calls.push('deezer'); return 'deezer'; },
            async tidal() { calls.push('tidal'); return 'tidal'; },
        };
        const result = await findLinks(input, finders);
        assert.equal(result.deezerUrl, source === 'deezer' ? 'original-deezer' : 'deezer');
        assert.equal(result.tidalUrl, source === 'tidal' ? 'original-tidal' : 'tidal');
        assert.equal(calls.includes(source), false);
        assert.ok(calls.includes('spotify:Record:Artist:2024-01-01'));
    }
});

test('findLinks continues after a provider fails and uses track search', async () => {
    const input: ResolvedInput = {
        source: 'deezer', itemType: 'track', deezerUrl: 'original',
        itemDetails: { albumName: 'Song', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: '', itemType: 'track' },
    };
    const result = await findLinks(input, {
        async spotifyAlbum() { throw new Error('unexpected'); },
        async spotifyTrack() { throw new Error('search failed'); },
        bandcamp() { return 'bandcamp'; },
        async appleMusic() { return 'apple'; },
        async deezer() { throw new Error('unexpected'); },
        async tidal() { return 'tidal'; },
    });
    assert.equal(result.spotifyUrl, undefined);
    assert.equal(result.appleMusicUrl, 'apple');
    assert.equal(result.deezerUrl, 'original');
    assert.equal(result.tidalUrl, 'tidal');
});

test('findLinks retains an existing Spotify input URL when its re-search fails', async () => {
    const input: ResolvedInput = {
        source: 'spotify', itemType: 'album', spotifyUrl: 'original-spotify',
        itemDetails: { albumName: 'Record', artistName: 'Artist', primaryArtistName: 'Artist', imageUrl: '', itemType: 'album' },
    };
    const result = await findLinks(input, {
        async spotifyAlbum() { throw new Error('search failed'); },
        async spotifyTrack() { throw new Error('unexpected'); },
        bandcamp() { return 'bandcamp'; },
        async appleMusic() { return 'apple'; },
        async deezer() { return 'deezer'; },
        async tidal() { return 'tidal'; },
    });
    assert.equal(result.spotifyUrl, 'original-spotify');
});
