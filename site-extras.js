(function () {
  'use strict';

  const defaultRequirements = [
    'Minimum age: 16 years.',
    'NM must appear in front of your in-game name.',
    'Be active and participate in clan wars.',
  ];
  const featureKeys = ['requirements', 'sections', 'tiktokVideos'];
  const featureValues = {
    requirements: defaultRequirements.slice(),
    sections: {},
    tiktokVideos: [],
  };
  let functions;
  let pendingDraftId = '';
  let likeVisitorId = '';

  function callable(name) {
    if (!functions) functions = firebase.functions();
    return functions.httpsCallable(name);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character]);
  }

  function setMessage(id, text, isError) {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = text;
    element.className = `small ${isError ? 'error' : 'ok'}`;
  }

  function renderRequirements() {
    const grid = document.querySelector('#recruitment > .panel > .grid');
    if (!grid) return;
    grid.classList.add('nm-requirements');
    grid.innerHTML = featureValues.requirements.map((requirement, index) => (
      `<div class="tile"><div class="num">${String(index + 1).padStart(2, '0')}</div>` +
      `<h3>REQUIREMENT ${String(index + 1).padStart(2, '0')}</h3>` +
      `<p>${escapeHtml(requirement)}</p></div>`
    )).join('');
  }

  const sectionTargets = {
    home: '#home .hero p',
    members: '#members .section-head p',
    tournaments: '#tournaments .hero p',
    scrims: '#scrims .section-head p',
    media: '#media .section-head p',
    tiktok: '#tiktok .hero p',
    announcements: '#announcements .section-head p',
    leadership: '#leaders .section-head p',
    recruitment: '#recruitment .hero p',
  };

  function renderSectionCopy() {
    Object.entries(sectionTargets).forEach(([key, selector]) => {
      const element = document.querySelector(selector);
      if (element && typeof featureValues.sections[key] === 'string') {
        element.textContent = featureValues.sections[key];
      }
    });
  }

  function validVideoUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' &&
        url.hostname === 'www.tiktok.com' &&
        /^\/@[^/]+\/video\/\d+\/?$/.test(url.pathname);
    } catch {
      return false;
    }
  }

  function renderTikTokLinks() {
    const section = document.getElementById('nmTikTokVideoList');
    if (!section) return;
    section.replaceChildren();
    const videos = featureValues.tiktokVideos.filter((video) =>
      video && typeof video.title === 'string' && validVideoUrl(video.url));
    if (!videos.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Individual public TikTok video links will appear here.';
      section.append(empty);
      return;
    }
    videos.forEach((video) => {
      const row = document.createElement('div');
      row.className = 'nm-video-link';
      const title = document.createElement('strong');
      title.textContent = video.title;
      const link = document.createElement('a');
      link.href = video.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'WATCH CLIP ↗';
      row.append(title, link);
      section.append(row);
    });
  }

  function updateTikTokAdminList() {
    const list = document.getElementById('nmTikTokAdminList');
    if (!list) return;
    list.replaceChildren();
    featureValues.tiktokVideos.forEach((video, index) => {
      const row = document.createElement('div');
      row.className = 'nm-video-link';
      const title = document.createElement('strong');
      title.textContent = video.title || 'NO MERCY TikTok clip';
      const link = document.createElement('a');
      link.href = video.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'OPEN LINK ↗';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn danger';
      remove.textContent = 'REMOVE LINK';
      remove.addEventListener('click', () => removeTikTokLink(index));
      row.append(title, link, remove);
      list.append(row);
    });
  }

  function renderFeatureValues() {
    renderRequirements();
    renderSectionCopy();
    renderTikTokLinks();
    updateTikTokAdminList();
    const requirementInput = document.getElementById('nmRequirementsEdit');
    if (requirementInput && document.activeElement !== requirementInput) {
      requirementInput.value = featureValues.requirements.join('\n');
    }
  }

  async function loadFeatureData() {
    if (!db) return;
    for (const key of featureKeys) {
      try {
        const snapshot = await db.collection('siteData').doc(key).get();
        if (snapshot.exists && snapshot.data().value !== undefined) {
          const value = snapshot.data().value;
          if (key === 'requirements' && Array.isArray(value)) {
            featureValues.requirements = value.filter((item) => typeof item === 'string').slice(0, 8);
          } else if (key === 'sections' && value && typeof value === 'object' && !Array.isArray(value)) {
            featureValues.sections = value;
          } else if (key === 'tiktokVideos' && Array.isArray(value)) {
            featureValues.tiktokVideos = value.filter((video) => video && validVideoUrl(video.url));
          }
        }
      } catch (error) {
        console.warn(`Public ${key} content could not be loaded`, error);
      }
    }
    renderFeatureValues();
  }

  function watchFeatureData() {
    if (!db) return;
    for (const key of featureKeys) {
      db.collection('siteData').doc(key).onSnapshot((snapshot) => {
        if (!snapshot.exists || snapshot.data().value === undefined) return;
        const value = snapshot.data().value;
        if (key === 'requirements' && Array.isArray(value)) {
          featureValues.requirements = value.filter((item) => typeof item === 'string').slice(0, 8);
        } else if (key === 'sections' && value && typeof value === 'object' && !Array.isArray(value)) {
          featureValues.sections = value;
        } else if (key === 'tiktokVideos' && Array.isArray(value)) {
          featureValues.tiktokVideos = value.filter((video) => video && validVideoUrl(video.url));
        }
        renderFeatureValues();
      }, (error) => console.warn(`Live ${key} sync failed`, error));
    }
  }

  function installFeaturePanels() {
    const requirementsPanel = document.createElement('div');
    requirementsPanel.className = 'panel nm-extras';
    requirementsPanel.dataset.adminSection = 'site';
    requirementsPanel.innerHTML = [
      '<h2>Recruitment requirements</h2>',
      '<p class="muted">Update the public requirements without changing the application form.</p>',
      '<label for="nmRequirementsEdit">ONE REQUIREMENT PER LINE (MAXIMUM 8)</label>',
      '<textarea id="nmRequirementsEdit" rows="4" maxlength="1500"></textarea>',
      '<button class="btn" id="nmSaveRequirements" type="button">SAVE REQUIREMENTS</button>',
      '<p id="nmRequirementsMessage" class="small" aria-live="polite"></p>',
    ].join('');
    const siteSection = document.querySelector('[data-admin-section="site"]');
    if (siteSection) siteSection.after(requirementsPanel);
    document.getElementById('nmSaveRequirements').addEventListener('click', saveRequirements);

    const tiktokPanel = document.createElement('div');
    tiktokPanel.className = 'panel nm-extras';
    tiktokPanel.dataset.adminSection = 'site';
    tiktokPanel.innerHTML = [
      '<h2>Individual TikTok videos</h2>',
      '<p class="muted">Add links to public video pages. The existing official profile URL is unchanged.</p>',
      '<label for="nmTikTokTitle">CLIP TITLE</label>',
      '<input id="nmTikTokTitle" maxlength="100" placeholder="Scrim highlights">',
      '<label for="nmTikTokUrl">INDIVIDUAL VIDEO URL</label>',
      '<input id="nmTikTokUrl" type="url" placeholder="https://www.tiktok.com/@account/video/123...">',
      '<button class="btn secondary" id="nmAddTikTokLink" type="button">ADD VIDEO LINK</button>',
      '<p id="nmTikTokMessage" class="small" aria-live="polite"></p>',
      '<div id="nmTikTokAdminList"></div>',
    ].join('');
    requirementsPanel.after(tiktokPanel);
    document.getElementById('nmAddTikTokLink').addEventListener('click', addTikTokLink);

    const videoHeading = [...document.querySelectorAll('#tiktok .section-head h2')]
      .find((heading) => heading.textContent.includes('Featured TikTok videos'));
    if (videoHeading) {
      const videoPanel = document.createElement('div');
      videoPanel.className = 'panel nm-extras';
      videoPanel.innerHTML = '<div id="nmTikTokVideoList" aria-live="polite"></div>';
      videoHeading.closest('.section-head').after(videoPanel);
    }
  }

  function adminMayEdit() {
    return Boolean(
      signedLeader &&
      authUser &&
      authUser.uid === ROLE_UIDS[signedLeader] &&
      FULL_EDITORS.includes(signedLeader),
    );
  }

  function renderTrojanEditor() {
    const dashboard = document.getElementById('dashboard');
    const existing = document.getElementById('nmTrojanEditor');
    const allowed = signedLeader === 'NM TROJAN' &&
      authUser &&
      authUser.uid === ROLE_UIDS['NM TROJAN'];
    if (!dashboard || !allowed) {
      if (existing) existing.remove();
      pendingDraftId = '';
      return;
    }
    if (existing) return;

    const editor = document.createElement('section');
    editor.id = 'nmTrojanEditor';
    editor.className = 'panel nm-extras';
    editor.innerHTML = [
      '<span class="tag">TROJAN ONLY · SERVER VERIFIED</span>',
      '<h2 style="margin-top:10px">AI WEBSITE EDITOR</h2>',
      '<p class="muted">Ask for a proposed text, requirements, section, wallpaper, announcement, or TikTok video-link change. Nothing publishes until you approve the preview.</p>',
      '<label for="nmEditorPrompt">REQUEST A WEBSITE CHANGE</label>',
      '<textarea id="nmEditorPrompt" rows="4" maxlength="1600" placeholder="Example: Change the recruitment requirements to..."></textarea>',
      '<label for="nmEditorImage">OPTIONAL EXISTING-SITE IMAGE UPLOAD</label>',
      '<input id="nmEditorImage" type="file" accept="image/jpeg,image/png,image/webp,image/gif">',
      '<p class="small">An uploaded image is added to the existing Cloudinary account; it is not published unless an approved proposal uses its URL.</p>',
      '<button class="btn" id="nmGenerateEdit" type="button">GENERATE PREVIEW</button>',
      '<p id="nmEditorMessage" class="small" aria-live="polite"></p>',
      '<div id="nmEditorPreview" class="hidden"></div>',
    ].join('');
    const firstDashboardPanel = dashboard.querySelector('.panel');
    if (firstDashboardPanel) firstDashboardPanel.after(editor);
    document.getElementById('nmGenerateEdit').addEventListener('click', generateEditPreview);
  }

  function drawPreview(container, result) {
    container.replaceChildren();
    const summary = document.createElement('p');
    summary.className = 'notice';
    summary.textContent = result.summary;
    container.append(summary);
    result.changes.forEach((change) => {
      const card = document.createElement('div');
      card.className = 'nm-preview-change';
      const label = document.createElement('strong');
      label.textContent = change.label;
      const content = document.createElement('pre');
      content.textContent = JSON.stringify(change.preview, null, 2);
      card.append(label, content);
      container.append(card);
    });
    const actions = document.createElement('div');
    actions.className = 'row';
    const approve = document.createElement('button');
    approve.type = 'button';
    approve.className = 'btn';
    approve.textContent = 'APPROVE & PUBLISH';
    approve.addEventListener('click', approveEditPreview);
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.className = 'btn ghost';
    discard.textContent = 'DISCARD PREVIEW';
    discard.addEventListener('click', () => {
      pendingDraftId = '';
      container.replaceChildren();
      container.classList.add('hidden');
      setMessage('nmEditorMessage', 'Preview discarded.', false);
    });
    actions.append(approve, discard);
    container.append(actions);
    container.classList.remove('hidden');
  }

  async function generateEditPreview() {
    const button = document.getElementById('nmGenerateEdit');
    const prompt = document.getElementById('nmEditorPrompt');
    const imageInput = document.getElementById('nmEditorImage');
    const preview = document.getElementById('nmEditorPreview');
    if (!signedLeader || signedLeader !== 'NM TROJAN' || !authUser ||
        authUser.uid !== ROLE_UIDS['NM TROJAN']) {
      setMessage('nmEditorMessage', 'Trojan authentication is required.', true);
      renderTrojanEditor();
      return;
    }
    if (!prompt.value.trim()) {
      setMessage('nmEditorMessage', 'Describe the change before requesting a preview.', true);
      return;
    }
    button.disabled = true;
    setMessage('nmEditorMessage', 'Preparing a private preview…', false);
    preview.replaceChildren();
    preview.classList.add('hidden');
    try {
      let request = prompt.value.trim();
      const image = imageInput.files && imageInput.files[0];
      if (image) {
        if (!image.type.startsWith('image/')) throw new Error('Choose an image file.');
        const uploaded = await uploadToCloudinary(image, 'homepage-wallpapers');
        request += ` Use this existing NO MERCY Cloudinary image URL if a wallpaper change is requested: ${uploaded.secure_url}`;
      }
      const response = await callable('requestSiteEdit')({ prompt: request });
      pendingDraftId = response.data.draftId;
      drawPreview(preview, response.data);
      setMessage('nmEditorMessage', 'Preview ready. Review each change before publishing.', false);
    } catch (error) {
      console.error('AI website edit preview failed', error);
      setMessage('nmEditorMessage', error.message || 'Could not create an edit preview.', true);
    } finally {
      button.disabled = false;
    }
  }

  async function approveEditPreview() {
    if (!pendingDraftId || signedLeader !== 'NM TROJAN' || !authUser ||
        authUser.uid !== ROLE_UIDS['NM TROJAN']) {
      setMessage('nmEditorMessage', 'Trojan authentication is required to publish this preview.', true);
      return;
    }
    const buttons = document.querySelectorAll('#nmEditorPreview button');
    buttons.forEach((button) => { button.disabled = true; });
    try {
      await callable('approveSiteEdit')({ draftId: pendingDraftId });
      pendingDraftId = '';
      document.getElementById('nmEditorPreview').replaceChildren();
      document.getElementById('nmEditorPreview').classList.add('hidden');
      setMessage('nmEditorMessage', 'Approved and published. Public sections will refresh from Firebase.', false);
    } catch (error) {
      console.error('AI website edit approval failed', error);
      setMessage('nmEditorMessage', error.message || 'Could not publish the approved preview.', true);
      buttons.forEach((button) => { button.disabled = false; });
    }
  }

  async function saveRequirements() {
    if (!adminMayEdit()) {
      setMessage('nmRequirementsMessage', 'An authorised leader account is required.', true);
      return;
    }
    const requirements = document.getElementById('nmRequirementsEdit').value
      .split('\n').map((item) => item.trim()).filter(Boolean);
    if (!requirements.length || requirements.length > 8 ||
        requirements.some((item) => item.length > 180)) {
      setMessage('nmRequirementsMessage', 'Enter 1–8 requirements, each no longer than 180 characters.', true);
      return;
    }
    try {
      await db.collection('siteData').doc('requirements').set({
        value: requirements,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: authUser.uid,
      }, { merge: true });
      featureValues.requirements = requirements;
      renderRequirements();
      setMessage('nmRequirementsMessage', 'Recruitment requirements saved.', false);
    } catch (error) {
      console.error('Recruitment requirements could not be saved', error);
      setMessage('nmRequirementsMessage', error.message || 'Requirements could not be saved.', true);
    }
  }

  async function addTikTokLink() {
    if (!adminMayEdit()) {
      setMessage('nmTikTokMessage', 'An authorised leader account is required.', true);
      return;
    }
    const url = document.getElementById('nmTikTokUrl').value.trim();
    const title = document.getElementById('nmTikTokTitle').value.trim() || 'NO MERCY TikTok clip';
    if (!validVideoUrl(url)) {
      setMessage('nmTikTokMessage', 'Enter an individual public TikTok video URL.', true);
      return;
    }
    const videos = featureValues.tiktokVideos.some((video) => video.url === url)
      ? featureValues.tiktokVideos.slice()
      : [...featureValues.tiktokVideos, { url, title }];
    try {
      await db.collection('siteData').doc('tiktokVideos').set({
        value: videos,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: authUser.uid,
      }, { merge: true });
      featureValues.tiktokVideos = videos;
      document.getElementById('nmTikTokUrl').value = '';
      document.getElementById('nmTikTokTitle').value = '';
      renderTikTokLinks();
      updateTikTokAdminList();
      setMessage('nmTikTokMessage', 'Individual video link saved. The profile link is unchanged.', false);
    } catch (error) {
      console.error('TikTok video link could not be saved', error);
      setMessage('nmTikTokMessage', error.message || 'Video link could not be saved.', true);
    }
  }

  async function removeTikTokLink(index) {
    if (!adminMayEdit() || !confirm('Remove this individual TikTok link from the website?')) return;
    const videos = featureValues.tiktokVideos.filter((_, itemIndex) => itemIndex !== index);
    try {
      await db.collection('siteData').doc('tiktokVideos').set({
        value: videos,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: authUser.uid,
      }, { merge: true });
      featureValues.tiktokVideos = videos;
      renderTikTokLinks();
      updateTikTokAdminList();
    } catch (error) {
      console.error('TikTok video link could not be removed', error);
      setMessage('nmTikTokMessage', error.message || 'Video link could not be removed.', true);
    }
  }

  function createVisitorInterface() {
    const footer = document.querySelector('.footer');
    if (footer) {
      const stats = document.createElement('div');
      stats.id = 'nmStats';
      stats.className = 'nm-extras';
      stats.innerHTML = [
        '<span>VISITORS <b id="nmVisitCount">—</b></span>',
        '<span>LIKES <b id="nmLikeCount">—</b></span>',
        '<button class="btn secondary" id="nmLikeButton" type="button" aria-label="Like the NO MERCY website">♥ LIKE</button>',
        '<span id="nmStatsMessage" class="small" aria-live="polite"></span>',
      ].join('');
      footer.prepend(stats);
    }
    const widget = document.createElement('aside');
    widget.id = 'nmWelcome';
    widget.setAttribute('aria-label', 'NO MERCY visitor welcome assistant');
    widget.innerHTML = [
      '<button id="nmWelcomeToggle" class="btn" type="button" aria-expanded="false">ASK NO MERCY AI</button>',
      '<div id="nmWelcomePanel" hidden>',
      '<h2>Welcome to NO MERCY</h2>',
      '<p class="small">Ask about the clan, website sections, or recruitment.</p>',
      '<div id="nmWelcomeMessages" role="log" aria-live="polite">',
      '<p>Welcome, recruit. Explore the squad and competitions, or visit Recruitment to review the requirements and apply using your IGN.</p>',
      '</div>',
      '<div class="nm-quicklinks" aria-label="Quick navigation">',
      '<button type="button" data-quick-page="recruitment">RECRUITMENT</button>',
      '<button type="button" data-quick-page="tournaments">CHAMPIONSHIPS</button>',
      '<button type="button" data-quick-page="members">MEMBERS</button>',
      '</div>',
      '<form id="nmWelcomeForm">',
      '<input id="nmWelcomeQuestion" maxlength="1200" aria-label="Ask the NO MERCY assistant" placeholder="Ask a question…" required>',
      '<button class="btn secondary" type="submit">SEND</button>',
      '</form>',
      '<p id="nmWelcomeStatus" class="small" aria-live="polite"></p>',
      '</div>',
    ].join('');
    document.body.append(widget);
    document.getElementById('nmWelcomeToggle').addEventListener('click', toggleWelcome);
    document.getElementById('nmWelcomeForm').addEventListener('submit', askWelcomeAssistant);
    document.querySelectorAll('[data-quick-page]').forEach((button) => {
      button.addEventListener('click', () => showPage(button.dataset.quickPage));
    });
    document.getElementById('nmLikeButton').addEventListener('click', likeWebsite);
  }

  function toggleWelcome() {
    const panel = document.getElementById('nmWelcomePanel');
    const button = document.getElementById('nmWelcomeToggle');
    const open = panel.hidden;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) document.getElementById('nmWelcomeQuestion').focus();
  }

  function appendChatMessage(text, isUser) {
    const messages = document.getElementById('nmWelcomeMessages');
    const paragraph = document.createElement('p');
    if (isUser) paragraph.className = 'nm-user';
    paragraph.textContent = text;
    messages.append(paragraph);
    messages.scrollTop = messages.scrollHeight;
  }

  async function askWelcomeAssistant(event) {
    event.preventDefault();
    const input = document.getElementById('nmWelcomeQuestion');
    const question = input.value.trim();
    if (!question) return;
    appendChatMessage(question, true);
    input.value = '';
    const submit = document.querySelector('#nmWelcomeForm button[type="submit"]');
    submit.disabled = true;
    setMessage('nmWelcomeStatus', 'Checking with the NO MERCY assistant…', false);
    try {
      const response = await callable('welcomeAssistant')({ message: question });
      appendChatMessage(response.data.answer, false);
      setMessage('nmWelcomeStatus', '', false);
    } catch (error) {
      console.error('Visitor assistant request failed', error);
      setMessage('nmWelcomeStatus', 'The live assistant is unavailable. Use the navigation above or visit Recruitment for requirements.', true);
      appendChatMessage('I can still point you to the Recruitment page for requirements and the IGN application form.', false);
    } finally {
      submit.disabled = false;
    }
  }

  function getLikeVisitorId() {
    if (likeVisitorId) return likeVisitorId;
    try {
      likeVisitorId = localStorage.getItem('nm2_likeVisitorId') || '';
      if (!/^[0-9a-f-]{36}$/i.test(likeVisitorId)) {
        likeVisitorId = crypto.randomUUID();
        localStorage.setItem('nm2_likeVisitorId', likeVisitorId);
      }
    } catch (error) {
      console.warn('Browser storage is not available for the like identifier', error);
      likeVisitorId = crypto.randomUUID();
    }
    return likeVisitorId;
  }

  async function likeWebsite() {
    const button = document.getElementById('nmLikeButton');
    let alreadyLiked = false;
    try {
      alreadyLiked = localStorage.getItem('nm2_liked') === 'true';
    } catch (error) {
      console.warn('Browser storage is not available for the like preference', error);
    }
    if (alreadyLiked) {
      button.disabled = true;
      setMessage('nmStatsMessage', 'Thanks for supporting NO MERCY.', false);
      return;
    }
    button.disabled = true;
    setMessage('nmStatsMessage', 'Recording your like…', false);
    try {
      const response = await callable('likeSite')({ visitorId: getLikeVisitorId() });
      try {
        localStorage.setItem('nm2_liked', 'true');
      } catch (error) {
        console.warn('Like recorded, but browser storage could not be updated', error);
      }
      document.getElementById('nmLikeCount').textContent = String(response.data.totalLikes);
      setMessage('nmStatsMessage', 'Thanks for supporting NO MERCY.', false);
    } catch (error) {
      console.error('Website like could not be recorded', error);
      setMessage('nmStatsMessage', error.message || 'Like could not be recorded. Please try again later.', true);
      button.disabled = false;
    }
  }

  function watchStats() {
    if (!db) return;
    db.collection('publicStats').doc('overview').onSnapshot((snapshot) => {
      if (!snapshot.exists) return;
      const stats = snapshot.data();
      document.getElementById('nmVisitCount').textContent = String(stats.totalVisits || 0);
      document.getElementById('nmLikeCount').textContent = String(stats.totalLikes || 0);
    }, (error) => {
      console.warn('Public website statistics could not be loaded', error);
      document.getElementById('nmVisitCount').textContent = 'Unavailable';
      document.getElementById('nmLikeCount').textContent = 'Unavailable';
    });
    callable('recordVisitor')().catch((error) => {
      console.warn('Website visit could not be recorded', error);
    });
  }

  function initialize() {
    installFeaturePanels();
    createVisitorInterface();
    renderFeatureValues();
    loadFeatureData();
    watchFeatureData();
    watchStats();
    renderTrojanEditor();
    if (auth) {
      auth.onAuthStateChanged(() => {
        renderTrojanEditor();
        if (adminMayEdit()) renderFeatureValues();
      });
    }
  }

  initialize();
}());
