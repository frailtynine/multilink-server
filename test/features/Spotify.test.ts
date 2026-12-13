import assert from 'node:assert/strict';
import test from 'node:test';
import {
    findMatchingSpotifyAlbum,
    findMatchingSpotifyTrack,
    findSpotifyAlbumUrl,
    findSpotifyTrackUrl,
    getSpotifyAlbum,
    getSpotifyAlbumDetails,
    getSpotifyData,
    getSpotifyReleaseDate,
    getSpotifyTrackData,
    getSpotifyTrackDetails,
    parseSpotifyId,
    parseSpotifyTrackId,
} from '../../src/features/Spotify';
import {
    SpotifyAlbumResponse,
    SpotifyClient,
    SpotifySearchAlbumsResponse,
    SpotifySearchTracksResponse,
    SpotifyTrackResponse,
} from '../../src/types/spotify';

const spotifyAlbumResponse: SpotifyAlbumResponse = {
    data: {
        albumUnion: {
            __typename: 'Album',
            uri: 'spotify:album:2pvLN2jTZhYg9aWQyESDps',
            name: 'Feeling Is Structure',
            artists: {
                items: [
                    {
                        uri: 'spotify:artist:3QvQ41Z3m0bJjZ1bN3hD1x',
                        profile: {
                            name: 'Kangding Ray',
                        },
                    },
                    {
                        uri: 'spotify:artist:4mN3j60DdL8rSYxRZ9uLL9',
                        profile: {
                            name: 'Sigha',
                        },
                    },
                ],
            },
            coverArt: {
                sources: [
                    {
                        url: 'https://i.scdn.co/image/ab67616d0000b273example',
                        width: 640,
                        height: 640,
                    },
                ],
            },
            date: {
                isoString: '2026-05-08T00:00:00Z',
                precision: 'DAY',
            },
            sharingInfo: {
                shareUrl: 'https://open.spotify.com/album/2pvLN2jTZhYg9aWQyESDps',
            },
        },
    },
};

const spotifySearchAlbumsResponse: SpotifySearchAlbumsResponse = {
    data: {
        searchV2: {
            albums: {
                items: [
                    {
                        data: {
                            __typename: 'Album',
                            uri: 'spotify:album:first-match',
                            name: 'Graceful',
                            artists: {
                                items: [
                                    {
                                        uri: 'spotify:artist:artist-1',
                                        profile: {
                                            name: 'Touch Girl Apple Blossom',
                                        },
                                    },
                                ],
                            },
                            coverArt: {
                                sources: [],
                            },
                            date: {
                                year: 2026,
                            },
                        },
                    },
                    {
                        data: {
                            __typename: 'Album',
                            uri: 'spotify:album:wrong-artist',
                            name: 'Graceful',
                            artists: {
                                items: [
                                    {
                                        uri: 'spotify:artist:artist-2',
                                        profile: {
                                            name: 'Someone Else',
                                        },
                                    },
                                ],
                            },
                            coverArt: {
                                sources: [],
                            },
                            date: {
                                year: 2026,
                            },
                        },
                    },
                ],
            },
        },
    },
};

test('parseSpotifyId returns the spotify id from an album URL', () => {
    const spotifyId = parseSpotifyId('https://open.spotify.com/album/2up3OPMp9Tb4dAKM2erWXQ?si=example');

    assert.equal(spotifyId, '2up3OPMp9Tb4dAKM2erWXQ');
});

test('parseSpotifyId supports URLs with a trailing slash', () => {
    const spotifyId = parseSpotifyId('https://open.spotify.com/album/2up3OPMp9Tb4dAKM2erWXQ/');

    assert.equal(spotifyId, '2up3OPMp9Tb4dAKM2erWXQ');
});

test('parseSpotifyId rejects non-Spotify URLs', () => {
    assert.throws(() => parseSpotifyId('https://example.com/album/2up3OPMp9Tb4dAKM2erWXQ'), {
        message: 'Invalid Spotify URL',
    });
});

test('parseSpotifyId rejects Spotify URLs that are not album URLs', () => {
    assert.throws(() => parseSpotifyId('https://open.spotify.com/track/2up3OPMp9Tb4dAKM2erWXQ'), {
        message: 'Invalid Spotify URL',
    });
});

