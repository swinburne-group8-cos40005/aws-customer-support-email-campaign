import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';

import { processWorkerBatch } from '#services/worker.service';

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> =>
    processWorkerBatch(event);