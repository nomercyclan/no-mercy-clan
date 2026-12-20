const crypto = require('node:crypto');
const admin = require('firebase-admin');
const { defineSecret, defineString } = require('firebase-functions/params');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { normalizeOperations } = require('./site-edit-validation');

admin.initializeApp();
const db = admin.firestore();
const AI_API_KEY = defineSecret('AI_API_KEY');
const AI_API_URL = defineString('AI_API_URL');
const AI_MODEL = defineString('AI_MODEL');
const TROJAN_UID = 'smq6g4kWo4hSJ2S6tUohnAiMQJk2';
const CLOUDINARY_IMAGE_PREFIX = 'https://res.cloudinary.com/cnvhmlac/image/upload/';

function requireTrojan(request) {
  if (!request.auth || request.auth.uid !== TROJAN_UID) {
    throw new HttpsError('permission-denied', 'This action is restricted to NM TROJAN.');
  }
}

function requestIp(request) {
  const ip = request.rawRequest && request.rawRequest.ip;
  if (typeof ip !== 'string' || !ip) {
    throw new HttpsError('unavailable', 'Could not verify the request source.');
  }
  return ip;
}

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

async function applyRateLimit(request, action, limit, windowMs) {
  const ipHash = hash(`${action}:${requestIp(request)}`);
  const ref = db.collection('publicRateLimits').doc(ipHash);
  const now = Date.now();
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const last = snapshot.exists ? snapshot.get('windowStartedAt') : null;
    const count = snapshot.exists ? snapshot.get('count') : 0;
    const active = last && now - last.toMillis() < windowMs;
    if (active && count >= limit) {
      throw new HttpsError('resource-exhausted', 'Please wait before trying again.');
    }
    transaction.set(ref, {
      windowStartedAt: active ? last : admin.firestore.Timestamp.fromMillis(now),
      count: active ? count + 1 : 1,
      action,
    });
  });
  return ipHash;
}

function configuredEndpoint() {
  let url;
  try {
    url = new URL(AI_API_URL.value());
  } catch {
    throw new HttpsError('failed-precondition', 'Configure AI_API_URL before using the AI assistants.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new HttpsError('failed-precondition', 'AI_API_URL must be an HTTPS endpoint without embedded credentials.');
  }
  const model = AI_MODEL.value().trim();
  if (!model) {
    throw new HttpsError('failed-precondition', 'Configure AI_MODEL before using the AI assistants.');
  }
  const key = AI_API_KEY.value();
  if (!key) {
    throw new HttpsError('failed-precondition', 'Configure the AI_API_KEY secret before using the AI assistants.');
  }
  return { url: url.toString(), model, key };
}

async function callModel(system, message, maxTokens) {
  const config = configuredEndpoint();
  let response;
  try {
    response = await fetch(config.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
        max_tokens: maxTokens,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.error('AI provider request failed', error);
    throw new HttpsError('unavailable', 'The AI service could not be reached.');
  }
  if (!response.ok) {
    console.error('AI provider returned HTTP', response.status);
    throw new HttpsError('unavailable', 'The AI service is temporarily unavailable.');
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new HttpsError('unavailable', 'The AI service returned an unreadable response.');
  }
  const content = result.choices && result.choices[0] &&
    result.choices[0].message && result.choices[0].message.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new HttpsError('unavailable', 'The AI service returned no response text.');
  }
  return content.trim();
}

function parseProposal(text) {
  const json = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new HttpsError('unavailable', 'The AI service returned an invalid edit proposal.');
  }
  const operations = normalizeOperations(parsed.operations);
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 400) : '';
  return { summary: summary || 'Review the proposed website changes.', operations };
}

function operationLabels(operations) {
  const labels = {
    set_home_copy: 'Homepage introduction',
    set_slogan: 'Homepage slogan',
    set_requirements: 'Recruitment requirements',
    set_section_copy: 'Website section text',
    set_wallpaper: 'Homepage wallpaper',
    add_media_image: 'Add image to clan gallery',
    add_announcement: 'New announcement',
    edit_announcement: 'Edit announcement',
    add_tiktok_video: 'TikTok video link',
  };
  return operations.map((operation) => ({
    type: operation.type,
    label: labels[operation.type],
    preview: operation,
  }));
}

function siteSnapshot(documents) {
  const value = (key, fallback) => documents[key] && documents[key].value !== undefined
    ? documents[key].value
    : fallback;
  return {
    homepageText: value('copy', ''),
    slogan: value('slogan', ''),
    requirements: value('requirements', []),
    sectionCopy: value('sections', {}),
    announcements: Array.isArray(value('news', [])) ? value('news', []).slice(0, 10) : [],
    media: Array.isArray(value('media', [])) ? value('media', []).slice(0, 10) : [],
    wallpaper: value('wallpaper', ''),
  };
}