test('getSpotifyData uses the parsed album id with the new Spotify client', async () => {
    let requestedSpotifyId: string | undefined;
    const spotifyClient: SpotifyClient = {
        async getAlbum(id: string): Promise<SpotifyAlbumResponse> {
            requestedSpotifyId = id;

            return spotifyAlbumResponse;
        },
        async searchAlbums(): Promise<SpotifySearchAlbumsResponse> {
            throw new Error('not implemented');
        },
        async getTrack(): Promise<SpotifyTrackResponse> {
            throw new Error('not implemented');
        },
        async searchTracks(): Promise<SpotifySearchTracksResponse> {
            throw new Error('not implemented');
        },
    };

    const result = await getSpotifyData(
        'https://open.spotify.com/album/2pvLN2jTZhYg9aWQyESDps?si=example',
        spotifyClient,
    );

    assert.equal(requestedSpotifyId, '2pvLN2jTZhYg9aWQyESDps');
    assert.deepEqual(result, spotifyAlbumResponse);
});

test('getSpotifyAlbum returns the album from albumUnion', () => {
    assert.deepEqual(getSpotifyAlbum(spotifyAlbumResponse), spotifyAlbumResponse.data?.albumUnion);
});

test('getSpotifyAlbumDetails extracts the fields used by the app from the new Spotify response', () => {
    assert.deepEqual(getSpotifyAlbumDetails(spotifyAlbumResponse), {
        spotifyUrl: 'https://open.spotify.com/album/2pvLN2jTZhYg9aWQyESDps',
        albumName: 'Feeling Is Structure',
        artistName: 'Kangding Ray, Sigha',
        primaryArtistName: 'Kangding Ray',
        imageUrl: 'https://i.scdn.co/image/ab67616d0000b273example',
        releaseDate: '2026-05-08',
    });
});

test('getSpotifyReleaseDate preserves month precision', () => {
    const spotifyAlbum = getSpotifyAlbum({
        data: {
            albumUnion: {
                ...spotifyAlbumResponse.data!.albumUnion!,
                date: {
                    isoString: '2026-05',
                    precision: 'MONTH',
                },
            },
        },
    });

    assert.equal(getSpotifyReleaseDate(spotifyAlbum), '2026-05');
});

test('getSpotifyAlbum falls back to a canonical URL when shareUrl is missing', () => {
    assert.equal(
        getSpotifyAlbumDetails({
            data: {
                albumUnion: {
                    ...spotifyAlbumResponse.data!.albumUnion!,
                    sharingInfo: {},
                },
            },
        }).spotifyUrl,
        'https://open.spotify.com/album/2pvLN2jTZhYg9aWQyESDps',
    );
});

test('findMatchingSpotifyAlbum prefers the result with matching album, artist, and year', () => {
    const matchingAlbum = findMatchingSpotifyAlbum(
        spotifySearchAlbumsResponse.data.searchV2.albums.items,
        'Graceful',
        'Touch Girl Apple Blossom',
        '2026-05-15',
    );

    assert.deepEqual(matchingAlbum, spotifySearchAlbumsResponse.data.searchV2.albums.items[0]);
});

test('findMatchingSpotifyAlbum uses shared edition matching with Spotify year precision', () => {
    const original = spotifySearchAlbumsResponse.data.searchV2.albums.items[0];
    const album = { ...original, data: { ...original.data, name: 'I Love My Computer (Deluxe)', date: { ...original.data.date, year: 2024 }, artists: { ...original.data.artists, items: [{ uri: 'spotify:artist:test', profile: { name: 'Test Artist' } }] } } };
    assert.equal(findMatchingSpotifyAlbum([album], 'I Love My Computer, All My Friends Are Inside It', 'Test Artist', '2024-01-01'), album);
});

test('findMatchingSpotifyAlbum returns undefined when no candidate matches album or artist', () => {
    const matchingAlbum = findMatchingSpotifyAlbum(
        [
            {
                data: {
                    __typename: 'Album',
                    uri: 'spotify:album:irrelevant',
                    name: 'Absolutely Different',
                    artists: {
                        items: [
                            {
                                uri: 'spotify:artist:irrelevant',
                                profile: {
                                    name: 'Completely Different Artist',
                                },
                            },
                        ],
                    },
                    coverArt: {
                        sources: [],
                    },
                    date: {
                        year: 2026,
                    },
                },
            },
        ],
        'Graceful',
        'Touch Girl Apple Blossom',
        '2026-05-15',
    );

    assert.equal(matchingAlbum, undefined);
});

