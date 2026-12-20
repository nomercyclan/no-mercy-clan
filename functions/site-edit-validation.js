const SECTION_KEYS = new Set([
  'home',
  'members',
  'tournaments',
  'scrims',
  'media',
  'tiktok',
  'announcements',
  'leadership',
  'recruitment',
]);

function boundedText(value, label, maxLength) {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be text.`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new Error(`${label} must be between 1 and ${maxLength} characters.`);
  }
  return text;
}

function validTikTokUrl(value) {
  const url = new URL(value);
  return url.protocol === 'https:' &&
    url.hostname === 'www.tiktok.com' &&
    /^\/@[^/]+\/video\/\d+\/?$/.test(url.pathname);
}

function normalizeOperations(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 10) {
    throw new Error('An edit proposal must contain between 1 and 10 changes.');
  }

  return input.map((operation) => {
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
      throw new Error('Each proposed change must be an object.');
    }

    switch (operation.type) {
      case 'set_home_copy':
        return { type: operation.type, value: boundedText(operation.value, 'Homepage text', 500) };
      case 'set_slogan':
        return { type: operation.type, value: boundedText(operation.value, 'Homepage slogan', 120) };
      case 'set_requirements': {
        if (!Array.isArray(operation.value) || operation.value.length < 1 || operation.value.length > 8) {
          throw new Error('Recruitment requirements must contain between 1 and 8 items.');
        }
        return {
          type: operation.type,
          value: operation.value.map((item) => boundedText(item, 'Requirement', 180)),
        };
      }
      case 'set_section_copy':
        if (!SECTION_KEYS.has(operation.section)) {
          throw new Error('The requested website section is not editable.');
        }
        return {
          type: operation.type,
          section: operation.section,
          value: boundedText(operation.value, 'Section text', 500),
        };
      case 'set_wallpaper': {
        const value = boundedText(operation.value, 'Wallpaper URL', 1000);
        let url;
        try {
          url = new URL(value);
        } catch {
          throw new Error('Wallpaper must be a valid Cloudinary URL.');
        }
        if (url.protocol !== 'https:' ||
            url.hostname !== 'res.cloudinary.com' ||
            !url.pathname.startsWith('/cnvhmlac/image/upload/')) {
          throw new Error('Wallpaper must be an image already stored in the NO MERCY Cloudinary account.');
        }
        return { type: operation.type, value: url.toString() };
      }
      case 'add_media_image': {
        const url = boundedText(operation.url, 'Image URL', 1000);
        let parsed;
        try {
          parsed = new URL(url);
        } catch {
          throw new Error('Image must be a valid NO MERCY Cloudinary URL.');
        }
        if (parsed.protocol !== 'https:' ||
            parsed.hostname !== 'res.cloudinary.com' ||
            !parsed.pathname.startsWith('/cnvhmlac/image/upload/')) {
          throw new Error('Image must already be stored in the NO MERCY Cloudinary account.');
        }
        return {
          type: operation.type,
          url: parsed.toString(),
          title: boundedText(operation.title || 'NO MERCY image', 'Image title', 100),
        };
      }
      case 'add_announcement':
        return {
          type: operation.type,
          title: boundedText(operation.title, 'Announcement title', 100),
          body: boundedText(operation.body, 'Announcement message', 1000),
        };
      case 'edit_announcement':
        return {
          type: operation.type,
          matchTitle: boundedText(operation.matchTitle, 'Existing announcement title', 100),
          title: boundedText(operation.title, 'Announcement title', 100),
          body: boundedText(operation.body, 'Announcement message', 1000),
        };
      case 'add_tiktok_video': {
        const url = boundedText(operation.url, 'TikTok video URL', 300);
        let valid = false;
        try {
          valid = validTikTokUrl(url);
        } catch {
          valid = false;
        }
        if (!valid) {
          throw new Error('Use an individual public TikTok video URL; the profile link is unchanged.');
        }
        const parsedUrl = new URL(url);
        return {
          type: operation.type,
          url: `${parsedUrl.origin}${parsedUrl.pathname}`,
          title: boundedText(operation.title || 'NO MERCY TikTok clip', 'Video title', 100),
        };
      }
      default:
        throw new Error('The proposed change type is not allowed.');
    }
  });
}

module.exports = { normalizeOperations };
