import getAppleMusicDevToken from './AppleMusicDevToken';
import {
    AppleMusicAlbumResult,
    AppleMusicSearchResponse,
    AppleMusicSearchResultContainer,
    AppleMusicSongResult,
} from '../../types/appleMusic';
import { evaluateAlbumVariant, findMatchingAlbum, normalizeText } from '../../utils/albumMatching';
import { releaseDatesMatch } from '../../utils/releaseDate';
import { getLogger } from '../../logging/logger';
import { evaluateTrackMatch, findMatchingTrack } from '../../utils/trackMatching';

const logger = getLogger('apple-music');

export interface AppleMusicClient {
    init(): Promise<void>;
    Search: {
        search(options: {
            term: string;
            types: ResourceType[];
            limit: number;
        }): Promise<AppleMusicSearchResponse>;
    };
}

export enum ResourceType {
    Albums = 'albums',
    Songs = 'songs',
}

function resolveAppleMusicRegion(): string {
    const configuredRegion = process.env.APPLE_MUSIC_REGION?.trim().toLowerCase();

    if (configuredRegion && /^[a-z]{2}$/.test(configuredRegion)) {
        return configuredRegion;
    }

    return 'us';
}

class AppleMusicApiClient implements AppleMusicClient {
    private readonly region: string;
    private developerToken?: string;

    constructor(region: string) {
        this.region = region;
    }

    async init(): Promise<void> {
        if (!this.developerToken) {
            this.developerToken = await getAppleMusicDevToken();
        }
    }

    Search = {
        search: async (options: {
            term: string;
            types: ResourceType[];
            limit: number;
        }): Promise<AppleMusicSearchResponse> => {
            if (!this.developerToken) {
                throw new Error('Apple Music client not initialized');
            }

            const url = new URL(`https://api.music.apple.com/v1/catalog/${this.region}/search`);
            url.searchParams.set('term', options.term);
            url.searchParams.set('types', options.types.join(','));
            url.searchParams.set('limit', String(options.limit));

            logger.info('Searching Apple Music catalog', { storefront: this.region, ...options });

            const response = await fetch(url, {
                headers: {
                    Authorization: `Bearer ${this.developerToken}`,
                },
            });

            if (!response.ok) {
                const body = await response.text();
                logger.warn('Apple Music catalog search failed', { storefront: this.region, status: response.status, body });
                throw new Error(`Apple Music search failed (${response.status}): ${body}`);
            }

            return (await response.json()) as AppleMusicSearchResponse;
        },
    };
}

export function createAppleMusicClient(): AppleMusicClient {
    return new AppleMusicApiClient(resolveAppleMusicRegion());
}

export function extractAppleMusicAlbums(
    searchResponse: AppleMusicSearchResponse,
): AppleMusicAlbumResult[] {
    const albumGroup: AppleMusicSearchResultContainer | undefined = searchResponse.results?.albums;

    return albumGroup?.data ?? [];
}

export function findMatchingAppleMusicAlbum(
    results: AppleMusicAlbumResult[],
    requestedAlbumName: string,
    requestedArtistName: string,
    spotifyReleaseDate?: string,
): AppleMusicAlbumResult | undefined {
    return findMatchingAlbum({
        albums: results,
        requestedAlbumName,
        requestedArtistName,
        requestedReleaseDate: spotifyReleaseDate,
        getAlbumName: (album) => album.attributes.name,
        getArtistName: (album) => album.attributes.artistName,
        getReleaseDate: (album) => album.attributes.releaseDate,
        requireReleaseDateMatch: true,
    });
}

export async function searchAppleMusic(
    artistName: string,
    name: string,
    type: ResourceType,
    client: AppleMusicClient = createAppleMusicClient(),
): Promise<AppleMusicSearchResponse> {
    await client.init();

    // The catalog search for "@ Love In The Dark" has returned ten unrelated
    // songs even though the track exists. Until search finds it, report no match
    // rather than relaxing the artist check; this is not a blanket ban on "@".
    return client.Search.search({ term: `${artistName} ${name}`, types: [type], limit: 10 });
}

