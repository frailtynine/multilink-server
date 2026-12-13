import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateTrackMatch, findMatchingTrack } from '../../src/utils/trackMatching';

test('requires a credited artist match before ranking by title and release date', () => {
    const tracks = [
        { name: 'Песня', artists: ['Другой'], date: '2024-01-01' },
        { name: 'Другая', artists: ['Артист'], date: '2024-01-01' },
        { name: 'Песня', artists: ['Гость', 'АРТИСТ'], date: '2023-01-01' },
        { name: 'Песня', artists: ['Артист'], date: '2024-01-06' },
    ];
    const options = { tracks, requestedTrackName: 'песня', requestedArtistName: 'артист', requestedReleaseDate: '2024-01-01',
        getTrackName: (track: typeof tracks[number]) => track.name,
        getArtistNames: (track: typeof tracks[number]) => track.artists,
        getReleaseDate: (track: typeof tracks[number]) => track.date };
    assert.equal(findMatchingTrack(options), tracks[3]);
    assert.equal(findMatchingTrack({ ...options, tracks: tracks.slice(0, 3) }), tracks[2]);
    assert.equal(findMatchingTrack({ ...options, tracks: [tracks[0]] }), undefined);
});

test('handles symbol-only, missing, and empty artist names safely', () => {
    assert.equal(evaluateTrackMatch('Song', '@', 'Song', ['@']).artistMatches, true);
    assert.equal(evaluateTrackMatch('Song', '@', 'Song', ['!']).artistMatches, false);
    assert.equal(evaluateTrackMatch('Song', '@', 'Song', [undefined, '']).artistMatches, false);
    assert.equal(evaluateTrackMatch('Song', '', 'Song', ['']).artistMatches, false);
});
