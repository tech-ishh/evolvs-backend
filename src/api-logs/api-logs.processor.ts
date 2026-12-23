
import {
    Processor,
    WorkerHost,
} from '@nestjs/bullmq';

import { Job } from 'bullmq';

import {
    Injectable,
    Logger,
} from '@nestjs/common';

import { ApiLogsService } from './api-logs.service';
import { ApiLogsGateway } from './api-logs.gateway';

export interface ApiLogJob {
    userId?: number | null;
    method: string;
    endpoint: string;
    statusCode: number;
    executionTime: number;
}

@Processor('api-logs')
@Injectable()
export class ApiLogsProcessor extends WorkerHost {

    private readonly logger = new Logger(ApiLogsProcessor.name);

    constructor(
        private readonly apiLogsService: ApiLogsService,
        private readonly apiLogsGateway: ApiLogsGateway,
    ) {
        super();
    }

    async process(job: Job<ApiLogJob>): Promise<void> {

        this.logger.log(
            `Processing API log job: ${job.id}`,
        );

        // Step 1: Save API log in database
        const result = await this.apiLogsService.createLog(job.data);

        // Step 2: Emit Socket.IO event after successful database save
        this.apiLogsGateway.emitApiLogCreated(result.log);

        this.logger.log(
            `API log saved and socket event emitted: ${job.data.method} ${job.data.endpoint}`,
        );
    }
}
