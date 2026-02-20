import oracledb from 'oracledb';

console.log("Oracle pool file loaded – attempting to create pool...");

async function initPool() {
  try {
    await oracledb.createPool({
      poolAlias: 'EXCHANGE_POOL',
      user: process.env.DB_USER || '',
      password: process.env.DB_PASSWORD || '',
      connectString: process.env.DB_CONNECT_STRING || '',
      poolMin: 1,
      poolMax: 5,
      poolIncrement: 1
    });

    console.log("✅ EXCHANGE_POOL created successfully");
  } catch (err: any) {
    console.error("❌ POOL CREATION FAILED:");
    console.error(err.message);
    console.error("Full error:", err);
    console.error("Stack:", err.stack);
    process.exit(1); 
  }
}

// Run now (blocking)
initPool().catch(err => {
  console.error("Pool init promise rejected:", err);
  process.exit(1);
});