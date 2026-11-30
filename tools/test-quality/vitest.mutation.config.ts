import { mergeConfig } from "vitest/config";
import vitestConfig from "./vitest.config";

export default mergeConfig(vitestConfig, {
  // Worker Mutator использует ссылки на файлы снимка за пределами своего каталога.
  // Разрешаем Vitest читать их внутри контейнера при мутационном тестировании.
  server: { fs: { allow: ["/work"] } },
});
