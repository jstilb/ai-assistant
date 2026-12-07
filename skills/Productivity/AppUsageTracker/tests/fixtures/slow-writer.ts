/**
 * slow-writer.ts — child process for Db.test.ts's graceful-stop test. Opens
 * a read-write Db, commits one marker row, then runs a long write
 * transaction, the way a nightly step does when `timeout` sends SIGTERM.
 * Prints "READY" once the long transaction has started.
 */
import { Db } from "../../Tools/Db.ts";

const db = await Db.open(process.argv[2]);
try {
  await db.initSchema();
  await db.run(`CREATE TABLE IF NOT EXISTS t (i BIGINT)`);
  await db.run(`INSERT INTO t VALUES (-1)`);
  await db.transaction(async () => {
    console.log("READY");
    for (let i = 0; ; i++) {
      // A slow statement, so the interrupt lands mid-query.
      await db.run(`INSERT INTO t SELECT count(*) FROM range(20000000) r, range(2) s WHERE r.range % 7 = $i % 7`, { i });
    }
  });
} catch (err) {
  console.log(`STOPPED: ${err instanceof Error ? err.name : "?"}`);
  process.exitCode = 143;
} finally {
  db.close();
}
