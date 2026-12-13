import { DeezerPublicApi } from 'deezer-public-api';
import {
    DeezerAlbum,
    DeezerClient,
    DeezerSearchResponse,
    DeezerTrack,
    DeezerTrackSearchResponse,
} from '../types/deezer';
import { findMatchingAlbum } from '../utils/albumMatching';
import { describeAlbumMatch } from '../utils/albumMatchLogging';
import { evaluateTrackMatch, findMatchingTrack } from '../utils/trackMatching';
import { getLogger } from '../logging/logger';

const logger = getLogger('deezer');

export function createDeezerClient(): DeezerClient {
    return new DeezerPublicApi();
}

export function findMatchingDeezerAlbum(
    albums: DeezerAlbum[],
    requestedAlbumName: string,
    requestedArtistName: string,
): DeezerAlbum | undefined {
    return findMatchingAlbum({
        albums,
        requestedAlbumName,
        requestedArtistName,
        getAlbumName: (album) => album.title,
        getArtistName: (album) => album.artist?.name,
    });
}

export function getDeezerAlbumUrl(album: DeezerAlbum): string {
    return album.link;
}

export async function searchDeezerAlbums(
    albumName: string,
    artistName: string,
    client: DeezerClient = createDeezerClient(),
): Promise<DeezerSearchResponse> {
    const query = client.search.builder(artistName)
        .album(albumName)
        .build();

    logger.info('Searching Deezer catalog', { query, type: 'albums' });

    try {
        return await client.search.album({ q: query });
    } catch (error) {
        logger.warn('Deezer catalog search failed', { query, type: 'albums' });
        throw error;
    }
}

export async function searchDeezerTracks(
    trackName: string,
    artistName: string,
    client: DeezerClient = createDeezerClient(),
): Promise<DeezerTrackSearchResponse> {
    logger.info('Searching Deezer catalog', { query: `${artistName} ${trackName}`, type: 'tracks' });
    const query = `${artistName} ${trackName}`;
    try {
        return await client.search.track({ q: query });
    } catch (error) {
        logger.warn('Deezer catalog search failed', { query, type: 'tracks' });
        throw error;
    }
}

export function findMatchingDeezerTrack(
    tracks: DeezerTrack[],
    requestedTrackName: string,
    requestedArtistName: string,
): DeezerTrack | undefined {
    return findMatchingTrack({
        tracks, requestedTrackName, requestedArtistName,
        getTrackName: (track) => track.title,
        getArtistNames: (track) => [track.artist?.name],
    });
}

export function getDeezerTrackUrl(track: DeezerTrack): string {
    return track.link;
}

const getDeezerData = async (
    albumName: string,
    artistName: string,
    itemType: 'album' | 'track' = 'album',
    client: DeezerClient = createDeezerClient(),
): Promise<string> => {
    logger.info('Finding Deezer item', { name: albumName, artistName, itemType });
    if (itemType === 'track') {
        const searchResults = await searchDeezerTracks(albumName, artistName, client);
        const matchingTrack = findMatchingDeezerTrack(
            searchResults.data,
            albumName,
            artistName,
        );

        logger.info('Deezer track search results', {
            name: albumName, artistName,
            selection: 'artist match required; prefer exact title, otherwise first artist match',
            candidates: searchResults.data.map((track) => ({
                id: track.id, name: track.title, artistName: track.artist?.name, releaseDate: track.release_date, url: track.link,
                ...evaluateTrackMatch(albumName, artistName, track.title, [track.artist?.name]),
            })),
            selectedId: matchingTrack?.id,
            outcome: matchingTrack ? (matchingTrack.link ? 'matched (title may be a fallback)' : 'selected candidate has no URL') : searchResults.data.length ? 'no matching artist' : 'no results',
        });

        if (!matchingTrack) {
            throw new Error('Track not found on Deezer');
        }

        return getDeezerTrackUrl(matchingTrack);
    }

    const searchResults = await searchDeezerAlbums(albumName, artistName, client);
    const matchingAlbum = findMatchingDeezerAlbum(
        searchResults.data,
        albumName,
        artistName,
    );

    logger.info('Deezer album search results', {
        name: albumName, artistName,
        selection: 'match title and artist; release date unavailable',
        candidates: searchResults.data.map((album) => ({
            id: album.id, name: album.title, artistName: album.artist?.name, url: album.link,
            ...describeAlbumMatch(albumName, artistName, album.title, album.artist?.name, undefined, false),
        })),
        selectedId: matchingAlbum?.id,
        outcome: matchingAlbum ? (matchingAlbum.link ? 'matched' : 'selected candidate has no URL') : searchResults.data.length ? 'no matching candidate or ambiguous variants' : 'no results',
    });

    if (!matchingAlbum) {
        throw new Error('Album not found on Deezer');
    }

    return getDeezerAlbumUrl(matchingAlbum);
};

export default getDeezerData;
