import { releaseDatesMatch } from './releaseDate';

/** Supplies candidates and service-specific accessors to the shared album matcher. */
export interface AlbumMatcherOptions<T> {
    /** Candidates in search-result order. */
    albums: T[];
    /** Title to match against candidate titles. */
    requestedAlbumName: string;
    /** Artist to compare when an artist accessor is provided. */
    requestedArtistName?: string;
    /** Source release date, which may have day, month, or year precision. */
    requestedReleaseDate?: string;
    /** Reads a candidate's title; candidates without a title cannot match. */
    getAlbumName: (album: T) => string | undefined;
    /** Reads a candidate's artist; omit to skip artist checks for strict matches. */
    getArtistName?: (album: T) => string | undefined;
    /** Reads a candidate's release date; omit when the service does not provide one. */
    getReleaseDate?: (album: T) => string | undefined;
    /** Overrides the default date comparison, for example when only a year is available. */
    matchesReleaseDate?: (requestedReleaseDate: string, albumReleaseDate: string) => boolean;
    /** Reject strict text matches with nonmatching dates; labeled edition variants can still qualify. */
    requireReleaseDateMatch?: boolean;
}

/**
 * Normalizes text for case-insensitive comparison while preserving Unicode letters,
 * marks, and numbers. Punctuation becomes spaces and whitespace is collapsed.
 */
