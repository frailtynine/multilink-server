import { ItemType } from './api';

/** Metadata shared by input providers and cross-platform searches. */
export interface InputItemDetails {
    albumName: string;
    artistName: string;
    primaryArtistName: string;
    imageUrl: string;
    releaseDate?: string;
    itemType: ItemType;
}
