
import {
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';

import { Server } from 'socket.io';

import { Logger } from '@nestjs/common';

@WebSocketGateway({
    namespace: '/admin',
    cors: {
        origin: true,
        credentials: true,
    },
})
export class AdminGateway {

    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(AdminGateway.name);

    emitAdminResponse(
        event: string,
        data: any,
    ): void {

        if (!this.server) {
            this.logger.warn(
                'Admin Socket.IO server is not initialized',
            );
            return;
        }

        this.server.emit(event, data);

        this.logger.log(
            `Admin Socket Event Emitted: ${event}`,
        );
    }
}