export function normalizeText(value: string): string {
    return value
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Checks whether either nonempty normalized string contains the other. */
function containsEitherWay(first: string, second: string): boolean {
    if (!first || !second) {
        return false;
    }

    return first.includes(second) || second.includes(first);
}

/**
 * Evaluates a conservative title-variant fallback and returns diagnostic details.
 * Edition labels are removed before comparing titles. The shorter title must be
 * a whole-word phrase of at least three words and 12 characters in the longer
 * title, and the normalized artist names must be nonempty and identical.
 *
 * @param dateMatches Whether dates match, or undefined when no date constraint exists.
 * @param hasCandidateDate Whether the candidate has a date, even if it does not match.
 * @returns Eligibility, the supplied date result, the shorter-to-longer title length
 * ratio (or zero when the phrase does not qualify), and whether an edition label exists.
 * A date mismatch is eligible only for a labeled edition with a candidate date.
 */
export function evaluateAlbumVariant(
    requestedName: string,
    candidateName: string,
    requestedArtist: string | undefined,
    candidateArtist: string | undefined,
    dateMatches: boolean | undefined,
    hasCandidateDate: boolean,
): { eligible: boolean; dateMatches: boolean | undefined; titleScore: number; edition: boolean } {
    const editionPattern = /\b(?:deluxe|expanded|remastered|anniversary)(?:\s+edition)?\b/g;
    const requested = normalizeText(requestedName);
    const candidate = normalizeText(candidateName);
    const requestedEdition = editionPattern.test(requested);
    // Global regular expressions retain lastIndex between test calls.
    editionPattern.lastIndex = 0;
    const edition = requestedEdition || editionPattern.test(candidate);
    editionPattern.lastIndex = 0;
    const cleanRequested = requested.replace(editionPattern, ' ').replace(/\s+/g, ' ').trim();
    const cleanCandidate = candidate.replace(editionPattern, ' ').replace(/\s+/g, ' ').trim();
    const shorter = cleanRequested.length <= cleanCandidate.length ? cleanRequested : cleanCandidate;
    const longer = cleanRequested.length <= cleanCandidate.length ? cleanCandidate : cleanRequested;
    // Padding enforces word boundaries instead of matching inside a word.
    const substantialPhrase = shorter.length >= 12 && shorter.split(' ').length >= 3
        && (` ${longer} `).includes(` ${shorter} `);
    const artist = normalizeText(requestedArtist ?? '');
    const artistMatches = Boolean(artist && artist === normalizeText(candidateArtist ?? ''));
    return {
        eligible: artistMatches && substantialPhrase && (dateMatches === undefined || dateMatches || (edition && hasCandidateDate)),
        dateMatches,
        titleScore: substantialPhrase ? shorter.length / longer.length : 0,
        edition,
    };
}

/**
 * Selects an album using strict normalized title/artist containment first, then
 * a conservative variant fallback. When dates are available, a matching date is
 * preferred; the default comparison accepts full dates within seven days and
 * compares partial source dates by prefix.
 *
 * Strict matches preserve search order. Variants rank by date match, then title
 * score; equally ranked variants are rejected as ambiguous. If strict date matching
 * is disabled, an otherwise strict text match can be used without a matching date.
 * Labeled variants may qualify despite a different date even when it is required.
 * Without a date constraint, strict text matches take precedence over variants.
 *
 * @returns The selected candidate, or undefined when none qualifies or the best
 * variant is tied. Variant matching requires both requested and candidate artists.
 */
export function findMatchingAlbum<T>(options: AlbumMatcherOptions<T>): T | undefined {
    const {
        albums,
        requestedAlbumName,
        requestedArtistName,
        requestedReleaseDate,
        getAlbumName,
        getArtistName,
        getReleaseDate,
        matchesReleaseDate = releaseDatesMatch,
        requireReleaseDateMatch = false,
    } = options;

    const normalizedRequestedAlbumName = normalizeText(requestedAlbumName);
    const normalizedRequestedArtistName = requestedArtistName
        ? normalizeText(requestedArtistName)
        : undefined;

    // Strict matching accepts containment in either direction for titles and artists.
    const textMatches = albums.filter((album) => {
        const albumName = getAlbumName(album);

        if (!albumName) {
            return false;
        }

        const normalizedAlbumName = normalizeText(albumName);
        const albumMatches = containsEitherWay(normalizedAlbumName, normalizedRequestedAlbumName);

        if (!albumMatches) {
            return false;
        }

        if (!getArtistName) {
            return true;
        }

        const artistName = getArtistName(album);

        if (!artistName) {
            return false;
        }

        if (!normalizedRequestedArtistName) {
            return true;
        }

        const normalizedArtistName = normalizeText(artistName);
        const artistMatches = containsEitherWay(normalizedArtistName, normalizedRequestedArtistName);

        return artistMatches;
    });

    // A date constraint exists only when the source date and candidate accessor exist.
    const hasDateConstraint = Boolean(requestedReleaseDate && getReleaseDate);
    const dateMatches = (album: T): boolean => {
        const date = getReleaseDate?.(album);
        return Boolean(requestedReleaseDate && date && matchesReleaseDate(requestedReleaseDate, date));
    };
    const strictMatch = hasDateConstraint ? textMatches.find(dateMatches) : textMatches[0];
    if (strictMatch) return strictMatch;

    // Try variants only after no strict match satisfies the available date constraint.
    const variants = albums.map((album) => {
        const candidateDate = getReleaseDate?.(album);
        return {
            album,
            ...evaluateAlbumVariant(requestedAlbumName, getAlbumName(album) ?? '', requestedArtistName,
                getArtistName?.(album), hasDateConstraint ? dateMatches(album) : undefined, Boolean(candidateDate)),
        };
    }).filter((candidate) => candidate.eligible);
    variants.sort((a, b) => Number(Boolean(b.dateMatches)) - Number(Boolean(a.dateMatches)) || b.titleScore - a.titleScore);

    // A strict text match with no matching date remains preferable to a date-mismatched
    // variant when callers have not required a release date match.
    if (!requireReleaseDateMatch && textMatches.length && !variants[0]?.dateMatches) return textMatches[0];
    // Do not guess when the two best variants have the same rank.
    if (variants.length > 1 && variants[0].dateMatches === variants[1].dateMatches && variants[0].titleScore === variants[1].titleScore) return undefined;
    return variants[0]?.album;
}
