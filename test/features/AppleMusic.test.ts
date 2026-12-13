import assert from 'node:assert/strict';
import test from 'node:test';
import {
    AppleMusicFinder,
    ResourceType,
    extractAppleMusicAlbums,
    extractAppleMusicSongs,
    findMatchingAppleMusicAlbum,
    findMatchingAppleMusicSong,
    searchAppleMusic,
} from '../../src/features/AppleMusic/AppleMusic';
import { AppleMusicAlbumResult, AppleMusicSearchResponse, AppleMusicSongResult } from '../../src/types/appleMusic';

const appleMusicAlbums: AppleMusicAlbumResult[] = [
    {
        id: 'first',
        type: 'albums',
        href: '/v1/catalog/ru/albums/first',
        attributes: {
            artistName: 'American Football',
            name: 'American Football (Lp3)',
            releaseDate: '2019-03-22',
            url: 'https://music.apple.com/ru/album/american-football-lp3/first',
        },
    },
    {
        id: 'second',
        type: 'albums',
        href: '/v1/catalog/ru/albums/second',
        attributes: {
            artistName: 'American Football',
            name: 'American Football (Lp4)',
            releaseDate: '2026-05-01',
            url: 'https://music.apple.com/ru/album/american-football-lp4/second',
        },
    },
];

const appleMusicSearchResponse: AppleMusicSearchResponse = {
    results: {
        albums: {
            href: '/v1/catalog/ru/search?groups=album',
            name: 'Альбомы',
            groupId: 'album',
            data: appleMusicAlbums,
        },
    },
};

test('extractAppleMusicAlbums returns albums from searchResults', () => {
    assert.deepEqual(extractAppleMusicAlbums(appleMusicSearchResponse), appleMusicAlbums);
});

test('findMatchingAppleMusicAlbum returns the album with the matching Spotify release date', () => {
    const matchingAlbum = findMatchingAppleMusicAlbum(
        appleMusicAlbums,
        'American Football (LP4)',
        'American Football',
        '2026-05-01',
    );

    assert.deepEqual(matchingAlbum, appleMusicAlbums[1]);
});

const computerAlbum: AppleMusicAlbumResult = {
    id: 'computer-deluxe',
    type: 'albums',
    href: '/v1/catalog/us/albums/computer-deluxe',
    attributes: {
        name: 'I Love My Computer (Deluxe)',
        artistName: 'Test Artist',
        releaseDate: '2024-01-05',
        url: 'https://music.apple.com/us/album/computer-deluxe',
    },
};
const computerTitle = 'I Love My Computer, All My Friends Are Inside It';

test('findMatchingAppleMusicAlbum matches a shortened deluxe title within seven days', () => {
    assert.equal(findMatchingAppleMusicAlbum([computerAlbum], computerTitle, 'Test Artist', '2024-01-01'), computerAlbum);
});

test('findMatchingAppleMusicAlbum prefers a date match over a closer title with a different date', () => {
    const closer = { ...computerAlbum, id: 'closer', attributes: { ...computerAlbum.attributes, name: computerTitle, releaseDate: '2023-01-01' } };
    assert.equal(findMatchingAppleMusicAlbum([closer, computerAlbum], computerTitle, 'Test Artist', '2024-01-01'), computerAlbum);
});

test('findMatchingAppleMusicAlbum permits a different date for a clear deluxe edition', () => {
    assert.equal(findMatchingAppleMusicAlbum([computerAlbum], computerTitle, 'Test Artist', '2023-01-01'), computerAlbum);
});

test('findMatchingAppleMusicAlbum rejects a fuzzy title when the artist differs', () => {
    assert.equal(findMatchingAppleMusicAlbum([computerAlbum], computerTitle, 'Other Artist', '2024-01-01'), undefined);
});

test('findMatchingAppleMusicAlbum rejects a fuzzy title with a different date when it is not an edition', () => {
    const album = { ...computerAlbum, attributes: { ...computerAlbum.attributes, name: 'I Love My Computer' } };
    assert.equal(findMatchingAppleMusicAlbum([album], computerTitle, 'Test Artist', '2023-01-01'), undefined);
});

test('findMatchingAppleMusicAlbum rejects a short shared title', () => {
    const album = { ...computerAlbum, attributes: { ...computerAlbum.attributes, name: 'I Love (Deluxe)' } };
    assert.equal(findMatchingAppleMusicAlbum([album], computerTitle, 'Test Artist', '2024-01-01'), undefined);
});

test('findMatchingAppleMusicAlbum does not choose between equally plausible fuzzy matches', () => {
    const other = { ...computerAlbum, id: 'other' };
    assert.equal(findMatchingAppleMusicAlbum([computerAlbum, other], computerTitle, 'Test Artist', '2024-01-01'), undefined);
});

