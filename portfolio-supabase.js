// ==============================================================================
// Public Portfolio Supabase Integration (Read-Only Restricted Views + Realtime)
// ==============================================================================
// - Queries ONLY public_portfolio_* restricted views (status = 'published').
// - Subscribes ONLY to portfolio_sync_events for live updates.
// - Resolves CMS-uploaded media exclusively through serve-portfolio-asset Edge Function.
// - Never accesses CMS base tables, private storage buckets, or draft records.
// ==============================================================================

const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Strict safe-URL validator using a lowercase protocol allowlist.
 * Blocks javascript:, data:, vbscript:, whitespace/control-char obfuscation,
 * protocol-relative (//), and path traversal (.. / .).
 */
export function isSafeUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (CONTROL_CHARS_RE.test(url)) return false;

  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed === '#') return true;
  if (trimmed.startsWith('//') || trimmed.startsWith('\\\\') || trimmed.startsWith('/\\') || trimmed.startsWith('\\/')) {
    return false;
  }

  const beforeQuery = trimmed.split(/[?#]/)[0];
  if (beforeQuery.includes('\\')) return false;

  // Reject scheme-obfuscated whitespace/control attempts before colon
  const schemeCandidate = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeCandidate) {
    try {
      const parsed = new URL(trimmed);
      return ALLOWED_SCHEMES.has(parsed.protocol.toLowerCase());
    } catch {
      return false;
    }
  }

  // Also reject disguised colons (e.g., "java\tscript:" or encoded schemes)
  if (trimmed.toLowerCase().replace(/\s+/g, '').includes('javascript:') || trimmed.toLowerCase().replace(/\s+/g, '').includes('vbscript:') || trimmed.toLowerCase().replace(/\s+/g, '').includes('data:')) {
    return false;
  }

  // Allow safe relative asset paths (e.g., 'waleed.png', 'Waleed Ahmed (Resume).pdf')
  return !/(^|\/)(\.\.?)(\/|$)/.test(trimmed);
}

export function resolvePublicAssetUrl({ section, id, slot, hasManaged, staticUrl, assetVersion, supabaseUrl }) {
  if (hasManaged && supabaseUrl) {
    const v = assetVersion ? `&v=${encodeURIComponent(String(assetVersion))}` : '';
    return `${supabaseUrl}/functions/v1/serve-portfolio-asset?section=${encodeURIComponent(section)}&id=${encodeURIComponent(id)}&slot=${encodeURIComponent(slot)}${v}`;
  }
  return isSafeUrl(staticUrl) ? staticUrl : '';
}

function setStatusBanner(state, message, onRetry) {
  const banner = document.getElementById('portfolio-live-status');
  if (!banner) return;

  if (!state || state === 'ok') {
    banner.className = 'd-none';
    banner.textContent = '';
    return;
  }

  banner.className = `portfolio-status-banner portfolio-status-${state}`;
  banner.textContent = '';
  const span = document.createElement('span');
  span.textContent = message;
  banner.appendChild(span);

  if (state === 'error' && typeof onRetry === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Retry';
    btn.className = 'btn btn-sm btn-warning ms-2';
    btn.onclick = onRetry;
    banner.appendChild(btn);
  }
}

