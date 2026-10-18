import { Client } from 'pg';

async function main() {
    const url = 'postgresql://postgres.neliljwspzbaubfdvozj:DineEaseBot2026Pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true';
    const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
    await c.connect();

    const r = await c.query(`
        SELECT id, name, "whatsappNumber", "dineEaseUsername" 
        FROM "Employee" 
        WHERE name ILIKE '%anees%' OR "whatsappNumber" ILIKE '%96458%' OR "dineEaseUsername" = 'T10615';
    `);
    console.log('Found employees:', r.rows);

    const states = await c.query(`
        SELECT cs.*, e.name, e."whatsappNumber", e."dineEaseUsername" 
        FROM "ConversationState" cs 
        JOIN "Employee" e ON cs."employeeId" = e.id 
        ORDER BY cs."lastUpdatedAt" DESC 
        LIMIT 5;
    `);
    const inactive = await c.query(`
        SELECT id, name, "whatsappNumber", "isActive" FROM "Employee" WHERE "isActive" = false;
    `);
    console.log('Inactive employees:', inactive.rows);



    await c.end();
}

main().catch(console.error);
