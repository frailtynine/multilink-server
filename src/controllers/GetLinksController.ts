import { getLogger } from '../logging/logger';
import { ErrorResponse, GetLinksResponse } from '../types/api';
import { Get, Query, Res, Response, Route, SuccessResponse, Tags, TsoaResponse, Security } from 'tsoa';
import { GetLinksQueueTimeoutError, scheduleGetLinksRequest } from '../utils/getLinksQueue';
import { InvalidInputUrlError, resolveInputFromUrl } from '../features/InputResolver';
import { findLinks } from '../features/LinkFinder';

@Route('get_links')
@Tags('Get links')
export class GetLinksController {
    private readonly logger = getLogger('get-links-controller');

    @Get()
    @Security('api_token')
    @SuccessResponse('200', 'OK')
    @Response<ErrorResponse>(400, 'Bad Request')
    @Response<ErrorResponse>(429, 'Too Many Requests')
    @Response<ErrorResponse>(500, 'Internal Server Error')
    public async getAlbum(
        @Res() badRequestResponse: TsoaResponse<400, ErrorResponse>,
        @Res() tooManyRequestsResponse: TsoaResponse<429, ErrorResponse>,
        @Res() serverErrorResponse: TsoaResponse<500, ErrorResponse>,
        @Query() url?: string,
    ): Promise<GetLinksResponse | ErrorResponse> {
        if (!url) {
            return badRequestResponse(400, { message: 'Missing input URL' });
        }

        try {
            return await scheduleGetLinksRequest(async () => {
                let input: Awaited<ReturnType<typeof resolveInputFromUrl>>;
                try {
                    input = await resolveInputFromUrl(url);
                } catch (error) {
                    if (error instanceof InvalidInputUrlError) {
                        return badRequestResponse(400, { message: error.message });
                    }
                    this.logger.error('Failed to fetch item details from input URL', { error, inputUrl: url });
                    return serverErrorResponse(500, { message: 'Failed to fetch input item details' });
                }
                return findLinks(input);
            });
        } catch (error) {
            if (error instanceof GetLinksQueueTimeoutError) {
                this.logger.warn('Get links request timed out', { inputUrl: url });
                return tooManyRequestsResponse(429, { message: 'Too many requests. Please try again later.' });
            }
            this.logger.error('Failed to process get links request', { error, inputUrl: url });
            return serverErrorResponse(500, { message: 'Failed to process request' });
        }
    }
}