test('AppleMusicFinder finds an album with a Cyrillic title', async () => {
    const album: AppleMusicAlbumResult = {
        id: '6832565560',
        type: 'albums',
        href: '/v1/catalog/us/albums/6832565560',
        attributes: {
            name: 'ЗЛА НЕТ',
            artistName: 'Dolphin',
            releaseDate: '2026-11-19',
            url: 'https://music.apple.com/us/album/6832565560',
        },
    };
    const client = {
        async init() {},
        Search: { async search() { return { results: { albums: { data: [album] } } }; } },
    };

    assert.equal(await AppleMusicFinder('ЗЛА НЕТ', 'Dolphin', '2026-11-19', client), album.attributes.url);
});

test('findMatchingAppleMusicAlbum matches within seven days of requested release date', () => {
    const matchingAlbum = findMatchingAppleMusicAlbum(
        [
            {
                id: 'near',
                type: 'albums',
                href: '/v1/catalog/ru/albums/near',
                attributes: {
                    artistName: 'American Football',
                    name: 'American Football (LP4)',
                    releaseDate: '2026-05-03',
                    url: 'https://music.apple.com/ru/album/near',
                },
            },
            {
                id: 'farther',
                type: 'albums',
                href: '/v1/catalog/ru/albums/farther',
                attributes: {
                    artistName: 'American Football',
                    name: 'American Football (LP4) Extended',
                    releaseDate: '2026-05-07',
                    url: 'https://music.apple.com/ru/album/farther',
                },
            },
        ],
        'American Football (LP4)',
        'American Football',
        '2026-05-01',
    );

    assert.deepEqual(matchingAlbum, {
        id: 'near',
        type: 'albums',
        href: '/v1/catalog/ru/albums/near',
        attributes: {
            artistName: 'American Football',
            name: 'American Football (LP4)',
            releaseDate: '2026-05-03',
            url: 'https://music.apple.com/ru/album/near',
        },
    });
});

test('findMatchingAppleMusicAlbum does not match albums more than seven days away', () => {
    const matchingAlbum = findMatchingAppleMusicAlbum(
        appleMusicAlbums,
        'American Football (LP4)',
        'American Football',
        '2026-05-20',
    );

    assert.equal(matchingAlbum, undefined);
});

test('findMatchingAppleMusicAlbum matches by release date prefix for month precision', () => {
    const matchingAlbum = findMatchingAppleMusicAlbum(
        appleMusicAlbums,
        'American Football (LP4)',
        'American Football',
        '2026-05',
    );

    assert.deepEqual(matchingAlbum, appleMusicAlbums[1]);
});

test('searchAppleMusic initialises the client and searches with the given resource type', async () => {
    let initialized = false;
    let request:
        | {
            term: string;
            types: unknown[];
            limit: number;
        }
        | undefined;

    const fakeClient = {
        async init() {
            initialized = true;
        },
        Search: {
            async search(options: { term: string; types: unknown[]; limit: number }) {
                request = options;

                return appleMusicSearchResponse;
            },
        },
    };

    const result = await searchAppleMusic('American Football', 'American Football (LP4)', ResourceType.Albums, fakeClient);

    assert.equal(initialized, true);
    assert.deepEqual(request, {
        term: 'American Football American Football (LP4)',
        types: ['albums'],
        limit: 10,
    });
    assert.deepEqual(result, appleMusicSearchResponse);
});

test('AppleMusicFinder returns the matched album url from search results', async () => {
    const fakeClient = {
        async init() {},
        Search: {
            async search() {
                return appleMusicSearchResponse;
            },
        },
    };

    assert.equal(
        await AppleMusicFinder('American Football (LP4)', 'American Football', '2026-05-01', fakeClient),
        'https://music.apple.com/ru/album/american-football-lp4/second',
    );
});

test('AppleMusicFinder matches the title and artist when no release date is supplied', async () => {
    const client = { async init() {}, Search: { async search() { return appleMusicSearchResponse; } } };
    assert.equal(
        await AppleMusicFinder('American Football (LP4)', 'American Football', undefined, client),
        appleMusicAlbums[1].attributes.url,
    );
});

test('AppleMusicFinder logs candidates and release date mismatch when no album matches', async () => {
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    try {
        const fakeClient = {
            async init() {},
            Search: { async search() { return appleMusicSearchResponse; } },
        };
        await assert.rejects(
            AppleMusicFinder('American Football (LP4)', 'American Football', '2026-05-20', fakeClient),
            /Album not found on Apple Music/,
        );
        const line = lines.find((entry) => entry.includes('Apple Music album search results'));
        assert.ok(line);
        const context = JSON.parse(line.slice(line.indexOf(' - {') + 3));
        assert.equal(context.outcome, 'no matching candidate');
        assert.equal(context.candidates[1].titleMatches, true);
        assert.equal(context.candidates[1].artistMatches, true);
        assert.equal(context.candidates[1].releaseDateMatches, false);
    } finally {
        console.log = originalLog;
    }
});

