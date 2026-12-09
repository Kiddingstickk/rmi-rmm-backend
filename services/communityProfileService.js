import CommunityProfile from '../rmm/models/community/CommunityProfile.js';

const names = [
  'Viridiana', 'Amethyst', 'Saffron', 'Indigo', 'Clover',
  'Juniper', 'Solstice', 'Marigold', 'Cobalt', 'Lavender',
  'Fern', 'Willow', 'Orchid', 'Sienna', 'Jasmine',
  'Azure', 'Dahlia', 'Rowan', 'Coral', 'Periwinkle',
  'Magnolia', 'Basil', 'Iris', 'Aster', 'Mauve',
  'Zinnia', 'Olive', 'Celeste', 'Poppy', 'Fuchsia'
];

const colors = [
  '#7C3AED', '#2563EB', '#059669', '#DB2777',
  '#EA580C', '#0891B2', '#CA8A04', '#4F46E5',
  '#16A34A', '#DC2626', '#9333EA', '#0D9488'
];

const pickRandom = (array) =>
  array[Math.floor(Math.random() * array.length)];

export async function ensureCommunityProfile(userId) {
  // Don't create a duplicate profile.
  const existingProfile = await CommunityProfile.findOne({ userId });

  if (existingProfile) {
    return existingProfile;
  }

  let username;

  // Try a few randomly selected names.
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = pickRandom(names);

    const exists = await CommunityProfile.exists({
      username: candidate
    });

    if (!exists) {
      username = candidate;
      break;
    }
  }

  // Add numbers if all simple names are already taken.
  if (!username) {
    username = `${pickRandom(names)}${Math.floor(
      1000 + Math.random() * 9000
    )}`;
  }

  const profile = new CommunityProfile({
    userId,
    username,
    avatarColor: pickRandom(colors),
    avatarInitial: username.charAt(0).toUpperCase(),
    bio: ''
  });

  await profile.save();

  return profile;
}