export function renderProfile(profile, supabaseUrl = '') {
  const brandEl = document.getElementById('nav-brand');
  const imgEl = document.getElementById('hero-profile-img');
  const greetingEl = document.getElementById('hero-greeting-prefix');
  const headlineEl = document.getElementById('hero-headline');
  const cvLinkEl = document.getElementById('hero-cv-link');
  const aboutTitleEl = document.getElementById('about-title');
  const aboutBioEl = document.getElementById('about-bio');
  const socialContainer = document.getElementById('social-icons-list');
  const contactGrid = document.getElementById('contact-cards-grid');
  const footerEl = document.getElementById('site-footer');

  // If profile was unpublished (null), clear static HTML personal content immediately
  if (!profile) {
    if (brandEl) brandEl.textContent = 'Portfolio';
    if (imgEl) {
      imgEl.removeAttribute('src');
      imgEl.classList.add('d-none');
    }
    if (greetingEl) greetingEl.textContent = '';
    if (typeof window !== 'undefined' && typeof window.updateDynamicRoles === 'function') {
      window.updateDynamicRoles(['Portfolio']);
    }
    if (headlineEl) headlineEl.textContent = 'Profile information is currently unpublished.';
    if (cvLinkEl) cvLinkEl.classList.add('d-none');
    if (aboutTitleEl) aboutTitleEl.textContent = 'About';
    if (aboutBioEl) aboutBioEl.textContent = 'Profile details are currently unavailable.';
    if (socialContainer) socialContainer.textContent = '';
    if (contactGrid) {
      contactGrid.textContent = '';
      const msg = document.createElement('p');
      msg.className = 'portfolio-empty-state text-light';
      msg.textContent = 'Contact details are currently unavailable.';
      contactGrid.appendChild(msg);
    }
    if (footerEl) footerEl.textContent = '';
    return;
  }

  if (brandEl && profile.brand_name) brandEl.textContent = profile.brand_name;

  const avatarUrl = resolvePublicAssetUrl({
    section: 'profile',
    id: profile.id,
    slot: 'image',
    hasManaged: profile.has_managed_image,
    staticUrl: profile.static_profile_image_url,
    assetVersion: profile.asset_version,
    supabaseUrl,
  });
  if (imgEl) {
    if (avatarUrl) {
      imgEl.src = avatarUrl;
      imgEl.alt = profile.full_name || 'Profile Photo';
      imgEl.classList.remove('d-none');
    } else {
      imgEl.removeAttribute('src');
      imgEl.classList.add('d-none');
    }
  }

  if (greetingEl && profile.greeting_prefix) {
    greetingEl.textContent = `${profile.greeting_prefix} `;
  }

  if (Array.isArray(profile.dynamic_roles) && profile.dynamic_roles.length > 0) {
    if (typeof window !== 'undefined' && typeof window.updateDynamicRoles === 'function') {
      window.updateDynamicRoles(profile.dynamic_roles);
    }
  }

  if (headlineEl && profile.headline) headlineEl.textContent = profile.headline;

  const resumeUrl = resolvePublicAssetUrl({
    section: 'profile',
    id: profile.id,
    slot: 'resume',
    hasManaged: profile.has_managed_resume,
    staticUrl: profile.static_resume_url,
    assetVersion: profile.asset_version,
    supabaseUrl,
  });
  if (cvLinkEl) {
    if (resumeUrl) {
      cvLinkEl.href = resumeUrl;
      cvLinkEl.classList.remove('d-none');
    } else {
      cvLinkEl.classList.add('d-none');
    }
  }

  if (aboutTitleEl && profile.about_title) aboutTitleEl.textContent = profile.about_title;
  if (aboutBioEl && profile.bio) aboutBioEl.textContent = profile.bio;

  if (socialContainer) {
    const socials = [
      { url: profile.github_url, alt: 'GitHub', icon: 'https://cdn-icons-png.flaticon.com/512/25/25231.png' },
      { url: profile.facebook_url, alt: 'Facebook', icon: 'https://cdn-icons-png.flaticon.com/512/733/733547.png' },
      { url: profile.instagram_url, alt: 'Instagram', icon: 'https://cdn-icons-png.flaticon.com/512/2111/2111463.png' },
    ].filter((s) => isSafeUrl(s.url));

    socialContainer.textContent = '';
    for (const s of socials) {
      const a = document.createElement('a');
      a.href = s.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      const img = document.createElement('img');
      img.src = s.icon;
      img.alt = s.alt;
      img.className = 'social-icon';
      a.appendChild(img);
      socialContainer.appendChild(a);
    }
  }

  if (contactGrid) {
    const cards = [
      profile.whatsapp_number && {
        title: 'WhatsApp',
        icon: 'https://cdn-icons-png.flaticon.com/512/733/733585.png',
        label: profile.whatsapp_number,
        href: isSafeUrl(profile.whatsapp_url)
          ? profile.whatsapp_url
          : `https://wa.me/${profile.whatsapp_number.replace(/\D/g, '')}`,
        external: true,
      },
      profile.phone && {
        title: 'Contact Number',
        icon: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRAJnm_YAR3xAZ-JCa8YN7dkw4yadGkBjteDA&s',
        label: profile.phone,
        href: `tel:${profile.phone.replace(/\s+/g, '')}`,
        external: false,
      },
      profile.email && {
        title: 'Email Address',
        icon: 'https://cdn-icons-png.flaticon.com/512/732/732200.png',
        label: profile.email,
        href: `mailto:${profile.email}`,
        external: false,
      },
      profile.linkedin_url && isSafeUrl(profile.linkedin_url) && {
        title: 'LinkedIn',
        icon: 'https://www.citypng.com/public/uploads/preview/hd-linkedin-square-black-icon-transparent-background-7017516949739946gsykkwdmd.png',
        label: profile.linkedin_label || profile.linkedin_url,
        href: profile.linkedin_url,
        external: true,
      },
    ].filter(Boolean);

    contactGrid.textContent = '';
    for (const c of cards) {
      const card = document.createElement('div');
      card.className = 'contact-card';

      const h4 = document.createElement('h4');
      const icon = document.createElement('img');
      icon.src = c.icon;
      icon.alt = c.title;
      icon.className = 'contact-icon';
      h4.appendChild(icon);
      h4.appendChild(document.createTextNode(c.title));

      const p = document.createElement('p');
      const a = document.createElement('a');
      a.href = c.href;
      if (c.external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.textContent = c.label;
      p.appendChild(a);

      card.appendChild(h4);
      card.appendChild(p);
      contactGrid.appendChild(card);
    }
  }

  if (footerEl) {
    footerEl.textContent = profile.footer_text || '';
  }
}

export function renderSkills(skills) {
  const container = document.getElementById('skills-dynamic');
  if (!container) return;

  container.textContent = '';
  if (!skills || skills.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'portfolio-empty-state';
    empty.textContent = 'No skills published yet.';
    container.appendChild(empty);
    return;
  }

  const grouped = new Map();
  for (const s of skills) {
    const cat = s.category || 'Other Skills';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(s);
  }

  for (const [category, items] of grouped.entries()) {
    const h3 = document.createElement('h3');
    h3.className = 'skill-category';
    h3.textContent = category;
    container.appendChild(h3);

    const wrap = document.createElement('div');
    wrap.className = 'container d-flex justify-content-center';

    const box = document.createElement('div');
    box.className = 'skills-container';

    for (const s of items) {
      const pill = document.createElement('div');
      pill.className = 'skill';
      pill.textContent = s.proficiency ? `${s.name} (${s.proficiency})` : s.name;
      box.appendChild(pill);
    }

    wrap.appendChild(box);
    container.appendChild(wrap);
  }
}

export function renderCertificates(certificates, supabaseUrl = '') {
  const grid = document.getElementById('certificates-grid');
  if (!grid) return;

  grid.textContent = '';
  if (!certificates || certificates.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'portfolio-empty-state';
    empty.textContent = 'No certificates published yet.';
    grid.appendChild(empty);
    return;
  }

  for (const cert of certificates) {
    const col = document.createElement('div');
    col.className = 'col-lg-4 col-md-6';

    const card = document.createElement('div');
    card.className = 'card certificate-card h-100 shadow';

    const imgUrl = resolvePublicAssetUrl({
      section: 'certificates',
      id: cert.id,
      slot: 'image',
      hasManaged: cert.has_managed_image,
      staticUrl: cert.static_image_url,
      assetVersion: cert.asset_version,
      supabaseUrl,
    });
    if (imgUrl) {
      const img = document.createElement('img');
      img.src = imgUrl;
      img.className = 'card-img-top';
      img.alt = cert.title || 'Certificate';
      card.appendChild(img);
    }

    const body = document.createElement('div');
    body.className = 'card-body text-center d-flex flex-column';

    const title = document.createElement('h5');
    title.className = 'card-title';
    title.textContent = cert.title;
    body.appendChild(title);

    const issuer = document.createElement('p');
    issuer.className = 'card-text';
    issuer.textContent = [cert.issuer, cert.issue_date].filter(Boolean).join(' • ');
    body.appendChild(issuer);

    if (cert.credential_id) {
      const cred = document.createElement('p');
      cred.className = 'small text-muted mb-1';
      cred.textContent = `ID: ${cert.credential_id}`;
      body.appendChild(cred);
    }

    if (cert.description) {
      const desc = document.createElement('p');
      desc.className = 'small text-muted mb-2';
      desc.textContent = cert.description;
      body.appendChild(desc);
    }

    const docUrl = resolvePublicAssetUrl({
      section: 'certificates',
      id: cert.id,
      slot: 'document',
      hasManaged: cert.has_managed_document,
      staticUrl: cert.static_document_url,
      assetVersion: cert.asset_version,
      supabaseUrl,
    });
    const verifyUrl = isSafeUrl(cert.credential_url) ? cert.credential_url : '';

    if (docUrl || verifyUrl) {
      const actions = document.createElement('div');
      actions.className = 'mt-auto d-flex flex-wrap justify-content-center gap-2';

      if (docUrl) {
        const btn = document.createElement('a');
        btn.href = docUrl;
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
        btn.className = 'btn btn-warning';
        btn.textContent = 'View Certificate';
        actions.appendChild(btn);
      }

      if (verifyUrl && verifyUrl !== docUrl) {
        const vBtn = document.createElement('a');
        vBtn.href = verifyUrl;
        vBtn.target = '_blank';
        vBtn.rel = 'noopener noreferrer';
        vBtn.className = 'btn btn-outline-dark';
        vBtn.textContent = 'Verify';
        actions.appendChild(vBtn);
      }

      body.appendChild(actions);
    }

    card.appendChild(body);
    col.appendChild(card);
    grid.appendChild(col);
  }
}

export function renderProjects(projects, supabaseUrl = '') {
  const grid = document.getElementById('projects-grid');
  if (!grid) return;

  grid.textContent = '';
  if (!projects || projects.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'portfolio-empty-state';
    empty.textContent = 'No projects published yet.';
    grid.appendChild(empty);
    return;
  }

  for (const proj of projects) {
    const col = document.createElement('div');
    col.className = 'col-lg-4 col-md-6';

    const card = document.createElement('div');
    card.className = 'card project-card h-100';

    const thumbUrl = resolvePublicAssetUrl({
      section: 'projects',
      id: proj.id,
      slot: 'thumbnail',
      hasManaged: proj.has_managed_thumbnail,
      staticUrl: proj.static_thumbnail_url,
      assetVersion: proj.asset_version,
      supabaseUrl,
    });
    if (thumbUrl) {
      const img = document.createElement('img');
      img.src = thumbUrl;
      img.className = 'card-img-top project-image';
      img.alt = proj.title || 'Project';
      card.appendChild(img);
    }

    const body = document.createElement('div');
    body.className = 'card-body text-center d-flex flex-column';

    const title = document.createElement('h5');
    title.className = 'card-title';
    title.textContent = proj.title;
    body.appendChild(title);

    const desc = document.createElement('p');
    desc.className = 'card-text';
    desc.textContent = proj.description;
    body.appendChild(desc);

    if (Array.isArray(proj.technologies) && proj.technologies.length > 0) {
      const techRow = document.createElement('div');
      techRow.className = 'd-flex flex-wrap justify-content-center gap-1 mb-3';
      for (const tech of proj.technologies) {
        const badge = document.createElement('span');
        badge.className = 'badge bg-dark text-warning';
        badge.textContent = tech;
        techRow.appendChild(badge);
      }
      body.appendChild(techRow);
    }

    const githubHref = isSafeUrl(proj.github_url) ? proj.github_url : '';
    const liveHref = isSafeUrl(proj.live_url) ? proj.live_url : '';

    if (githubHref || liveHref) {
      const actions = document.createElement('div');
      actions.className = 'mt-auto d-flex flex-wrap justify-content-center gap-2';

      if (githubHref) {
        const ghBtn = document.createElement('a');
        ghBtn.href = githubHref;
        if (githubHref !== '#') {
          ghBtn.target = '_blank';
          ghBtn.rel = 'noopener noreferrer';
        }
        ghBtn.className = 'btn btn-warning';
        ghBtn.textContent = liveHref ? 'View Code' : 'View Project';
        actions.appendChild(ghBtn);
      }

      if (liveHref) {
        const liveBtn = document.createElement('a');
        liveBtn.href = liveHref;
        liveBtn.target = '_blank';
        liveBtn.rel = 'noopener noreferrer';
        liveBtn.className = 'btn btn-dark';
        liveBtn.textContent = 'Live Demo';
        actions.appendChild(liveBtn);
      }

      body.appendChild(actions);
    }

    card.appendChild(body);
    col.appendChild(card);
    grid.appendChild(col);
  }
}

export function renderEducation(education) {
  const grid = document.getElementById('education-grid');
  if (!grid) return;

  grid.textContent = '';
  if (!education || education.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'portfolio-empty-state';
    empty.textContent = 'No education records published yet.';
    grid.appendChild(empty);
    return;
  }

  for (const edu of education) {
    const col = document.createElement('div');
    col.className = 'col-lg-4 col-md-6';

    const card = document.createElement('div');
    card.className = 'education-card';

    const h3 = document.createElement('h3');
    h3.textContent = edu.date_range;
    card.appendChild(h3);

    const pDeg = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = edu.field ? `${edu.degree} (${edu.field})` : edu.degree;
    pDeg.appendChild(strong);
    card.appendChild(pDeg);

    const pInst = document.createElement('p');
    const em = document.createElement('em');
    em.textContent = edu.institution;
    pInst.appendChild(em);
    card.appendChild(pInst);

    if (edu.grade_cgpa) {
      const pGrade = document.createElement('p');
      pGrade.textContent = edu.grade_cgpa;
      card.appendChild(pGrade);
    }

    if (edu.description) {
      const pDesc = document.createElement('p');
      pDesc.className = 'small opacity-75';
      pDesc.textContent = edu.description;
      card.appendChild(pDesc);
    }

    col.appendChild(card);
    grid.appendChild(col);
  }
}

export function renderExperience(experience) {
  const sectionEl = document.getElementById('experience');
  const navEl = document.getElementById('nav-experience-item');
  const grid = document.getElementById('experience-grid');
  if (!sectionEl || !grid) return;

  if (!experience || experience.length === 0) {
    sectionEl.classList.add('d-none');
    if (navEl) navEl.classList.add('d-none');
    grid.textContent = '';
    return;
  }

  sectionEl.classList.remove('d-none');
  if (navEl) navEl.classList.remove('d-none');
  grid.textContent = '';

  for (const exp of experience) {
    const col = document.createElement('div');
    col.className = 'col-lg-4 col-md-6';

    const card = document.createElement('div');
    card.className = 'education-card';

    const h3 = document.createElement('h3');
    h3.textContent = exp.date_range;
    card.appendChild(h3);

    const pRole = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = exp.role;
    pRole.appendChild(strong);
    card.appendChild(pRole);

    const pComp = document.createElement('p');
    const em = document.createElement('em');
    em.textContent = exp.location ? `${exp.company} (${exp.location})` : exp.company;
    pComp.appendChild(em);
    card.appendChild(pComp);

    if (exp.description) {
      const pDesc = document.createElement('p');
      pDesc.textContent = exp.description;
      card.appendChild(pDesc);
    }

    if (Array.isArray(exp.responsibilities) && exp.responsibilities.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'experience-responsibilities';
      for (const r of exp.responsibilities) {
        const li = document.createElement('li');
        li.textContent = r;
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }

    col.appendChild(card);
    grid.appendChild(col);
  }
}

export function renderAchievements(achievements, supabaseUrl = '') {
  const sectionEl = document.getElementById('achievements');
  const navEl = document.getElementById('nav-achievements-item');
  const grid = document.getElementById('achievements-grid');
  if (!sectionEl || !grid) return;

  if (!achievements || achievements.length === 0) {
    sectionEl.classList.add('d-none');
    if (navEl) navEl.classList.add('d-none');
    grid.textContent = '';
    return;
  }

  sectionEl.classList.remove('d-none');
  if (navEl) navEl.classList.remove('d-none');
  grid.textContent = '';

  for (const ach of achievements) {
    const col = document.createElement('div');
    col.className = 'col-lg-4 col-md-6';

    const card = document.createElement('div');
    card.className = 'card certificate-card h-100 shadow';

    const imgUrl = resolvePublicAssetUrl({
      section: 'achievements',
      id: ach.id,
      slot: 'image',
      hasManaged: ach.has_managed_image,
      staticUrl: ach.static_image_url,
      assetVersion: ach.asset_version,
      supabaseUrl,
    });
    if (imgUrl) {
      const img = document.createElement('img');
      img.src = imgUrl;
      img.className = 'card-img-top';
      img.alt = ach.title;
      card.appendChild(img);
    }

    const body = document.createElement('div');
    body.className = 'card-body text-center d-flex flex-column';

    const title = document.createElement('h5');
    title.className = 'card-title';
    title.textContent = ach.title;
    body.appendChild(title);

    if (ach.achievement_date) {
      const dt = document.createElement('p');
      dt.className = 'small fw-semibold text-warning mb-1';
      dt.textContent = ach.achievement_date;
      body.appendChild(dt);
    }

    if (ach.description) {
      const desc = document.createElement('p');
      desc.className = 'card-text';
      desc.textContent = ach.description;
      body.appendChild(desc);
    }

    if (isSafeUrl(ach.link_url)) {
      const btn = document.createElement('a');
      btn.href = ach.link_url;
      btn.target = '_blank';
      btn.rel = 'noopener noreferrer';
      btn.className = 'btn btn-warning mt-auto';
      btn.textContent = 'View Details';
      body.appendChild(btn);
    }

    card.appendChild(body);
    col.appendChild(card);
    grid.appendChild(col);
  }
}

export function createPortfolioController({ supabaseClient, supabaseUrl }) {
  let loadInFlight = false;
  let pendingReload = false;

  async function loadAndRenderPortfolio() {
    if (!supabaseClient) return;
    if (loadInFlight) {
      pendingReload = true;
      return;
    }
    loadInFlight = true;
    setStatusBanner('loading', 'Syncing latest portfolio updates...', loadAndRenderPortfolio);

    try {
      const [profileRes, certsRes, projectsRes, skillsRes, eduRes, expRes, achRes] = await Promise.all([
        supabaseClient.from('public_portfolio_profile').select('*').limit(1).maybeSingle(),
        supabaseClient.from('public_portfolio_certificates').select('*').order('display_order', { ascending: true }),
        supabaseClient.from('public_portfolio_projects').select('*').order('display_order', { ascending: true }),
        supabaseClient.from('public_portfolio_skills').select('*').order('display_order', { ascending: true }),
        supabaseClient.from('public_portfolio_education').select('*').order('display_order', { ascending: true }),
        supabaseClient.from('public_portfolio_experience').select('*').order('display_order', { ascending: true }),
        supabaseClient.from('public_portfolio_achievements').select('*').order('display_order', { ascending: true }),
      ]);

      const firstError = [profileRes, certsRes, projectsRes, skillsRes, eduRes, expRes, achRes]
        .map((r) => r.error)
        .find(Boolean);

      if (firstError) {
        throw firstError;
      }

      renderProfile(profileRes.data, supabaseUrl);
      renderSkills(skillsRes.data || []);
      renderCertificates(certsRes.data || [], supabaseUrl);
      renderProjects(projectsRes.data || [], supabaseUrl);
      renderEducation(eduRes.data || []);
      renderExperience(expRes.data || []);
      renderAchievements(achRes.data || [], supabaseUrl);
      setStatusBanner('ok', '');
    } catch (err) {
      console.warn('[Portfolio CMS] Could not sync live data:', err?.message || err);
      setStatusBanner('error', 'Unable to fetch latest portfolio updates right now.', loadAndRenderPortfolio);
    } finally {
      loadInFlight = false;
      if (pendingReload) {
        pendingReload = false;
        await loadAndRenderPortfolio();
      }
    }
  }

  return { loadAndRenderPortfolio };
}

export async function initPublicPortfolio() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const cfg = window.__PORTFOLIO_CONFIG__ || {};
  const supabaseUrl = typeof cfg.supabaseUrl === 'string' ? cfg.supabaseUrl.trim() : '';
  const supabaseAnonKey = typeof cfg.supabaseAnonKey === 'string' ? cfg.supabaseAnonKey.trim() : '';

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const controller = createPortfolioController({ supabaseClient, supabaseUrl });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => controller.loadAndRenderPortfolio());
  } else {
    controller.loadAndRenderPortfolio();
  }

  supabaseClient
    .channel('public-portfolio-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'portfolio_sync_events' },
      () => {
        controller.loadAndRenderPortfolio();
      }
    )
    .subscribe();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      controller.loadAndRenderPortfolio();
    }
  });

  return controller;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__PORTFOLIO_DISABLE_AUTO_INIT__) {
  initPublicPortfolio();
}
