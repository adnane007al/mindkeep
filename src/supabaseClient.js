import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://mmokyecrdfovsmexjwnw.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_GNkjBamPZgfTaooEJo9fWA_ejyt8oxK";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
