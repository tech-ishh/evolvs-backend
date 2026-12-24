
import {
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';

import { Server } from 'socket.io';

import { Logger } from '@nestjs/common';


export interface ApiLogPayload {
    id: number;
    method: unknown;
    endpoint: unknown;
    statusCode: number;
    executionTime: number;
    createdAt: unknown;
}


@WebSocketGateway({
    namespace: '/admin-logs',
    cors: {
        origin: true,
        credentials: true,
    },
})
export class ApiLogsGateway {

    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(ApiLogsGateway.name);

    /**
     * Emit newly created API log to connected clients
     */
    emitApiLogCreated(log: ApiLogPayload): void {

        if (!this.server) {
            this.logger.warn(
                'Socket.IO server is not initialized',
            );
            return;
        }

        this.server.emit('API_LOG_CREATED', log);

        this.logger.log(
            `API_LOG_CREATED emitted successfully | Log ID: ${log.id}`,
        );
    }
}
