import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const TRIP_SETTINGS = {
  id: 1,
  trip_name: 'Goa Lessgo 2026',
  base_currency: 'INR',
};

const TRIP_MEMBERS = [
  { username: 'Yaash', display_name: 'Yaash', password: 'Trip@Yaash2026', avatar_color: '#4f46e5' },
  { username: 'Aayush', display_name: 'Aayush', password: 'Trip@Aayush2026', avatar_color: '#0891b2' },
  { username: 'Mehul', display_name: 'Mehul', password: 'Trip@Mehul2026', avatar_color: '#059669' },
  { username: 'Rahil', display_name: 'Rahil', password: 'Trip@Rahil2026', avatar_color: '#d97706' },
  { username: 'Deesha', display_name: 'Deesha', password: 'Trip@Deesha2026', avatar_color: '#e11d48' },
  { username: 'Divya', display_name:'Divya', password: 'Trip@Divya2026', avatar_color: '#7c3aed' },
];

async function seed() {
  console.log('1. Upserting trip_settings...');
  const { error: settingsError } = await supabase
    .from('trip_settings')
    .upsert(TRIP_SETTINGS, { onConflict: 'id' });

  if (settingsError) {
    throw new Error(`Failed to upsert trip_settings: ${settingsError.message}`);
  }

  console.log('2. Seeding 6 trip members...');
  const { data: existingUsersData, error: listErr } = await supabase.auth.admin.listUsers();
  if (listErr) throw listErr;

  for (const member of TRIP_MEMBERS) {
    const email = `${member.username.toLowerCase()}@trip.app`;
    const existing = existingUsersData.users.find((u) => u.email === email);

    let userId;
    if (existing) {
      userId = existing.id;
      const { error: updateErr } = await supabase.auth.admin.updateUserById(userId, {
        password: member.password,
        email_confirm: true,
        user_metadata: { username: member.username, display_name: member.display_name },
      });
      if (updateErr) throw updateErr;
      console.log(`   Updated existing auth user: ${member.username} (${email})`);
    } else {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email,
        password: member.password,
        email_confirm: true,
        user_metadata: { username: member.username, display_name: member.display_name },
      });
      if (createErr) throw createErr;
      userId = created.user.id;
      console.log(`   Created auth user: ${member.username} (${email})`);
    }

    const { error: profileErr } = await supabase.from('profiles').upsert(
      {
        id: userId,
        username: member.username.toLowerCase(),
        display_name: member.display_name,
        avatar_color: member.avatar_color,
      },
      { onConflict: 'id' }
    );

    if (profileErr) {
      throw new Error(`Failed to upsert profile for ${member.username}: ${profileErr.message}`);
    }
  }

  console.log('Seed complete! All 6 members can now log in.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});