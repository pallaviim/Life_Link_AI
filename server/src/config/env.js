import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Load one predictable server-local file regardless of the caller's working directory.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), override: false });
