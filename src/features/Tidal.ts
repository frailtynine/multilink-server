import { releaseDatesMatch } from '../utils/releaseDate';
import { findMatchingAlbum } from '../utils/albumMatching';
import { describeAlbumMatch } from '../utils/albumMatchLogging';
import { getLogger } from '../logging/logger';
import { evaluateTrackMatch, findMatchingTrack } from '../utils/trackMatching';
import {
    TidalAlbum,
    TidalArtist,
    TidalIncludedResource,
    TidalSearchResponse,
    TidalTrack,
    TidalTrackRelationship,
} from '../types/tidal';

const logger = getLogger('tidal');

interface TidalAlbumCandidate {
    album: TidalAlbum;
    albumName: string;
    artistNames: string[];
    releaseDate?: string;
    url?: string;
}

function getTidalCredentials(): { clientId: string; clientSecret: string } {
    const clientId = process.env.TIDAL_CLIENT_ID;
    const clientSecret = process.env.TIDAL_CLIENT_SECRET;

    if (!clientId) {
        throw new Error('TIDAL_CLIENT_ID is not set in environment variables');
    }

    if (!clientSecret) {
        throw new Error('TIDAL_CLIENT_SECRET is not set in environment variables');
    }

    return { clientId, clientSecret };
}

export async function getTidalAccessToken(): Promise<string> {
    const { clientId, clientSecret } = getTidalCredentials();
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const response = await fetch('https://auth.tidal.com/v1/oauth2/token', {
        method: 'POST',
        headers: {
            Authorization: `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            grant_type: 'client_credentials',
        }),
    });

    if (!response.ok) {
        logger.warn('Tidal authentication failed', { status: response.status });
        throw new Error(`Tidal auth failed: ${response.status}`);
    }

    const payload = await response.json() as { access_token?: string };

    if (!payload.access_token) {
        throw new Error('Tidal auth response did not include an access token');
    }

    return payload.access_token;
}

function isAlbum(result: TidalIncludedResource): result is TidalAlbum {
    return result.type === 'albums';
}

function isArtist(result: TidalIncludedResource): result is TidalArtist {
    return result.type === 'artists';
}

export function getTidalAlbumUrl(album: TidalAlbum): string | undefined {
    const externalLinks = album.attributes?.externalLinks ?? [];
    const tidalSharingLink = externalLinks.find((link) => link.meta?.type === 'TIDAL_SHARING');

    return tidalSharingLink?.href ?? externalLinks[0]?.href;
}

function mapTidalCandidates(searchResponse: TidalSearchResponse): TidalAlbumCandidate[] {
    const searchResult = Array.isArray(searchResponse.data) ? searchResponse.data[0] : searchResponse.data;
    if (Array.isArray(searchResponse.data) && !searchResult) return [];
    const includedResources = searchResponse.included ?? [];
    const includedAlbums = includedResources.filter(isAlbum);
    const artistsById = new Map(
        includedResources
            .filter(isArtist)
            .map((artist) => [artist.id, artist.attributes?.name]),
    );
    const fallbackArtistNames = Array.from(artistsById.values()).filter(
        (artistName): artistName is string => Boolean(artistName),
    );

    const orderedAlbumIds = (searchResult?.relationships?.albums?.data ?? [])
        .filter((relationship) => relationship.type === 'albums')
        .map((relationship) => relationship.id);
    const albumsToMap = orderedAlbumIds.length > 0
        ? orderedAlbumIds
            .map((albumId) => includedAlbums.find((album) => album.id === albumId))
            .filter((album): album is TidalAlbum => album !== undefined)
        : includedAlbums;

    return albumsToMap.map((album) => {
        const relatedArtistIds = album.relationships?.artists?.data
            ?.filter((relationship) => relationship.type === 'artists')
            .map((relationship) => relationship.id) ?? [];
        const relationshipArtistNames = relatedArtistIds
            .map((artistId) => artistsById.get(artistId))
            .filter((artistName): artistName is string => Boolean(artistName));
        const artistNames = relationshipArtistNames.length > 0
            ? relationshipArtistNames
            : fallbackArtistNames;

        return {
            album: {
                ...album,
                artistNames,
            },
            albumName: album.attributes?.title ?? '',
            artistNames,
            releaseDate: album.attributes?.releaseDate,
            url: getTidalAlbumUrl(album),
        };
    });
}

export function extractTidalAlbums(searchResponse: TidalSearchResponse): TidalAlbum[] {
    return mapTidalCandidates(searchResponse).map((candidate) => candidate.album);
}

export function findMatchingTidalAlbum(
    albums: TidalAlbum[],
    requestedAlbumName: string,
    requestedArtistName: string,
    spotifyReleaseDate?: string,
): TidalAlbum | undefined {
    const matchingAlbum = findMatchingAlbum({
        albums,
        requestedAlbumName,
        requestedArtistName,
        requestedReleaseDate: spotifyReleaseDate,
        getAlbumName: (album) => album.attributes?.title,
        getArtistName: (album) => album.artistNames?.join(', '),
        getReleaseDate: (album) => album.attributes?.releaseDate,
        matchesReleaseDate: releaseDatesMatch,
        requireReleaseDateMatch: true,
    });

    return matchingAlbum;
}

async function searchTidalCandidates(
    accessToken: string,
    albumName: string,
    artistName: string,
): Promise<TidalAlbumCandidate[]> {
    const query = `${artistName} ${albumName}`;
    const searchUrl = new URL('https://openapi.tidal.com/v2/searchResults');

    searchUrl.searchParams.set('filter[query]', query);
    searchUrl.searchParams.set('include', 'albums,artists');
    searchUrl.searchParams.set('countryCode', 'US');
    searchUrl.searchParams.set('explicitFilter', 'INCLUDE');

    logger.info('Searching Tidal catalog', { term: query, include: 'albums,artists', countryCode: 'US', explicitFilter: 'INCLUDE' });

    const response = await fetch(searchUrl, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/vnd.api+json',
        },
    });

    if (!response.ok) {
        const body = await response.text();
        logger.warn('Tidal catalog search failed', { type: 'albums', status: response.status, body: body.slice(0, 2000) });
        throw new Error(`Tidal search failed: ${response.status}`);
    }

    const payload = await response.json() as TidalSearchResponse;

    return mapTidalCandidates(payload);
}

function isTrackRelationship(relationship: TidalTrackRelationship): boolean {
    return relationship.type === 'tracks';
}

function isTrack(result: TidalIncludedResource): result is TidalTrack {
    return result.type === 'tracks';
}

export function extractTidalTracks(searchResponse: TidalSearchResponse): TidalTrack[] {
    const searchResult = Array.isArray(searchResponse.data) ? searchResponse.data[0] : searchResponse.data;
    if (Array.isArray(searchResponse.data) && !searchResult) return [];
    const relatedTrackIds = searchResult?.relationships?.tracks?.data
        ?.filter(isTrackRelationship)
        .map(({ id }) => id) ?? [];

    const included = searchResponse.included ?? [];
    const artistsById = new Map(included.filter(isArtist).map((artist) => [artist.id, artist.attributes?.name]));
    const includedTracks: TidalTrack[] = included.filter(isTrack).map((track) => ({
        ...track,
        artistNames: (track.relationships?.artists?.data ?? [])
            .filter((artist) => artist.type === 'artists')
            .map((artist) => artistsById.get(artist.id))
            .filter((name): name is string => Boolean(name)),
    }));

    if (relatedTrackIds.length === 0) {
        return includedTracks;
    }

    const tracksById = new Map(includedTracks.map((track) => [track.id, track]));

    return relatedTrackIds
        .map((trackId) => tracksById.get(trackId))
        .filter((track): track is TidalTrack => track !== undefined);
}

export function findMatchingTidalTrack(
    tracks: TidalTrack[],
    requestedTrackName: string,
    requestedArtistName: string,
): TidalTrack | undefined {
    return findMatchingTrack({
        tracks, requestedTrackName, requestedArtistName,
        getTrackName: (track) => track.attributes?.title,
        getArtistNames: (track) => track.artistNames ?? [],
    });
}

export function getTidalTrackUrl(track: TidalTrack): string | undefined {
    const externalLinks = track.attributes?.externalLinks ?? [];
    const tidalSharingLink = externalLinks.find((link) => link.meta?.type === 'TIDAL_SHARING');

    return tidalSharingLink?.href ?? externalLinks[0]?.href;
}

async function searchTidalTracks(
    accessToken: string,
    trackName: string,
    artistName: string,
): Promise<TidalTrack[]> {
    const query = `${artistName} ${trackName}`;
    const searchUrl = new URL('https://openapi.tidal.com/v2/searchResults');

    searchUrl.searchParams.set('filter[query]', query);
    searchUrl.searchParams.set('include', 'tracks,tracks.artists');
    searchUrl.searchParams.set('countryCode', 'US');
    searchUrl.searchParams.set('explicitFilter', 'INCLUDE');

    logger.info('Searching Tidal catalog', { term: query, include: 'tracks,tracks.artists', countryCode: 'US', explicitFilter: 'INCLUDE' });

    const response = await fetch(searchUrl, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/vnd.api+json',
        },
    });

    if (!response.ok) {
        const body = await response.text();
        logger.warn('Tidal catalog search failed', { type: 'tracks', status: response.status, body: body.slice(0, 2000) });
        throw new Error(`Tidal search failed: ${response.status}`);
    }

    const payload = await response.json() as TidalSearchResponse;

    return extractTidalTracks(payload);
}

async function getTidalUrl(
    albumName: string,
    artistName: string,
    spotifyReleaseDate?: string,
    itemType: 'album' | 'track' = 'album',
): Promise<string> {
    logger.info('Finding Tidal item', { name: albumName, artistName, releaseDate: spotifyReleaseDate, itemType });
    const accessToken = await getTidalAccessToken();

    if (itemType === 'track') {
        const tracks = await searchTidalTracks(accessToken, albumName, artistName);
        const matchingTrack = findMatchingTidalTrack(tracks, albumName, artistName);
        const trackUrl = matchingTrack ? getTidalTrackUrl(matchingTrack) : undefined;

        logger.info('Tidal track search results', {
            name: albumName, artistName,
            selection: 'artist match required; prefer exact title, otherwise first artist match',
            candidates: tracks.map((track) => ({ id: track.id, name: track.attributes?.title, releaseDate: track.attributes?.releaseDate,
                artistNames: track.artistNames, url: getTidalTrackUrl(track),
                ...evaluateTrackMatch(albumName, artistName, track.attributes?.title, track.artistNames ?? []) })),
            selectedId: matchingTrack?.id,
            outcome: !matchingTrack ? (tracks.length ? 'no matching artist' : 'no results') : trackUrl ? 'matched (title may be a fallback)' : 'selected candidate has no URL',
        });

        if (!trackUrl) {
            throw new Error('Track not found on Tidal');
        }

        return trackUrl;
    }

    const candidates = await searchTidalCandidates(accessToken, albumName, artistName);
    const matchingCandidate = findMatchingAlbum({
        albums: candidates,
        requestedAlbumName: albumName,
        requestedArtistName: artistName,
        requestedReleaseDate: spotifyReleaseDate,
        getAlbumName: (candidate) => candidate.albumName,
        getArtistName: (candidate) => candidate.artistNames.join(', '),
        getReleaseDate: (candidate) => candidate.releaseDate,
        matchesReleaseDate: releaseDatesMatch,
        requireReleaseDateMatch: true,
    });
    const tidalUrl = matchingCandidate?.url;

    logger.info('Tidal album search results', {
        name: albumName, artistName, releaseDate: spotifyReleaseDate,
        selection: 'prefer title, artist and release date match; allow a strong edition variant with a different date',
        candidates: candidates.map((candidate) => ({
            id: candidate.album.id, name: candidate.albumName, artistName: candidate.artistNames.join(', '),
            releaseDate: candidate.releaseDate, url: candidate.url,
            ...describeAlbumMatch(albumName, artistName, candidate.albumName, candidate.artistNames.join(', '),
                spotifyReleaseDate ? Boolean(candidate.releaseDate && releaseDatesMatch(spotifyReleaseDate, candidate.releaseDate)) : undefined,
                Boolean(candidate.releaseDate)),
        })),
        selectedId: matchingCandidate?.album.id,
        outcome: !matchingCandidate ? (candidates.length ? 'no matching candidate or ambiguous variants' : 'no results') : tidalUrl ? 'matched' : 'selected candidate has no URL',
    });

    if (!tidalUrl) {
        throw new Error('Album not found on Tidal');
    }

    return tidalUrl;
}

export default getTidalUrl;
