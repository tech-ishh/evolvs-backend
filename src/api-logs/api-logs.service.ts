
import { Injectable, BadRequestException, } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiLogExportRow } from './excel-export/excel-export.service';

@Injectable()
export class ApiLogsService {

    private latestErrorNotifications: any[] = [];

    constructor(
        private readonly prisma: PrismaService,

    ) { }

    async getErrorNotifications() {
        const notifications = [...this.latestErrorNotifications];

        this.latestErrorNotifications = [];

        return {
            success: true,
            total: notifications.length,
            data: notifications,
        };
    }

    async createLog(data: {
        userId?: number | null;
        method: string;
        endpoint: string;
        statusCode: number;
        executionTime: number;
    }) {
        const log = await this.prisma.client.orm.public.ApiLog.create({
            userId: data.userId ?? null,
            method: data.method,
            endpoint: data.endpoint,
            statusCode: data.statusCode,
            executionTime: data.executionTime,
        });

        if (Number(log.statusCode) >= 400) {
            this.latestErrorNotifications.push({
                id: Number(log.id),
                title: `API Error ${log.statusCode}`,
                message: `${log.method} ${log.endpoint} returned status ${log.statusCode}`,
                method: log.method,
                endpoint: log.endpoint,
                statusCode: Number(log.statusCode),
                createdAt: log.createdAt,
            });
        }

        return {
            success: true,
            log: {
                id: Number(log.id),
                method: log.method,
                endpoint: log.endpoint,
                statusCode: Number(log.statusCode),
                executionTime: Number(log.executionTime),
                createdAt: log.createdAt,
            },
            notification: Number(log.statusCode) >= 400
                ? {
                    id: Number(log.id),
                    title: `API Error ${log.statusCode}`,
                    message: `${log.method} ${log.endpoint} returned status ${log.statusCode}`,
                    method: log.method,
                    endpoint: log.endpoint,
                    statusCode: Number(log.statusCode),
                    createdAt: log.createdAt,
                }
                : null,
        };
    }


    async getPaginatedLogs(page = 1, limit = 100) {
        page = Number(page);
        limit = Number(limit);

        if (!Number.isInteger(page) || page < 1) {
            throw new BadRequestException('Invalid page number');
        }

        if (!Number.isInteger(limit) || limit < 1) {
            throw new BadRequestException('Invalid limit');
        }

        limit = Math.min(limit, 100);

        const offset = (page - 1) * limit;

        // Total logs count
        const allLogs = await this.prisma.client.orm.public.ApiLog
            .all();

        const total = allLogs.length;


        // Fetch only current page logs
        const logs = await this.prisma.client.orm.public.ApiLog
            .orderBy((log) => log.createdAt.desc())
            .limit(limit)
            .offset(offset)
            .all();


        // Fetch only current page logs

        // Step 1: Current page na logs mathi unique user IDs melavo
        const userIds = [
            ...new Set(
                logs
                    .filter((log) => log.userId !== null)
                    .map((log) => Number(log.userId)),
            ),
        ];

        // Step 2: Database ni User table mathi users fetch karo
        const users = userIds.length > 0
            ? await this.prisma.client.orm.public.User
                .where((user) => user.id.in(userIds))
                .all()
            : [];



        const data = logs.map((log) => {

            // Current log no user find karo
            const user = users.find(
                (item) => Number(item.id) === Number(log.userId),
            );

            return {
                id: Number(log.id),

                userId: log.userId === null
                    ? null
                    : Number(log.userId),

                // Database mathi user nu name
                userName: user?.name ?? null,

                method: String(log.method),
                endpoint: String(log.endpoint),
                statusCode: Number(log.statusCode),
                executionTime: Number(log.executionTime),

                createdAt: new Date(
                    Number(
                        (log.createdAt as { epochMilliseconds: number })
                            .epochMilliseconds,
                    ),
                ),
            };
        });


        const totalPages = Math.ceil(total / limit);

        return {
            success: true,
            message: 'API logs fetched successfully',
            pagination: {
                total,
                page,
                limit,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
            data,
        };
    }


    async getAllLogs(): Promise<ApiLogExportRow[]> {
        const logs = await this.prisma.client.orm.public.ApiLog
            .orderBy((log) => log.createdAt.desc())
            .all();

        return logs.map((log) => ({
            id: Number(log.id),
            userId: log.userId === null ? null : Number(log.userId),
            method: String(log.method),
            endpoint: String(log.endpoint),
            statusCode: Number(log.statusCode),
            executionTime: Number(log.executionTime),
            createdAt: new Date(
                Number(
                    (log.createdAt as { epochMilliseconds: number })
                        .epochMilliseconds,
                ),
            ),
        }));
    }

    async getLogsForPreviousHour(): Promise<ApiLogExportRow[]> {
        const now = new Date();

        const oneHourAgo = new Date(
            now.getTime() - 60 * 60 * 1000,
        );

        const logs = await this.getAllLogs();

        return logs.filter(
            (log) =>
                log.createdAt >= oneHourAgo &&
                log.createdAt < now,
        );
    }

    async getLogsForPrevious30Minutes(): Promise<ApiLogExportRow[]> {
        const now = new Date();

        const thirtyMinutesAgo = new Date(
            now.getTime() - 30 * 60 * 1000,
        );

        const logs = await this.getAllLogs();

        return logs.filter(
            (log) =>
                log.createdAt >= thirtyMinutesAgo &&
                log.createdAt < now,
        );
    }
}