export function extractAppleMusicSongs(
    searchResponse: AppleMusicSearchResponse,
): AppleMusicSongResult[] {
    const songGroup: AppleMusicSearchResultContainer | undefined = searchResponse.results?.songs;

    return songGroup?.data ?? [];
}

export function findMatchingAppleMusicSong(
    results: AppleMusicSongResult[],
    requestedTrackName: string,
    requestedArtistName: string,
    spotifyReleaseDate?: string,
): AppleMusicSongResult | undefined {
    return findMatchingTrack({
        tracks: results, requestedTrackName, requestedArtistName, requestedReleaseDate: spotifyReleaseDate,
        getTrackName: (song) => song.attributes.name,
        getArtistNames: (song) => [song.attributes.artistName],
        getReleaseDate: (song) => song.attributes.releaseDate,
    });
}

const AppleMusicFinder = async (
    name: string,
    artistName: string,
    releaseDate?: string,
    client?: AppleMusicClient,
    itemType: 'album' | 'track' = 'album',
): Promise<string> => {
    logger.info('Finding Apple Music item', { name, artistName, releaseDate, itemType });
    if (itemType === 'track') {
        const response = await searchAppleMusic(artistName, name, ResourceType.Songs, client);
        const songs = extractAppleMusicSongs(response);
        const matchingSong = findMatchingAppleMusicSong(songs, name, artistName, releaseDate);
        logger.info('Apple Music song search results', {
            name, artistName, releaseDate,
            candidates: songs.map(({ id, attributes }) => ({ id, ...attributes,
                ...evaluateTrackMatch(name, artistName, attributes.name, [attributes.artistName], releaseDate, attributes.releaseDate) })),
            selection: 'artist match required; prefer exact title then release date, otherwise first artist match',
            selectedId: matchingSong?.id,
            outcome: matchingSong ? (matchingSong.attributes.url ? 'matched (title may be a fallback)' : 'selected candidate has no URL') : songs.length ? 'no matching artist' : 'no results',
        });
        const url = matchingSong?.attributes.url;

        if (!url) {
            throw new Error('Song not found on Apple Music');
        }

        return url;
    }
    const response = await searchAppleMusic(artistName, name, ResourceType.Albums, client);
    const albums = extractAppleMusicAlbums(response);
    const matchingAlbum = findMatchingAppleMusicAlbum(albums, name, artistName, releaseDate);
    const textMatches = (first: string, second: string): boolean => {
        const a = normalizeText(first);
        const b = normalizeText(second);
        return Boolean(a && b && (a.includes(b) || b.includes(a)));
    };
    logger.info('Apple Music album search results', {
        name, artistName, releaseDate,
        selection: releaseDate ? 'prefer title, artist and release date match; allow a strong edition variant with a different date' : 'match title and artist; release date unavailable',
        candidates: albums.map((album) => ({
            id: album.id,
            name: album.attributes.name,
            artistName: album.attributes.artistName,
            releaseDate: album.attributes.releaseDate,
            url: album.attributes.url,
            titleMatches: Boolean(album.attributes.name && textMatches(album.attributes.name, name)),
            artistMatches: Boolean(album.attributes.artistName && (!normalizeText(artistName) || textMatches(album.attributes.artistName, artistName))),
            releaseDateMatches: releaseDate ? Boolean(album.attributes.releaseDate && releaseDatesMatch(releaseDate, album.attributes.releaseDate)) : null,
            variant: evaluateAlbumVariant(name, album.attributes.name ?? '', artistName, album.attributes.artistName,
                releaseDate ? Boolean(album.attributes.releaseDate && releaseDatesMatch(releaseDate, album.attributes.releaseDate)) : undefined,
                Boolean(album.attributes.releaseDate)),
        })),
        selectedId: matchingAlbum?.id,
        outcome: !matchingAlbum ? (albums.length ? 'no matching candidate' : 'no results') : !matchingAlbum.attributes.url ? 'selected candidate has no URL' : 'matched',
    });
    const url = matchingAlbum?.attributes.url;

    if (!url) {
        throw new Error('Album not found on Apple Music');
    }

    return url;
};

export { AppleMusicFinder };
