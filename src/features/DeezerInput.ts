import { getLogger } from '../logging/logger';
import { InputItemDetails } from '../types/inputItem';

const logger = getLogger('deezer');

export function parseDeezerUrl(url: string): { itemType: 'album' | 'track'; id: string } {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !['deezer.com', 'www.deezer.com'].includes(parsed.hostname)) {
        throw new Error('Invalid Deezer URL');
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (/^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0] ?? '')) parts.shift();
    const [itemType, id] = parts;
    if (parts.length !== 2 || (itemType !== 'album' && itemType !== 'track') || !/^\d+$/.test(id ?? '')) {
        throw new Error('Invalid Deezer URL');
    }
    return { itemType, id };
}

interface DeezerInputResource {
    title?: string;
    link?: string;
    release_date?: string;
    artist?: { name?: string };
    contributors?: Array<{ name?: string; role?: string }>;
    cover_xl?: string;
    cover_big?: string;
    cover?: string;
    album?: { cover_xl?: string; cover_big?: string; cover?: string; release_date?: string };
    error?: { message?: string };
}

export async function getDeezerInputDetails(url: string): Promise<{ itemDetails: InputItemDetails; deezerUrl: string }> {
    const { itemType, id } = parseDeezerUrl(url);
    logger.info('Looking up Deezer input', { itemType, id });
    const response = await fetch(`https://api.deezer.com/${itemType}/${id}`);
    if (!response.ok) throw new Error(`Deezer ${itemType} lookup failed (${response.status})`);
    const resource = await response.json() as DeezerInputResource;
    if (resource.error) throw new Error(`Deezer ${itemType} lookup failed: ${resource.error.message ?? 'unknown error'}`);
    const primaryArtistName = resource.artist?.name?.trim();
    if (!resource.title?.trim() || !primaryArtistName) throw new Error(`Deezer ${itemType} is missing title or artist`);
    const artists = resource.contributors
        ?.filter((artist) => !artist.role || ['main', 'featured'].includes(artist.role.toLowerCase()))
        .map((artist) => artist.name?.trim()).filter((name): name is string => Boolean(name));
    const cover = itemType === 'album' ? resource : resource.album;
    return {
        itemDetails: {
            albumName: resource.title,
            artistName: artists?.length ? artists.join(', ') : primaryArtistName,
            primaryArtistName,
            imageUrl: cover?.cover_xl ?? cover?.cover_big ?? cover?.cover ?? '',
            releaseDate: resource.release_date ?? resource.album?.release_date,
            itemType,
        },
        deezerUrl: `https://www.deezer.com/${itemType}/${id}`,
    };
}