const appleMusicSongs: AppleMusicSongResult[] = [
    {
        id: 'song-first',
        type: 'songs',
        href: '/v1/catalog/ru/songs/song-first',
        attributes: {
            artistName: 'American Football',
            name: 'Never Meant',
            releaseDate: '1999-05-26',
            url: 'https://music.apple.com/ru/album/never-meant/song-first',
        },
    },
    {
        id: 'song-second',
        type: 'songs',
        href: '/v1/catalog/ru/songs/song-second',
        attributes: {
            artistName: 'American Football',
            name: 'The Summer Ends',
            releaseDate: '1999-05-26',
            url: 'https://music.apple.com/ru/album/the-summer-ends/song-second',
        },
    },
];

const appleMusicSongsSearchResponse: AppleMusicSearchResponse = {
    results: {
        songs: {
            href: '/v1/catalog/ru/search?groups=song',
            name: 'Песни',
            groupId: 'song',
            data: appleMusicSongs,
        },
    },
};

test('extractAppleMusicSongs returns songs from search results', () => {
    assert.deepEqual(extractAppleMusicSongs(appleMusicSongsSearchResponse), appleMusicSongs);
});

test('findMatchingAppleMusicSong matches title and artist when no release date is provided', () => {
    const matchingSong = findMatchingAppleMusicSong(appleMusicSongs, 'Never Meant', 'American Football');

    assert.deepEqual(matchingSong, appleMusicSongs[0]);
});

test('findMatchingAppleMusicSong returns song within seven days of release date', () => {
    const matchingSong = findMatchingAppleMusicSong(appleMusicSongs, 'Never Meant', 'American Football', '1999-05-26');

    assert.deepEqual(matchingSong, appleMusicSongs[0]);
});

test('findMatchingAppleMusicSong rejects the same title by a different artist, including the reported @ case', () => {
    const wrongArtist = { ...appleMusicSongs[0], attributes: { ...appleMusicSongs[0].attributes, name: 'Love In The Dark', artistName: 'Jessie Reyez' } };
    assert.equal(findMatchingAppleMusicSong([wrongArtist], 'Love In The Dark', '@', '2026-10-16'), undefined);
});

test('AppleMusicFinder does not return a song by a different artist', async () => {
    const wrongArtist = { ...appleMusicSongs[0], attributes: { ...appleMusicSongs[0].attributes, name: 'Love In The Dark', artistName: 'Jessie Reyez' } };
    const client = { async init() {}, Search: { async search() { return { results: { songs: { data: [wrongArtist] } } }; } } };
    await assert.rejects(AppleMusicFinder('Love In The Dark', '@', '2026-10-16', client, 'track'), /Song not found on Apple Music/);
});

test('AppleMusicFinder accepts an @ artist when the catalog search returns the actual song', async () => {
    const song = { ...appleMusicSongs[0], attributes: { ...appleMusicSongs[0].attributes, name: 'Love In The Dark', artistName: '@', releaseDate: '2026-10-16' } };
    const client = { async init() {}, Search: { async search() { return { results: { songs: { data: [song] } } }; } } };
    assert.equal(await AppleMusicFinder('Love In The Dark', '@', '2026-10-16', client, 'track'), song.attributes.url);
});

test('findMatchingAppleMusicSong prefers title before date among matching artists', () => {
    const exact = { ...appleMusicSongs[0], attributes: { ...appleMusicSongs[0].attributes, releaseDate: '2000-01-01' } };
    assert.equal(findMatchingAppleMusicSong([appleMusicSongs[1], exact], 'Never Meant', 'American Football', '1999-05-26'), exact);
});

test('searchAppleMusic uses ResourceType.Songs when searching for tracks', async () => {
    let request: { term: string; types: unknown[]; limit: number } | undefined;
    const fakeClient = {
        async init() {},
        Search: {
            async search(options: { term: string; types: unknown[]; limit: number }) {
                request = options;

                return appleMusicSongsSearchResponse;
            },
        },
    };

    const result = await searchAppleMusic('American Football', 'Never Meant', ResourceType.Songs, fakeClient);

    assert.deepEqual(request?.types, ['songs']);
    assert.equal(request?.term, 'American Football Never Meant');
    assert.deepEqual(result, appleMusicSongsSearchResponse);
});

test('AppleMusicFinder with itemType=track returns song url from search results', async () => {
    const fakeClient = {
        async init() {},
        Search: {
            async search() {
                return appleMusicSongsSearchResponse;
            },
        },
    };

    assert.equal(
        await AppleMusicFinder('Never Meant', 'American Football', '1999-05-26', fakeClient, 'track'),
        'https://music.apple.com/ru/album/never-meant/song-first',
    );
});
