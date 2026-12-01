import type { APIGatewayProxyResult } from 'aws-lambda';

import type { ApiEvent } from '#http/auth';
import { handleDeleteSegmentRequest } from '#controllers/segment.controller';
import { resolveAuthenticatedUser } from '#http/auth';
import { mapErrorToResponse } from '#http/error-mapping';
import { logRequestSummary } from '#http/request-logging';

export const handler = async (event: ApiEvent): Promise<APIGatewayProxyResult> => {
    const startedAtMs = Date.now();
    let response: APIGatewayProxyResult;
    try {
        response = await handleDeleteSegmentRequest(event, resolveAuthenticatedUser(event));
    } catch (err) {
        response = mapErrorToResponse(err);
    }
    logRequestSummary(event, response, startedAtMs);
    return response;
};
