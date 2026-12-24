import { withDatabases, reportFailure } from "./database";

withDatabases(async (app, test) => {
  for (const db of [app, test]) {
    await db.command({ ping: 1 });
    await db.collection("restaurants").findOne({}, { projection: { _id: 1 } });
  }
  console.log("Atlas ping and read passed for app and test.");
}).catch(reportFailure);
