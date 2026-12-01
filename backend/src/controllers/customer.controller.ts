import type { APIGatewayProxyResult } from 'aws-lambda';

import type { ApiEvent, AuthenticatedState } from '#http/auth';

import {
    createCustomerSchema,
    listCustomersQuerySchema,
    updateCustomerSchema,
} from '#schemas/customer.schema';

import {
    createCustomer,
    deleteCustomer,
    getCustomer,
    listCustomers,
    mapCustomerRowToResponse,
    updateCustomer,
} from '#services/customer.service';

import { buildNoContentResponse, buildSuccessResponse } from '#utils/http';
import {
    parseJsonBody,
    parseQueryParameters,
    parseUuidPathParameter,
} from '#utils/validation';




/**
 * GET /v1/customers — docs/api-contract.md §2.4.
 *
 * @param event - HTTP API v2 event; optional search/page/limit query.
 * @param _state - Authenticated state; reads still require a valid token.
 *
 * @returns 200 with `{ data, pagination }`.
 *
 * @throws ValidationError When a query parameter fails its rule.
 *
 * @example
 * const response = await handleListCustomersRequest(event, state)
 * console.log(JSON.parse(response.body).pagination.totalItems) // Output: 42
 */
export const handleListCustomersRequest = async (
    event: ApiEvent,
    _state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const query = parseQueryParameters(event.queryStringParameters, listCustomersQuerySchema);

    const result = await listCustomers(query);

    return buildSuccessResponse(200, result);
};

/**
 * POST /v1/customers — docs/api-contract.md §2.4.
 *
 * @param event - HTTP API v2 event carrying the customer body.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 201 with the created customer.
 *
 * @throws ValidationError When email/attributes fail their rules.
 * @throws ConflictError When the email already exists.
 *
 * @example
 * const response = await handleCreateCustomerRequest(event, state)
 * console.log(response.statusCode) // Output: 201
 */
export const handleCreateCustomerRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const body = parseJsonBody(event.body, createCustomerSchema);

    const row = await createCustomer({
        ...body,
        userId: state.userId,
    });

    return buildSuccessResponse(201, mapCustomerRowToResponse(row));
};

/**
 * GET /v1/customers/{id} — docs/api-contract.md §2.4.
 *
 * @param event - HTTP API v2 event with the customer id in pathParameters.
 * @param _state - Authenticated state; reads still require a valid token.
 *
 * @returns 200 with the customer.
 *
 * @throws ValidationError When the path id is not a UUID.
 * @throws NotFoundError When the customer does not exist.
 *
 * @example
 * const response = await handleGetCustomerRequest(event, state)
 * console.log(JSON.parse(response.body).email) // Output: 'hang.le@example.com'
 */
export const handleGetCustomerRequest = async (
    event: ApiEvent,
    _state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const customerId = parseUuidPathParameter(event.pathParameters?.id, 'id');

    const customer = await getCustomer(customerId);

    return buildSuccessResponse(200, customer);
};

/**
 * PUT /v1/customers/{id} — docs/api-contract.md §2.4. Partial update,
 * `update` audit row.
 *
 * @param event - HTTP API v2 event with the id and the partial body.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 200 with the updated customer.
 *
 * @throws ValidationError When the id or body fails validation (empty patch included).
 * @throws NotFoundError When the customer does not exist.
 * @throws ConflictError When the new email belongs to another customer.
 *
 * @example
 * const response = await handleUpdateCustomerRequest(event, state)
 * console.log(JSON.parse(response.body).firstName) // Output: 'Hằng'
 */
export const handleUpdateCustomerRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const customerId = parseUuidPathParameter(event.pathParameters?.id, 'id');
    const body = parseJsonBody(event.body, updateCustomerSchema);

    const row = await updateCustomer({
        customerId,
        ...body,
        userId: state.userId,
    });

    return buildSuccessResponse(200, mapCustomerRowToResponse(row));
};

/**
 * DELETE /v1/customers/{id} — docs/api-contract.md §2.4.
 *
 * @param event - HTTP API v2 event with the customer id in pathParameters.
 * @param state - Authenticated state supplying the audit user id.
 *
 * @returns 204 with an empty body.
 *
 * @throws ValidationError When the path id is not a UUID.
 * @throws NotFoundError When the customer does not exist.
 *
 * @example
 * const response = await handleDeleteCustomerRequest(event, state)
 * console.log(response.statusCode, response.body) // Output: 204 ''
 */
export const handleDeleteCustomerRequest = async (
    event: ApiEvent,
    state: AuthenticatedState,
): Promise<APIGatewayProxyResult> => {
    const customerId = parseUuidPathParameter(event.pathParameters?.id, 'id');

    await deleteCustomer(customerId, state.userId);

    return buildNoContentResponse();
};
