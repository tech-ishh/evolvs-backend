
const { io } = require('socket.io-client');

const socket = io('http://localhost:3000/admin', {
    transports: ['websocket'],
});

socket.on('connect', async () => {
    console.log('Admin Socket Connected:', socket.id);

    // Listen for Dashboard Summary event
    socket.on('ADMIN_DASHBOARD_SUMMARY', (data) => {
        console.log('Dashboard Summary Socket Response:');
        console.log(JSON.stringify(data, null, 2));

        socket.disconnect();
        process.exit(0);
    });

    // Trigger REST API to generate Socket event
    try {
        const response = await fetch(
            'http://localhost:3000/api/admin/dashboard/summary',
        );

        console.log('REST API Status:', response.status);

        if (!response.ok) {
            console.error('REST API Failed');
            socket.disconnect();
            process.exit(1);
        }
    } catch (error) {
        console.error('API Error:', error.message);
        socket.disconnect();
        process.exit(1);
    }
});

socket.on('connect_error', (error) => {
    console.error('Socket Connection Error:', error.message);
    process.exit(1);
});
