import { getLogger } from '../logging/logger';
import { GetLinksResponse } from '../types/api';
import { AppleMusicFinder } from './AppleMusic/AppleMusic';
import { composeBandcampSearchUrl } from './Bandcamp';
import getDeezerData from './Deezer';
import { ResolvedInput } from './InputResolver';
import { findSpotifyAlbumUrl, findSpotifyTrackUrl } from './Spotify';
import getTidalUrl from './Tidal';

const logger = getLogger('link-finder');

interface LinkFinders {
    spotifyAlbum: typeof findSpotifyAlbumUrl;
    spotifyTrack: typeof findSpotifyTrackUrl;
    bandcamp: typeof composeBandcampSearchUrl;
    appleMusic: typeof AppleMusicFinder;
    deezer: typeof getDeezerData;
    tidal: typeof getTidalUrl;
}

const defaultFinders: LinkFinders = {
    spotifyAlbum: findSpotifyAlbumUrl,
    spotifyTrack: findSpotifyTrackUrl,
    bandcamp: composeBandcampSearchUrl,
    appleMusic: AppleMusicFinder,
    deezer: getDeezerData,
    tidal: getTidalUrl,
};

/** Finds missing links independently so one failed provider does not block the rest. */
export async function findLinks(input: ResolvedInput, finders: LinkFinders = defaultFinders): Promise<GetLinksResponse> {
    const { itemDetails: item, source } = input;
    const { albumName: name, primaryArtistName: artist, releaseDate, itemType } = item;
    const lookup = async (service: string, operation: () => Promise<string>): Promise<string | undefined> => {
        try {
            return await operation();
        } catch (error) {
            logger.error(`Failed to fetch link from ${service}`, { error, name, artistName: artist, releaseDate, itemType, inputSource: source });
            return undefined;
        }
    };

    // Preserve the existing Spotify-input search, retaining the original URL if it fails.
    const spotifyUrl = source === 'spotify' || !input.spotifyUrl
        ? await lookup('Spotify', () => itemType === 'track'
            ? finders.spotifyTrack(name, artist)
            : finders.spotifyAlbum(name, artist, releaseDate)) ?? input.spotifyUrl
        : input.spotifyUrl;
    const bandcampUrl = input.bandcampUrl ?? finders.bandcamp(artist, name, itemType);
    const appleMusicUrl = input.appleMusicUrl ?? await lookup('Apple Music', () => finders.appleMusic(name, artist, releaseDate, undefined, itemType));
    const deezerUrl = input.deezerUrl ?? await lookup('Deezer', () => finders.deezer(name, artist, itemType));
    const tidalUrl = input.tidalUrl ?? await lookup('Tidal', () => finders.tidal(name, artist, releaseDate, itemType));
    return { spotifyUrl, bandcampUrl, appleMusicUrl, deezerUrl, tidalUrl,
        imageUrl: item.imageUrl, albumName: name, artistName: item.artistName, itemType };
}