test('findMatchingSpotifyAlbum returns undefined when only album name matches', () => {
    const matchingAlbum = findMatchingSpotifyAlbum(
        [
            {
                data: {
                    __typename: 'Album',
                    uri: 'spotify:album:album-only-match',
                    name: 'Graceful',
                    artists: {
                        items: [
                            {
                                uri: 'spotify:artist:wrong',
                                profile: {
                                    name: 'Another Artist',
                                },
                            },
                        ],
                    },
                    coverArt: {
                        sources: [],
                    },
                    date: {
                        year: 2030,
                    },
                },
            },
        ],
        'Graceful',
        'Touch Girl Apple Blossom',
        '2026-05-15',
    );

    assert.equal(matchingAlbum, undefined);
});

test('findMatchingSpotifyAlbum matches when album and artist names contain each other', () => {
    const matchingAlbum = findMatchingSpotifyAlbum(
        [
            {
                data: {
                    __typename: 'Album',
                    uri: 'spotify:album:contains-match',
                    name: 'Bottom of the Hill (Deluxe Edition)',
                    artists: {
                        items: [
                            {
                                uri: 'spotify:artist:contains-match',
                                profile: {
                                    name: 'Achers, Guest Vocalist',
                                },
                            },
                        ],
                    },
                    coverArt: {
                        sources: [],
                    },
                    date: {
                        year: 2026,
                    },
                },
            },
        ],
        'Bottom of the Hill',
        'Achers',
        '2026-05-15',
    );

    assert.equal(matchingAlbum?.data.uri, 'spotify:album:contains-match');
});

test('findSpotifyAlbumUrl returns a canonical album URL from search results', async () => {
    let requestedTerms: string | undefined;
    let requestedLimit: number | undefined;
    const spotifyClient: SpotifyClient = {
        async getAlbum(): Promise<SpotifyAlbumResponse> {
            throw new Error('not implemented');
        },
        async searchAlbums(terms: string, limit?: number): Promise<SpotifySearchAlbumsResponse> {
            requestedTerms = terms;
            requestedLimit = limit;

            return spotifySearchAlbumsResponse;
        },
        async getTrack(): Promise<SpotifyTrackResponse> {
            throw new Error('not implemented');
        },
        async searchTracks(): Promise<SpotifySearchTracksResponse> {
            throw new Error('not implemented');
        },
    };

    const spotifyUrl = await findSpotifyAlbumUrl(
        'Graceful',
        'Touch Girl Apple Blossom',
        '2026-05-15',
        spotifyClient,
    );

    assert.equal(requestedTerms, 'Touch Girl Apple Blossom Graceful');
    assert.equal(requestedLimit, 10);
    assert.equal(spotifyUrl, 'https://open.spotify.com/album/first-match');
});

test('Spotify logs album candidates and why their release years do not match', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    const client: SpotifyClient = {
        async getAlbum() { throw new Error('not implemented'); },
        async getTrack() { throw new Error('not implemented'); },
        async searchTracks() { throw new Error('not implemented'); },
        async searchAlbums() { return spotifySearchAlbumsResponse; },
    };
    try {
        await assert.rejects(findSpotifyAlbumUrl('Graceful', 'Touch Girl Apple Blossom', '2020-01-01', client), /Album not found/);
        const line = lines.find((entry) => entry.includes('Spotify album search results'))!;
        const context = JSON.parse(line.slice(line.indexOf(' - {') + 3));
        assert.equal(context.outcome, 'no matching candidate or ambiguous variants');
        assert.equal(context.candidates[0].titleMatches, true);
        assert.equal(context.candidates[0].releaseDateMatches, false);
        assert.equal(context.candidates[1].artistMatches, false);
        assert.ok(lines.some((entry) => entry.includes('Searching Spotify catalog')));
    } finally {
        console.log = originalLog;
    }
});

const spotifyTrackResponse: SpotifyTrackResponse = {
    data: {
        trackUnion: {
            __typename: 'Track',
            id: 'trackId123',
            uri: 'spotify:track:trackId123',
            name: 'Graceful (Title Track)',
            sharingInfo: {
                shareUrl: 'https://open.spotify.com/track/trackId123',
                shareId: 'trackId123',
            },
            artistsWithRoles: {
                items: [
                    {
                        role: 'MAIN',
                        artist: {
                            id: 'artistId1',
                            uri: 'spotify:artist:artistId1',
                            profile: {
                                name: 'Touch Girl Apple Blossom',
                            },
                        },
                    },
                ],
            },
            albumOfTrack: {
                id: 'albumId1',
                name: 'Graceful',
                uri: 'spotify:album:albumId1',
                date: {
                    isoString: '2026-05-15T00:00:00Z',
                    precision: 'DAY',
                    year: 2026,
                },
                coverArt: {
                    sources: [
                        {
                            url: 'https://i.scdn.co/image/track-cover',
                            width: 640,
                            height: 640,
                        },
                    ],
                },
            },
        },
    },
};

