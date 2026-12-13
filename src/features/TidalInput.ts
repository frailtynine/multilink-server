import { getLogger } from '../logging/logger';
import { InputItemDetails } from '../types/inputItem';
import { getTidalAccessToken } from './Tidal';

const logger = getLogger('tidal');

export function parseTidalUrl(url: string): { itemType: 'album' | 'track'; id: string } {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !['tidal.com', 'www.tidal.com', 'listen.tidal.com'].includes(parsed.hostname)) {
        throw new Error('Invalid Tidal URL');
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts[0] === 'browse') parts.shift();
    const [itemType, first, second] = parts;
    if (itemType !== 'album' && itemType !== 'track') {
        throw new Error('Invalid Tidal URL');
    }
    let id: string | undefined;
    if (parts.length === 2) {
        id = first;
    } else if (parts.length === 3 && second === 'u') {
        id = first;
    } else if (parts.length === 3 && itemType === 'album' && first && !/^\d+$/.test(first)) {
        // Slugs are decorative; only the numeric ID is sent to Tidal's API.
        id = second;
    }
    if (!id || !/^\d+$/.test(id)) throw new Error('Invalid Tidal URL');
    return { itemType, id };
}

interface ResourceIdentifier { id: string; type: string }
interface TidalInputResource {
    id: string;
    type: string;
    attributes?: {
        title?: string;
        name?: string;
        releaseDate?: string;
        files?: Array<{ href?: string }>;
    };
    relationships?: {
        artists?: { data?: ResourceIdentifier[] };
        albums?: { data?: ResourceIdentifier[] };
        coverArt?: { data?: ResourceIdentifier[] };
    };
}
interface TidalInputResponse { data?: TidalInputResource; included?: TidalInputResource[] }

function relatedResources(resource: TidalInputResource, relationship: 'artists' | 'albums' | 'coverArt', included: TidalInputResource[]): TidalInputResource[] {
    return (resource.relationships?.[relationship]?.data ?? [])
        .map(({ id, type }) => included.find((item) => item.id === id && item.type === type))
        .filter((item): item is TidalInputResource => item !== undefined);
}

export async function getTidalInputDetails(url: string): Promise<{ itemDetails: InputItemDetails; tidalUrl: string }> {
    const { itemType, id } = parseTidalUrl(url);
    logger.info('Looking up Tidal input', { itemType, id, countryCode: 'US' });
    const token = await getTidalAccessToken();
    const endpoint = new URL(`https://openapi.tidal.com/v2/${itemType}s/${id}`);
    endpoint.searchParams.set('countryCode', 'US');
    endpoint.searchParams.set('include', itemType === 'album' ? 'artists,coverArt' : 'artists,albums,albums.coverArt');
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' } });
    if (!response.ok) throw new Error(`Tidal ${itemType} lookup failed (${response.status})`);
    const payload = await response.json() as TidalInputResponse;
    const resource = payload.data;
    if (!resource || resource.id !== id || resource.type !== `${itemType}s`) throw new Error(`Tidal ${itemType} lookup returned no matching resource`);
    const included = payload.included ?? [];
    const artists = relatedResources(resource, 'artists', included)
        .map((artist) => artist.attributes?.name?.trim()).filter((name): name is string => Boolean(name));
    const title = resource.attributes?.title?.trim();
    if (!title || !artists[0]) throw new Error(`Tidal ${itemType} is missing title or artist`);
    const album = itemType === 'album' ? resource : relatedResources(resource, 'albums', included)[0];
    const artwork = album ? relatedResources(album, 'coverArt', included)[0] : undefined;
    return {
        itemDetails: {
            albumName: title,
            artistName: artists.join(', '),
            primaryArtistName: artists[0],
            imageUrl: artwork?.attributes?.files?.find((file) => file.href)?.href ?? '',
            releaseDate: resource.attributes?.releaseDate ?? album?.attributes?.releaseDate,
            itemType,
        },
        tidalUrl: `https://tidal.com/browse/${itemType}/${id}`,
    };
}
