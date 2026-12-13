import { normalizeText } from './albumMatching';
import { releaseDatesMatch } from './releaseDate';

export interface TrackMatcherOptions<T> {
    tracks: T[];
    requestedTrackName: string;
    requestedArtistName: string;
    requestedReleaseDate?: string;
    getTrackName: (track: T) => string | undefined;
    getArtistNames: (track: T) => Array<string | undefined>;
    getReleaseDate?: (track: T) => string | undefined;
}

/** Evaluate a candidate without treating symbol-only artist names as empty matches. */
export function evaluateTrackMatch(
    requestedTrackName: string,
    requestedArtistName: string,
    candidateTrackName: string | undefined,
    candidateArtistNames: Array<string | undefined>,
    requestedReleaseDate?: string,
    candidateReleaseDate?: string,
): { titleMatches: boolean; artistMatches: boolean; releaseDateMatches: boolean | undefined } {
    const requestedArtist = requestedArtistName.normalize('NFC').trim().toLowerCase();
    const normalizedArtist = normalizeText(requestedArtist);
    const artistMatches = Boolean(requestedArtist && candidateArtistNames.some((name) => {
        const candidate = name?.normalize('NFC').trim().toLowerCase();
        if (!candidate) return false;
        return normalizedArtist ? normalizeText(candidate) === normalizedArtist : candidate === requestedArtist;
    }));
    const requestedTitle = normalizeText(requestedTrackName);
    const candidateTitle = normalizeText(candidateTrackName ?? '');
    return {
        titleMatches: Boolean(requestedTitle && candidateTitle && requestedTitle === candidateTitle),
        artistMatches,
        releaseDateMatches: requestedReleaseDate ? Boolean(candidateReleaseDate && releaseDatesMatch(requestedReleaseDate, candidateReleaseDate)) : undefined,
    };
}

/** Require a credited artist match, prefer exact title then matching release date, and preserve result order for ties. */
export function findMatchingTrack<T>(options: TrackMatcherOptions<T>): T | undefined {
    let best: T | undefined;
    let bestScore = -1;
    for (const track of options.tracks) {
        const match = evaluateTrackMatch(options.requestedTrackName, options.requestedArtistName,
            options.getTrackName(track), options.getArtistNames(track), options.requestedReleaseDate, options.getReleaseDate?.(track));
        if (!match.artistMatches) continue;
        const score = (match.titleMatches ? 2 : 0) + (match.releaseDateMatches ? 1 : 0);
        if (score > bestScore) {
            best = track;
            bestScore = score;
        }
    }
    return best;
}
