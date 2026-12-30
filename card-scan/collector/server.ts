// Lance le service de collecte des photos du jeu d'étude.
//
//   node collector/server.ts      (depuis card-scan/)
//
// Variables : COLLECTOR_DATA_DIR, COLLECTOR_CATALOG et
// COLLECTOR_ACCESS_CODE_FILE obligatoires ; COLLECTOR_PORT (8541),
// COLLECTOR_HOST (127.0.0.1), COLLECTOR_SECURE_COOKIE (true),
// COLLECTOR_MAX_TOTAL_BYTES (5 Gio).
import { createCollector } from "./app.ts";
import { ConfigError, readConfig } from "./config.ts";

async function main(): Promise<void> {
  const config = await readConfig(process.env);
  const collector = await createCollector(config);
  collector.server.on("error", (error) => {
    console.error(`Impossible d'écouter sur ${config.host}:${config.port} : ${error.message}`);
    process.exit(1);
  });
  collector.server.listen(config.port, config.host, () => {
    console.log(`Collecte à l'écoute sur http://${config.host}:${config.port}`);
  });
  const stop = (): void => {
    // Un envoi qui traîne ne doit pas retenir l'arrêt du service.
    setTimeout(() => process.exit(0), 10_000).unref();
    void collector.close().then(() => process.exit(0));
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) console.error(`Configuration invalide : ${error.message}`);
  else console.error(error);
  process.exit(1);
});