exports.welcomeAssistant = onCall(
  { secrets: [AI_API_KEY], timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    const message = request.data && request.data.message;
    if (typeof message !== 'string' || !message.trim() || message.length > 1200) {
      throw new HttpsError('invalid-argument', 'Enter a question up to 1,200 characters.');
    }
    await applyRateLimit(request, 'welcome', 8, 60_000);
    const system = [
      'You are the public NO MERCY Clan website welcome assistant for a Call of Duty: Mobile clan.',
      'Explain the clan, help visitors navigate Home, Members, Championships, Scrims, Media, TikTok, Announcements, Leadership, and Recruitment.',
      'Recruitment applications ask for the player IGN; requirements are age 16+, the NM clan tag, and activity in clan wars.',
      'Do not claim to submit applications, access private data, change the website, or know current match results.',
      'Keep the answer welcoming, concise, and under 120 words.',
    ].join(' ');
    const answer = await callModel(system, message.trim(), 180);
    return { answer: answer.slice(0, 900) };
  },
);

exports.requestSiteEdit = onCall(
  { secrets: [AI_API_KEY], timeoutSeconds: 45, memory: '512MiB' },
  async (request) => {
    requireTrojan(request);
    const prompt = request.data && request.data.prompt;
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1600) {
      throw new HttpsError('invalid-argument', 'Describe the requested site change in 1,600 characters or fewer.');
    }
    await applyRateLimit(request, 'site-edit', 10, 60_000);
    const keys = ['copy', 'slogan', 'requirements', 'sections', 'news', 'media', 'wallpaper', 'tiktokVideos'];
    const snapshots = await Promise.all(keys.map((key) => db.collection('siteData').doc(key).get()));
    const current = Object.fromEntries(keys.map((key, index) => [
      key,
      snapshots[index].exists ? snapshots[index].data() : null,
    ]));
    const system = [
      'You prepare proposed edits for the NO MERCY Clan website.',
      'Return only valid JSON with keys summary and operations; no markdown or extra keys.',
      'Allowed operations only: set_home_copy {value}; set_slogan {value};',
      'set_requirements {value: string[]}; set_section_copy {section, value} where section is home, members, tournaments, scrims, media, tiktok, announcements, leadership, or recruitment;',
      'set_wallpaper {value: existing HTTPS Cloudinary image URL in the no-mercy-clan account};',
      'add_media_image {url, title} using an existing NO MERCY Cloudinary image;',
      'add_announcement {title, body}; edit_announcement {matchTitle, title, body} using an exact existing announcement title;',
      'add_tiktok_video {url, title} using an individual public TikTok video URL.',
      'Never propose deletion, account/role changes, application changes, arbitrary HTML, code, or data outside the allowed operations.',
      'Make a small number of focused edits and preserve existing content unless explicitly asked to replace a permitted field.',
    ].join(' ');
    const message = JSON.stringify({ request: prompt.trim(), currentPublicContent: siteSnapshot(current) });
    const proposal = parseProposal(await callModel(system, message, 900));
    const draft = await db.collection('siteEditDrafts').add({
      createdBy: request.auth.uid,
      status: 'pending',
      summary: proposal.summary,
      operations: proposal.operations,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 30 * 60_000),
    });
    return {
      draftId: draft.id,
      summary: proposal.summary,
      changes: operationLabels(proposal.operations),
    };
  },
);

