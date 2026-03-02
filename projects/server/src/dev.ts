import dotenv from "dotenv";
dotenv.config({ path: ".secret.local" });

process.env.GOOGLE_APPLICATION_CREDENTIALS = "./service-account.json";

import { app } from "./app";

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
