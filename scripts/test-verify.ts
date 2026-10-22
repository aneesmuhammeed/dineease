import { verifyAndSaveSession } from '../src/automation/dineEase';

async function test() {
    console.log('Testing valid credentials:');
    const valid = await verifyAndSaveSession(1, 'T10602', 'Anees@2004');
    console.log('Valid result:', valid);

    console.log('\nTesting invalid credentials:');
    const invalid = await verifyAndSaveSession(1, 'T10602', 'WrongPassword123');
    console.log('Invalid result:', invalid);
}

test().catch(console.error);
