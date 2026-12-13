import { evaluateAlbumVariant, normalizeText } from './albumMatching';

/** Describe the same title, artist and variant checks used by the album matcher. */
export function describeAlbumMatch(
    requestedName: string,
    requestedArtist: string,
    candidateName: string | undefined,
    candidateArtist: string | undefined,
    dateMatches: boolean | undefined,
    hasCandidateDate: boolean,
) {
    const containsEitherWay = (first: string, second: string): boolean => {
        const a = normalizeText(first);
        const b = normalizeText(second);
        return Boolean(a && b && (a.includes(b) || b.includes(a)));
    };
    return {
        titleMatches: Boolean(candidateName && containsEitherWay(requestedName, candidateName)),
        artistMatches: Boolean(candidateArtist && (!normalizeText(requestedArtist) || containsEitherWay(requestedArtist, candidateArtist))),
        releaseDateMatches: dateMatches ?? null,
        variant: evaluateAlbumVariant(requestedName, candidateName ?? '', requestedArtist, candidateArtist, dateMatches, hasCandidateDate),
    };
}
