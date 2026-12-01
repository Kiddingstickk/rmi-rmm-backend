import CommunityProfile from '../../models/community/CommunityProfile.js';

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

const publicProfile = (profile) => ({
  username: profile.username,
  avatarColor: profile.avatarColor,
  avatarInitial: profile.avatarInitial,
  bio: profile.bio,
  createdAt: profile.createdAt
});

export const getMyCommunityProfile = async (req, res) => {
  try {
    const userId = req.user.id;

    let profile = await CommunityProfile.findOne({ userId });

    if (!profile) {
      let username;

      // Try to generate a unique random username.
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

      // Fallback if random names are already taken.
      if (!username) {
        username = `${pickRandom(names)}${Math.floor(
          1000 + Math.random() * 9000
        )}`;
      }

      profile = new CommunityProfile({
        userId,
        username,
        avatarColor: pickRandom(colors),
        avatarInitial: username.charAt(0).toUpperCase(),
        bio: ''
      });

      await profile.save();
    }

    if (!profile.isActive) {
      return res.status(403).json({
        message: 'Community profile is disabled'
      });
    }

    return res.status(200).json({
      profile: publicProfile(profile)
    });

  } catch (error) {
    // Handle a rare concurrent profile creation race.
    if (error.code === 11000) {
      try {
        const profile = await CommunityProfile.findOne({
          userId: req.user.id
        });

        if (profile && profile.isActive) {
          return res.status(200).json({
            profile: publicProfile(profile)
          });
        }
      } catch (retryError) {
        console.error('Community profile retry failed');
      }
    }

    console.error('Community profile creation failed');
    return res.status(500).json({
      message: 'Unable to load Community profile'
    });
  }
};
