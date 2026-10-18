import { Client } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

async function migrate() {
    const sourceUrl = process.env.SOURCE_DB_URL || process.env.DATABASE_URL;
    const targetUrl = process.env.TARGET_DB_URL || process.env.SUPABASE_DATABASE_URL;

    if (!sourceUrl || !targetUrl) {
        console.error('Please provide both SOURCE_DB_URL (Neon) and TARGET_DB_URL (Supabase) in environment.');
        process.exit(1);
    }

    const sourceClient = new Client({ connectionString: sourceUrl, ssl: { rejectUnauthorized: false } });
    const targetClient = new Client({ connectionString: targetUrl, ssl: { rejectUnauthorized: false } });

    try {
        await sourceClient.connect();
        await targetClient.connect();
        console.log('✅ Connected to both Neon and Supabase databases.');

        // 1. Migrate Employees
        console.log('Migrating Employees...');
        const employees = await sourceClient.query('SELECT * FROM "Employee" ORDER BY id ASC;');
        for (const emp of employees.rows) {
            await targetClient.query(`
                INSERT INTO "Employee" (
                    id, name, "whatsappNumber", "dineEaseUsername", "dineEasePassword",
                    "isActive", "lunchReminderTime", "dinnerReminderTime",
                    "lastLunchReminderDate", "lastDinnerReminderDate"
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    "whatsappNumber" = EXCLUDED."whatsappNumber",
                    "dineEaseUsername" = EXCLUDED."dineEaseUsername",
                    "dineEasePassword" = EXCLUDED."dineEasePassword",
                    "isActive" = EXCLUDED."isActive",
                    "lunchReminderTime" = EXCLUDED."lunchReminderTime",
                    "dinnerReminderTime" = EXCLUDED."dinnerReminderTime",
                    "lastLunchReminderDate" = EXCLUDED."lastLunchReminderDate",
                    "lastDinnerReminderDate" = EXCLUDED."lastDinnerReminderDate";
            `, [
                emp.id, emp.name, emp.whatsappNumber, emp.dineEaseUsername, emp.dineEasePassword,
                emp.isActive, emp.lunchReminderTime, emp.dinnerReminderTime,
                emp.lastLunchReminderDate, emp.lastDinnerReminderDate
            ]);
        }
        console.log(`✅ Migrated ${employees.rowCount} employees.`);

        // Reset sequence for Employee id
        await targetClient.query(`
            SELECT setval(pg_get_serial_sequence('"Employee"', 'id'), coalesce(max(id), 0) + 1, false) FROM "Employee";
        `);

        // 2. Migrate ConversationState
        console.log('Migrating Conversation States...');
        const states = await sourceClient.query('SELECT * FROM "ConversationState" ORDER BY id ASC;');
        for (const state of states.rows) {
            await targetClient.query(`
                INSERT INTO "ConversationState" (
                    id, "employeeId", state, "selectedMeal", "selectedFood", "cartTotal", "lastUpdatedAt"
                ) VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (id) DO UPDATE SET
                    state = EXCLUDED.state,
                    "selectedMeal" = EXCLUDED."selectedMeal",
                    "selectedFood" = EXCLUDED."selectedFood",
                    "cartTotal" = EXCLUDED."cartTotal",
                    "lastUpdatedAt" = EXCLUDED."lastUpdatedAt";
            `, [
                state.id, state.employeeId, state.state, state.selectedMeal,
                state.selectedFood, state.cartTotal, state.lastUpdatedAt
            ]);
        }
        console.log(`✅ Migrated ${states.rowCount} conversation states.`);

        // 3. Migrate Bookings
        console.log('Migrating Bookings...');
        const bookings = await sourceClient.query('SELECT * FROM "Booking" ORDER BY id ASC;');
        for (const b of bookings.rows) {
            await targetClient.query(`
                INSERT INTO "Booking" (
                    id, "employeeId", date, meal, food, quantity, total, "referenceId", status, "createdAt"
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                ON CONFLICT (id) DO NOTHING;
            `, [
                b.id, b.employeeId, b.date, b.meal, b.food, b.quantity, b.total,
                b.referenceId, b.status, b.createdAt
            ]);
        }
        console.log(`✅ Migrated ${bookings.rowCount} bookings.`);

        console.log('🎉 Migration completed successfully!');
    } catch (err: any) {
        console.error('Migration failed:', err.message);
    } finally {
        await sourceClient.end();
        await targetClient.end();
    }
}

migrate();
