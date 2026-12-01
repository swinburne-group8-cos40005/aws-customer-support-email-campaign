import type {
    APIGatewayProxyEventV2,
    APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import type { UnsubscribeDependencies } from '#services/unsubscribe.service';

import { processPublicUnsubscribe } from '#services/unsubscribe.service';
import { UnsubscribeTokenError } from '#utils/unsubscribe-token';

const _extractToken = (event: APIGatewayProxyEventV2): string => {
    const queryToken = event.queryStringParameters?.token;
    if (queryToken && queryToken.trim().length > 0) {
        return queryToken.trim();
    }

    if (!event.body) {
        return '';
    }

    const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;

    const contentType = (
        event.headers?.['content-type'] ??
        event.headers?.['Content-Type'] ??
        ''
    ).toLowerCase();

    if (contentType.includes('application/x-www-form-urlencoded')) {
        return new URLSearchParams(rawBody).get('token')?.trim() ?? '';
    }

    if (contentType.includes('application/json')) {
        try {
            const parsed = JSON.parse(rawBody) as { token?: unknown };
            return typeof parsed.token === 'string' ? parsed.token.trim() : '';
        } catch {
            return '';
        }
    }

    return '';
};

const _wantsHtml = (
    event: APIGatewayProxyEventV2,
    method: 'GET' | 'POST',
): boolean => {
    if (method === 'POST') {
        return false;
    }
    const accept = (
        event.headers?.accept ??
        event.headers?.Accept ??
        ''
    ).toLowerCase();
    return accept.includes('text/html') && !accept.includes('application/json');
};

const _renderHtmlPage = (title: string, message: string): string =>
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    main { max-width: 440px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
    h1 { font-size: 1.25rem; margin: 0 0 12px; }
    p { color: #475569; line-height: 1.5; margin: 0; }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${message}</p>
  </main>
</body>
</html>`;

export const handlePublicUnsubscribe = async (
    event: APIGatewayProxyEventV2,
    dependencies?: UnsubscribeDependencies,
): Promise<APIGatewayProxyStructuredResultV2> => {
    const rawMethod = event.requestContext.http.method.toUpperCase();
    if (rawMethod !== 'GET' && rawMethod !== 'POST') {
        return {
            statusCode: 405,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ error: 'Method not allowed' }),
        };
    }

    const method: 'GET' | 'POST' = rawMethod;
    const token = _extractToken(event);
    const wantsHtml = _wantsHtml(event, method);

    try {
        const outcome = await processPublicUnsubscribe(token, method, dependencies);

        if (wantsHtml) {
            return {
                statusCode: 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                },
                body: _renderHtmlPage(
                    'You have been unsubscribed',
                    'You will no longer receive campaign emails from us.',
                ),
            };
        }

        return {
            statusCode: 200,
            headers: {
                'content-type': 'application/json',
                'cache-control': 'no-store',
            },
            body: JSON.stringify(outcome),
        };
    } catch (error) {
        if (error instanceof UnsubscribeTokenError) {
            if (wantsHtml) {
                return {
                    statusCode: error.statusCode,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': 'no-store',
                    },
                    body: _renderHtmlPage(
                        'Unsubscribe link invalid or expired',
                        'This unsubscribe link is no longer valid. Please use the link from your most recent email or contact support.',
                    ),
                };
            }

            return {
                statusCode: error.statusCode,
                headers: {
                    'content-type': 'application/json',
                    'cache-control': 'no-store',
                },
                body: JSON.stringify({
                    error: error.code,
                    message: error.message,
                }),
            };
        }

        console.error('Public unsubscribe failed', {
            error: error instanceof Error ? error.message : String(error),
        });
        return {
            statusCode: 500,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ error: 'Internal server error' }),
        };
    }
};

export const handler = (
    event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> => handlePublicUnsubscribe(event);