const spotifySearchTracksResponse: SpotifySearchTracksResponse = {
    data: {
        searchV2: {
            tracksV2: {
                items: [
                    {
                        item: {
                            data: {
                                __typename: 'Track',
                                uri: 'spotify:track:track-match',
                                id: 'track-match',
                                name: 'Graceful (Title Track)',
                                albumOfTrack: {
                                    uri: 'spotify:album:albumId1',
                                    name: 'Graceful',
                                    id: 'albumId1',
                                    coverArt: {
                                        sources: [],
                                    },
                                },
                                artists: {
                                    items: [
                                        {
                                            uri: 'spotify:artist:artist-1',
                                            profile: {
                                                name: 'Touch Girl Apple Blossom',
                                            },
                                        },
                                    ],
                                },
                            },
                        },
                    },
                    {
                        item: {
                            data: {
                                __typename: 'Track',
                                uri: 'spotify:track:wrong-artist',
                                id: 'wrong-artist',
                                name: 'Graceful (Title Track)',
                                albumOfTrack: {
                                    uri: 'spotify:album:otherAlbum',
                                    name: 'Other Album',
                                    id: 'otherAlbum',
                                    coverArt: {
                                        sources: [],
                                    },
                                },
                                artists: {
                                    items: [
                                        {
                                            uri: 'spotify:artist:artist-2',
                                            profile: {
                                                name: 'Someone Else',
                                            },
                                        },
                                    ],
                                },
                            },
                        },
                    },
                ],
            },
        },
    },
};

test('parseSpotifyTrackId returns the spotify track id from a track URL', () => {
    const trackId = parseSpotifyTrackId('https://open.spotify.com/track/trackId123?si=example');

    assert.equal(trackId, 'trackId123');
});

test('parseSpotifyTrackId rejects album URLs', () => {
    assert.throws(() => parseSpotifyTrackId('https://open.spotify.com/album/2up3OPMp9Tb4dAKM2erWXQ'), {
        message: 'Invalid Spotify URL',
    });
});

test('getSpotifyTrackData uses the parsed track id with the Spotify client', async () => {
    let requestedTrackId: string | undefined;
    const spotifyClient: SpotifyClient = {
        async getAlbum(): Promise<SpotifyAlbumResponse> {
            throw new Error('not implemented');
        },
        async searchAlbums(): Promise<SpotifySearchAlbumsResponse> {
            throw new Error('not implemented');
        },
        async getTrack(id: string): Promise<SpotifyTrackResponse> {
            requestedTrackId = id;

            return spotifyTrackResponse;
        },
        async searchTracks(): Promise<SpotifySearchTracksResponse> {
            throw new Error('not implemented');
        },
    };

    const result = await getSpotifyTrackData(
        'https://open.spotify.com/track/trackId123?si=example',
        spotifyClient,
    );

    assert.equal(requestedTrackId, 'trackId123');
    assert.deepEqual(result, spotifyTrackResponse);
});

test('getSpotifyTrackDetails extracts fields from the Spotify track response', () => {
    assert.deepEqual(getSpotifyTrackDetails(spotifyTrackResponse), {
        spotifyUrl: 'https://open.spotify.com/track/trackId123',
        trackName: 'Graceful (Title Track)',
        albumName: 'Graceful',
        artistName: 'Touch Girl Apple Blossom',
        primaryArtistName: 'Touch Girl Apple Blossom',
        imageUrl: 'https://i.scdn.co/image/track-cover',
        releaseDate: '2026-05-15',
    });
});

test('findMatchingSpotifyTrack prefers the result with matching track name and artist', () => {
    const matchingTrack = findMatchingSpotifyTrack(
        spotifySearchTracksResponse.data.searchV2.tracksV2.items,
        'Graceful (Title Track)',
        'Touch Girl Apple Blossom',
    );

    assert.deepEqual(matchingTrack, spotifySearchTracksResponse.data.searchV2.tracksV2.items[0]);
});

test('findMatchingSpotifyTrack rejects matching titles by a different artist', () => {
    const tracks = spotifySearchTracksResponse.data.searchV2.tracksV2.items;
    assert.equal(findMatchingSpotifyTrack([tracks[1]], 'Graceful (Title Track)', 'Touch Girl Apple Blossom'), undefined);
});

