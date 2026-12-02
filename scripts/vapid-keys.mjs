#!/usr/bin/env node
// Prints a new Web Push (VAPID) key pair as env lines, for supabase/functions/.env locally or
// `supabase secrets set` hosted. The public key also goes into the website's build environment.
import { generateVapidKeys } from '../supabase/functions/_shared/web-push.ts';

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
