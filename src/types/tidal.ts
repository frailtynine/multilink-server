export interface TidalTrackRelationship {
    id: string;
    type: string;
}

export interface TidalTrack {
    id: string;
    type: string;
    relationships?: {
        artists?: { data?: TidalTrackRelationship[] };
    };
    artistNames?: string[];
    attributes?: {
        title?: string;
        releaseDate?: string;
        externalLinks?: TidalAlbumExternalLink[];
    };
}

export interface TidalSearchResponse {
    data?: TidalSearchResult | TidalSearchResult[];
    included?: TidalIncludedResource[];
}

export interface TidalSearchResult {
    relationships?: {
        albums?: {
            data?: TidalAlbumRelationship[];
        };
        tracks?: {
            data?: TidalTrackRelationship[];
        };
    };
}

export type TidalIncludedResource = TidalAlbum | TidalArtist | TidalTrack;

export interface TidalAlbumRelationship {
    id: string;
    type: string;
}

export interface TidalAlbum {
    id: string;
    type: string;
    relationships?: {
        artists?: {
            data?: TidalAlbumRelationship[];
        };
    };
    attributes?: {
        title?: string;
        releaseDate?: string;
        externalLinks?: TidalAlbumExternalLink[];
    };
    artistNames?: string[];
}

export interface TidalArtist {
    id: string;
    type: string;
    attributes?: {
        name?: string;
    };
}

export interface TidalAlbumExternalLink {
    href: string;
    meta?: {
        type?: string;
    };
}