test('findMatchingSpotifyTrack prefers a matching artist over an exact title by another artist', () => {
    const [match, wrongArtist] = spotifySearchTracksResponse.data.searchV2.tracksV2.items;
    const differentTitle = { item: { data: { ...match.item.data, name: 'Another Song' } } };
    assert.equal(findMatchingSpotifyTrack([wrongArtist, differentTitle], 'Graceful (Title Track)', 'Touch Girl Apple Blossom'), differentTitle);
});

test('findMatchingSpotifyTrack matches any credited artist, ignoring case', () => {
    const [first, second] = spotifySearchTracksResponse.data.searchV2.tracksV2.items;
    const collaboration = { item: { data: { ...second.item.data, artists: { items: [...second.item.data.artists.items, ...first.item.data.artists.items] } } } };
    assert.equal(findMatchingSpotifyTrack([collaboration], 'Graceful (Title Track)', 'touch girl apple blossom'), collaboration);
});

test('findMatchingSpotifyTrack matches symbol-only artists without matching empty or unrelated names', () => {
    const [track] = spotifySearchTracksResponse.data.searchV2.tracksV2.items;
    const withArtist = (name: string) => ({ item: { data: { ...track.item.data, artists: { items: [{ uri: 'artist', profile: { name } }] } } } });
    const at = withArtist('@');
    assert.equal(findMatchingSpotifyTrack([withArtist('!'), at], 'Graceful (Title Track)', '@'), at);
    assert.equal(findMatchingSpotifyTrack([withArtist('!')], 'Graceful (Title Track)', '@'), undefined);
    assert.equal(findMatchingSpotifyTrack([withArtist('')], 'Graceful (Title Track)', ''), undefined);
});

test('findSpotifyTrackUrl returns a canonical track URL from search results', async () => {
    let requestedTerms: string | undefined;
    let requestedLimit: number | undefined;
    const spotifyClient: SpotifyClient = {
        async getAlbum(): Promise<SpotifyAlbumResponse> {
            throw new Error('not implemented');
        },
        async searchAlbums(): Promise<SpotifySearchAlbumsResponse> {
            throw new Error('not implemented');
        },
        async getTrack(): Promise<SpotifyTrackResponse> {
            throw new Error('not implemented');
        },
        async searchTracks(terms: string, limit?: number): Promise<SpotifySearchTracksResponse> {
            requestedTerms = terms;
            requestedLimit = limit;

            return spotifySearchTracksResponse;
        },
    };

    const trackUrl = await findSpotifyTrackUrl(
        'Graceful (Title Track)',
        'Touch Girl Apple Blossom',
        spotifyClient,
    );

    assert.equal(requestedTerms, 'Touch Girl Apple Blossom Graceful (Title Track)');
    assert.equal(requestedLimit, 10);
    assert.equal(trackUrl, 'https://open.spotify.com/track/track-match');
});

test('Spotify logs track scores and the selected candidate', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    const client: SpotifyClient = {
        async getAlbum() { throw new Error('not implemented'); },
        async searchAlbums() { throw new Error('not implemented'); },
        async getTrack() { throw new Error('not implemented'); },
        async searchTracks() { return spotifySearchTracksResponse; },
    };
    try {
        await findSpotifyTrackUrl('Graceful (Title Track)', 'Touch Girl Apple Blossom', client);
        const line = lines.find((entry) => entry.includes('Spotify track search results'))!;
        const context = JSON.parse(line.slice(line.indexOf(' - {') + 3));
        assert.equal(context.selectedId, 'spotify:track:track-match');
        assert.equal(context.candidates[0].score, 7);
    } finally {
        console.log = originalLog;
    }
});

test('Spotify track lookup reports no matching artist rather than returning a wrong-artist result', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    const response = { data: { searchV2: { tracksV2: { items: [spotifySearchTracksResponse.data.searchV2.tracksV2.items[1]] } } } };
    const client: SpotifyClient = {
        async getAlbum() { throw new Error('not implemented'); },
        async searchAlbums() { throw new Error('not implemented'); },
        async getTrack() { throw new Error('not implemented'); },
        async searchTracks() { return response; },
    };
    try {
        await assert.rejects(findSpotifyTrackUrl('Graceful (Title Track)', 'Touch Girl Apple Blossom', client), /Track not found on Spotify/);
        const line = lines.find((entry) => entry.includes('Spotify track search results'))!;
        const context = JSON.parse(line.slice(line.indexOf(' - {') + 3));
        assert.equal(context.outcome, 'no matching artist');
        assert.equal(context.candidates[0].artistMatches, false);
        assert.equal(context.candidates[0].score, null);
    } finally {
        console.log = originalLog;
    }
});