exports.approveSiteEdit = onCall(
  { timeoutSeconds: 30, memory: '256MiB' },
  async (request) => {
    requireTrojan(request);
    const draftId = request.data && request.data.draftId;
    if (typeof draftId !== 'string' || !/^[A-Za-z0-9]{20}$/.test(draftId)) {
      throw new HttpsError('invalid-argument', 'Select a valid pending preview.');
    }
    const draftRef = db.collection('siteEditDrafts').doc(draftId);
    const draftSnapshot = await draftRef.get();
    if (!draftSnapshot.exists) {
      throw new HttpsError('not-found', 'The preview no longer exists.');
    }
    const draft = draftSnapshot.data();
    if (draft.createdBy !== request.auth.uid || draft.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'This preview is no longer available for approval.');
    }
    if (!draft.expiresAt || draft.expiresAt.toMillis() <= Date.now()) {
      throw new HttpsError('deadline-exceeded', 'This preview expired. Generate a new one.');
    }
    const operations = normalizeOperations(draft.operations);
    const docKeys = new Set(operations.map((operation) => {
      if (operation.type === 'set_home_copy') return 'copy';
      if (operation.type === 'set_slogan') return 'slogan';
      if (operation.type === 'set_requirements') return 'requirements';
      if (operation.type === 'set_section_copy') return 'sections';
      if (operation.type === 'set_wallpaper') return 'wallpaper';
      if (operation.type === 'add_media_image') return 'media';
      if (operation.type === 'add_announcement') return 'news';
      if (operation.type === 'edit_announcement') return 'news';
      return 'tiktokVideos';
    }));
    const refs = Object.fromEntries([...docKeys].map((key) => [
      key,
      db.collection('siteData').doc(key),
    ]));
    await db.runTransaction(async (transaction) => {
      const currentDraft = await transaction.get(draftRef);
      if (!currentDraft.exists ||
          currentDraft.get('createdBy') !== request.auth.uid ||
          currentDraft.get('status') !== 'pending' ||
          currentDraft.get('expiresAt').toMillis() <= Date.now()) {
        throw new HttpsError('failed-precondition', 'This preview is no longer available for approval.');
      }
      const currentDocs = {};
      await Promise.all(Object.entries(refs).map(async ([key, ref]) => {
        currentDocs[key] = await transaction.get(ref);
      }));
      const values = Object.fromEntries(Object.entries(currentDocs).map(([key, snapshot]) => [
        key,
        snapshot.exists ? snapshot.get('value') : null,
      ]));
      const updates = new Map();
      const now = new Date().toLocaleDateString();
      for (const operation of operations) {
        if (operation.type === 'set_home_copy') updates.set('copy', operation.value);
        if (operation.type === 'set_slogan') updates.set('slogan', operation.value);
        if (operation.type === 'set_requirements') updates.set('requirements', operation.value);
        if (operation.type === 'set_section_copy') {
          values.sections = { ...(values.sections || {}), [operation.section]: operation.value };
          updates.set('sections', values.sections);
        }
        if (operation.type === 'set_wallpaper') {
          if (!operation.value.startsWith(CLOUDINARY_IMAGE_PREFIX)) {
            throw new HttpsError('invalid-argument', 'Wallpaper must be an existing NO MERCY Cloudinary image.');
          }
          updates.set('wallpaper', operation.value);
        }
        if (operation.type === 'add_announcement') {
          const announcements = Array.isArray(values.news) ? values.news : [];
          values.news = announcements;
          values.news.push({
            title: operation.title,
            body: operation.body,
            date: now,
            author: 'NM TROJAN // AI-assisted',
          });
          updates.set('news', values.news);
        }
        if (operation.type === 'edit_announcement') {
          const announcements = Array.isArray(values.news) ? values.news : [];
          const index = announcements.findIndex((item) => item.title === operation.matchTitle);
          if (index < 0) {
            throw new HttpsError('failed-precondition', 'The announcement in this preview no longer exists.');
          }
          values.news = announcements.slice();
          values.news[index] = {
            ...values.news[index],
            title: operation.title,
            body: operation.body,
            author: 'NM TROJAN // AI-assisted',
          };
          updates.set('news', values.news);
        }
        if (operation.type === 'add_media_image') {
          const media = Array.isArray(values.media) ? values.media : [];
          values.media = [...media, { title: operation.title, type: 'image', url: operation.url }];
          updates.set('media', values.media);
        }
        if (operation.type === 'add_tiktok_video') {
          const videos = Array.isArray(values.tiktokVideos) ? values.tiktokVideos : [];
          values.tiktokVideos = [...videos, { url: operation.url, title: operation.title }];
          updates.set('tiktokVideos', values.tiktokVideos);
        }
      }
      for (const [key, value] of updates) {
        transaction.set(refs[key], {
          value,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedBy: request.auth.uid,
        }, { merge: true });
      }
      transaction.update(draftRef, {
        status: 'approved',
        approvedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });
    return { published: true };
  },
);

exports.recordVisitor = onCall(
  { timeoutSeconds: 15, memory: '256MiB' },
  async (request) => {
    await applyRateLimit(request, 'visit', 30, 60_000);
    const date = new Date().toISOString().slice(0, 10);
    const visitorId = hash(requestIp(request));
    const visitorRef = db.collection('visitorDays').doc(date).collection('visitors').doc(visitorId);
    const statsRef = db.collection('publicStats').doc('overview');
    let totalVisits = 0;
    await db.runTransaction(async (transaction) => {
      const visitor = await transaction.get(visitorRef);
      const stats = await transaction.get(statsRef);
      totalVisits = stats.exists ? stats.get('totalVisits') || 0 : 0;
      if (!visitor.exists) {
        transaction.create(visitorRef, { createdAt: admin.firestore.FieldValue.serverTimestamp() });
        transaction.set(statsRef, {
          totalVisits: admin.firestore.FieldValue.increment(1),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        totalVisits += 1;
      }
    });
    return { totalVisits };
  },
);

exports.likeSite = onCall(
  { timeoutSeconds: 15, memory: '256MiB' },
  async (request) => {
    const visitorId = request.data && request.data.visitorId;
    if (typeof visitorId !== 'string' || !/^[0-9a-f-]{36}$/i.test(visitorId)) {
      throw new HttpsError('invalid-argument', 'A valid browser identifier is required.');
    }
    const ipHash = await applyRateLimit(request, 'like', 1, 60_000);
    const likeRef = db.collection('publicLikes').doc(hash(visitorId));
    const statsRef = db.collection('publicStats').doc('overview');
    let liked = false;
    let totalLikes = 0;
    await db.runTransaction(async (transaction) => {
      const like = await transaction.get(likeRef);
      const stats = await transaction.get(statsRef);
      totalLikes = stats.exists ? stats.get('totalLikes') || 0 : 0;
      if (like.exists) return;
      transaction.create(likeRef, {
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      transaction.set(statsRef, {
        totalLikes: admin.firestore.FieldValue.increment(1),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      totalLikes += 1;
      liked = true;
    });
    return { liked, totalLikes };
  },
);
