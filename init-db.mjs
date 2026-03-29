import pg from 'pg';
const { Client } = pg;

const client = new Client({
  connectionString: 'postgresql://postgres:g6zY6RXSAMlmcgBj@db.uoaftahpucloqachmedk.supabase.co:5432/postgres'
});

async function run() {
  try {
    await client.connect();
    
    console.log("Creating traffic_lights table...");
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.traffic_lights (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        lat FLOAT NOT NULL,
        lng FLOAT NOT NULL,
        current_status VARCHAR(20) NOT NULL,
        history JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        is_deleted BOOLEAN DEFAULT FALSE
      );
    `);
    console.log("Table created.");

    // Disable Row-Level Security for now so the app can insert directly via anon key
    // Usually RLS is enabled, but for this dev stage where we want it to work instantly
    // for both laptop and phone without explicit login, we disable it.
    await client.query("ALTER TABLE public.traffic_lights DISABLE ROW LEVEL SECURITY;");
    console.log("RLS disabled for public access.");

    console.log("Done.");
  } catch(e) {
    console.error(e);
  } finally {
    await client.end();
  }
}

run();
