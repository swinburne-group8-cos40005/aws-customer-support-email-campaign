import type { APIGatewayProxyResult } from 'aws-lambda';

import type { ApiEvent, AuthenticatedState } from '#http/auth';

import {
    addSegmentCustomersSchema,
    createSegmentSchema,
    listSegmentMembersQuerySchema,
    updateSegmentSchema,
} from '#schemas/segment.schema';

import {
    addSegmentCustomers,
    createSegment,
    deleteSegment,
    listSegmentMembers,
    listSegments,
    mapSegmentRowToResponse,
    previewSegment,
    removeSegmentCustomer,
    updateSegment,
} from '#services/segment.service';

import { buildNoContentResponse, buildSuccessResponse } from '#utils/http';
import { parseJsonBody, parseQueryParameters, parseUuidPathParameter } from '#utils/validation';




/**
 * GET /v1/segments — docs/api-contract.md §2.3.
 *
 * @param _event - HTTP API v2 event; the list has no query parameters.
 * @param _state - Authenticated state; reads still require a valid token.
 *
 * @returns 200 with `{ data }` holding every segment.
 *
 * @example
 * const response = await handleListSegmentsRequest(event, state)
 * console.log(JSON.parse(response.body).data.length) // Output: 3
 */
export const handleListSegmentsRequest = async (
    _event: ApiEvent,
    _state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const result = await listSegments();

    return buildSuccessResponse(200, result);
};

/**
 * POST /v1/segments — docs/api-contract.md §2.3.
 *
 * @param event - HTTP API v2 event carrying the segment body.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 201 with the created segment.
 *
 * @throws ValidationError When name/description/rules fail their rules.
 *
 * @example
 * const response = await handleCreateSegmentRequest(event, state)
 * console.log(response.statusCode) // Output: 201
 */
export const handleCreateSegmentRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const body = parseJsonBody(event.body, createSegmentSchema);

    const row = await createSegment({
        ...body,
        userId: state.userId,
    });

    return buildSuccessResponse(201, mapSegmentRowToResponse(row));
};

/**
 * PUT /v1/segments/{id} — docs/api-contract.md §2.3. Partial update:
 * omitted fields keep their stored value.
 *
 * @param event - HTTP API v2 event with the id and the partial body.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 200 with the updated segment.
 *
 * @throws ValidationError When the id or body fails validation (empty patch included).
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const response = await handleUpdateSegmentRequest(event, state)
 * console.log(JSON.parse(response.body).name) // Output: 'Gold Customers in Hanoi'
 */
export const handleUpdateSegmentRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');
    const body = parseJsonBody(event.body, updateSegmentSchema);

    const row = await updateSegment({
        segmentId,
        ...body,
        userId: state.userId,
    });

    return buildSuccessResponse(200, mapSegmentRowToResponse(row));
};

/**
 * DELETE /v1/segments/{id} — docs/api-contract.md §2.3. A segment still
 * referenced by a campaign answers 409 instead of orphaning it.
 *
 * @param event - HTTP API v2 event with the segment id in pathParameters.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 204 with an empty body.
 *
 * @throws ValidationError When the path id is not a UUID.
 * @throws NotFoundError When the segment does not exist.
 * @throws ConflictError When a campaign still references the segment.
 *
 * @example
 * const response = await handleDeleteSegmentRequest(event, state)
 * console.log(response.statusCode, response.body) // Output: 204 ''
 */
export const handleDeleteSegmentRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');

    await deleteSegment(segmentId, state.userId);

    return buildNoContentResponse();
};

/**
 * GET /v1/segments/{id}/customers — docs/api-contract.md §2.3. Lists the
 * segment's members with the same pagination envelope as GET /customers.
 *
 * @param event - HTTP API v2 event with the id and optional search/page/limit.
 * @param _state - Authenticated state; reads still require a valid token.
 *
 * @returns 200 with `{ data, pagination }`.
 *
 * @throws ValidationError When the path id or a query parameter fails its rule.
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const response = await handleListSegmentMembersRequest(event, state)
 * console.log(JSON.parse(response.body).pagination.totalItems) // Output: 42
 */
export const handleListSegmentMembersRequest = async (
    event: ApiEvent,
    _state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');
    const query = parseQueryParameters(event.queryStringParameters, listSegmentMembersQuerySchema);

    const result = await listSegmentMembers(segmentId, query);

    return buildSuccessResponse(200, result);
};

/**
 * POST /v1/segments/{id}/customers — docs/api-contract.md §2.3. Adds
 * existing customers to a segment without requiring attribute rules.
 *
 * @param event - HTTP API v2 event with the id and `{ customerIds }`.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 200 with `{ addedCount }`; existing memberships are ignored.
 *
 * @throws ValidationError When the id or customerIds fail validation.
 * @throws NotFoundError When the segment or one of the customers does not exist.
 *
 * @example
 * const response = await handleAddSegmentCustomersRequest(event, state)
 * console.log(JSON.parse(response.body).addedCount) // Output: 2
 */
export const handleAddSegmentCustomersRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');
    const body = parseJsonBody(event.body, addSegmentCustomersSchema);

    const result = await addSegmentCustomers(segmentId, body.customerIds, state.userId);

    return buildSuccessResponse(200, result);
};

/**
 * DELETE /v1/segments/{id}/customers/{customerId} — docs/api-contract.md
 * §2.3. Removes one membership without deleting the customer.
 *
 * @param event - HTTP API v2 event with the segment and customer ids.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 204 with an empty body.
 *
 * @throws ValidationError When either path id is not a UUID.
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const response = await handleRemoveSegmentCustomerRequest(event, state)
 * console.log(response.statusCode, response.body) // Output: 204 ''
 */
export const handleRemoveSegmentCustomerRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');
    const customerId = parseUuidPathParameter(event.pathParameters?.customerId, 'customerId');

    await removeSegmentCustomer(segmentId, customerId, state.userId);

    return buildNoContentResponse();
};

/**
 * POST /v1/segments/{id}/preview — docs/api-contract.md §2.3
 * (requested by Trong Hieu for the scheduling UX). Read-only: no audit
 * row is written because nothing changes.
 *
 * @param event - HTTP API v2 event with the segment id in pathParameters.
 * @param _state - Authenticated state; reads still require a valid token.
 *
 * @returns 200 with estimatedRecipients/suppressedExcluded/netAudience.
 *
 * @throws ValidationError When the path id is not a UUID.
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const response = await handlePreviewSegmentRequest(event, state)
 * console.log(JSON.parse(response.body).netAudience) // Output: 8278
 */
export const handlePreviewSegmentRequest = async (
    event: ApiEvent,
    _state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const segmentId = parseUuidPathParameter(event.pathParameters?.id, 'id');

    const preview = await previewSegment(segmentId);

    return buildSuccessResponse(200, preview);
};
